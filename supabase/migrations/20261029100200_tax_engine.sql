-- Tax engine (ADR-0005). private.calculate_lines() is a pure function whose JSON input and
-- output match src/lib/tax/calculate.ts exactly; both are tested against
-- tests/fixtures/tax/*.json. private.calculate_document() feeds it from a document and
-- writes the results back. Rules and open questions: ARCHITECTURE.md §7 (⚠️ Q6, Q7).
--
-- Input:
--   { "prices_include_tax": bool, "minor_units": 2,
--     "percentage_tax_rate": "0.03" | null,       -- set only when percentage tax accrues
--     "lines": [{ "quantity": "2", "unit_price": "100", "discount_rate": "0",
--                 "vat_treatment": "vatable" | "zero_rated" | "exempt" | "none",
--                 "tax_rate": "0.12", "withholding_rate": "0.02" | null }] }
-- Output (all amounts as strings with minor_units decimals):
--   { "lines": [{ line_amount, net_amount, tax_amount, gross_amount, withholding_base, withholding_amount }],
--     "totals": { subtotal, discount_total, vatable_amount, vat_exempt_amount, zero_rated_amount,
--                 tax_total, total, withholding_total, percentage_tax_total } }
--
-- Per line, rounded to minor units (half away from zero, same as decimal.js ROUND_HALF_UP):
--   line_amount = qty × price × (1 − discount)
--   exclusive:  net = line_amount,               tax = net × rate
--   inclusive:  net = line_amount ÷ (1 + rate),  tax = line_amount − net
--   withholding_base = net (VAT excluded), withholding = base × withholding rate
-- Totals are sums of rounded lines, so lines always reconcile to totals and the ledger.

create function private.calculate_lines(p_input jsonb)
returns jsonb
language plpgsql
immutable
set search_path = ''
as $$
declare
  v_scale integer := coalesce((p_input ->> 'minor_units')::integer, 2);
  v_inclusive boolean := coalesce((p_input ->> 'prices_include_tax')::boolean, false);
  v_pct_rate numeric := nullif(p_input ->> 'percentage_tax_rate', '')::numeric;
  v_line jsonb;
  v_out jsonb := '[]';
  v_qty numeric; v_price numeric; v_disc numeric; v_rate numeric; v_wrate numeric;
  v_treatment text;
  v_full numeric; v_amount numeric; v_net numeric; v_tax numeric; v_wht numeric;
  t_subtotal numeric := 0; t_discount numeric := 0; t_vatable numeric := 0; t_exempt numeric := 0;
  t_zero numeric := 0; t_tax numeric := 0; t_total numeric := 0; t_wht numeric := 0;
begin
  for v_line in select * from jsonb_array_elements(coalesce(p_input -> 'lines', '[]'))
  loop
    v_qty := coalesce(nullif(v_line ->> 'quantity', '')::numeric, 1);
    v_price := coalesce(nullif(v_line ->> 'unit_price', '')::numeric, 0);
    v_disc := coalesce(nullif(v_line ->> 'discount_rate', '')::numeric, 0);
    v_treatment := coalesce(v_line ->> 'vat_treatment', 'none');
    v_rate := case when v_treatment = 'vatable' then coalesce(nullif(v_line ->> 'tax_rate', '')::numeric, 0) else 0 end;
    v_wrate := coalesce(nullif(v_line ->> 'withholding_rate', '')::numeric, 0);

    v_full := round(v_qty * v_price, v_scale);
    v_amount := round(v_qty * v_price * (1 - v_disc), v_scale);
    if v_inclusive and v_rate > 0 then
      v_net := round(v_amount / (1 + v_rate), v_scale);
      v_tax := v_amount - v_net;
    else
      v_net := v_amount;
      v_tax := round(v_net * v_rate, v_scale);
    end if;
    v_wht := round(v_net * v_wrate, v_scale);

    v_out := v_out || jsonb_build_object(
      'line_amount', round(v_amount, v_scale)::text,
      'net_amount', round(v_net, v_scale)::text,
      'tax_amount', round(v_tax, v_scale)::text,
      'gross_amount', round(v_net + v_tax, v_scale)::text,
      'withholding_base', round(case when v_wrate > 0 then v_net else 0 end, v_scale)::text,
      'withholding_amount', round(v_wht, v_scale)::text
    );

    t_subtotal := t_subtotal + v_net;
    t_discount := t_discount + (v_full - v_amount);
    t_tax := t_tax + v_tax;
    t_total := t_total + v_net + v_tax;
    t_wht := t_wht + v_wht;
    case v_treatment
      when 'vatable' then t_vatable := t_vatable + v_net;
      when 'exempt' then t_exempt := t_exempt + v_net;
      when 'zero_rated' then t_zero := t_zero + v_net;
      else null;
    end case;
  end loop;

  return jsonb_build_object(
    'lines', v_out,
    'totals', jsonb_build_object(
      'subtotal', round(t_subtotal, v_scale)::text,
      'discount_total', round(t_discount, v_scale)::text,
      'vatable_amount', round(t_vatable, v_scale)::text,
      'vat_exempt_amount', round(t_exempt, v_scale)::text,
      'zero_rated_amount', round(t_zero, v_scale)::text,
      'tax_total', round(t_tax, v_scale)::text,
      'total', round(t_total, v_scale)::text,
      'withholding_total', round(t_wht, v_scale)::text,
      'percentage_tax_total', round(case when v_pct_rate is null then 0 else t_subtotal * v_pct_rate end, v_scale)::text
    )
  );
end;
$$;

-- Resolves the tax profile for the document date, applies each line's tax codes, runs
-- calculate_lines and stores line and document amounts. Opening invoices carry no tax.
create function private.calculate_document(p_document_id uuid)
returns public.documents
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_doc public.documents;
  v_profile public.tax_profiles;
  v_withholding boolean;
  v_minor smallint;
  v_is_vat boolean;
  v_input jsonb;
  v_result jsonb;
  v_lines jsonb := '[]';
  r record;
  v_i integer := 0;
begin
  select * into v_doc from public.documents where id = p_document_id;
  select * into v_profile from public.tax_profile_on(v_doc.organization_id, v_doc.document_date, v_doc.branch_id);
  if v_profile.id is null and not v_doc.is_opening then
    raise exception 'No tax profile covers %; documents must be dated on or after the books start date', v_doc.document_date
      using errcode = 'LF005';
  end if;
  select withholding_enabled into v_withholding from public.organization_settings where organization_id = v_doc.organization_id;
  select minor_units into v_minor from public.currencies where code = v_doc.currency_code;
  v_is_vat := coalesce(v_profile.registration_type = 'vat_registered', false) and not v_doc.is_opening;

  for r in
    select l.id, l.line_no, l.quantity, l.unit_price, l.discount_rate, l.tax_code_id, l.withholding_code_id,
           vat.kind as vat_kind, vat.vat_treatment as code_treatment, vat.rate as vat_rate,
           wht.kind as wht_kind, wht.rate as wht_rate
    from public.document_lines l
    left join public.tax_codes vat on vat.id = l.tax_code_id
    left join public.tax_codes wht on wht.id = l.withholding_code_id
    where l.document_id = p_document_id
    order by l.line_no
  loop
    if v_is_vat and r.tax_code_id is null then
      raise exception 'Line %: choose the VAT treatment', r.line_no using errcode = 'LF005';
    end if;
    if v_is_vat and r.vat_kind <> 'vat' then
      raise exception 'Line %: the tax must be a VAT code', r.line_no using errcode = 'LF005';
    end if;
    if r.withholding_code_id is not null and (r.wht_kind <> 'withholding' or not v_withholding) then
      raise exception 'Line %: withholding tax is not enabled for this organization', r.line_no using errcode = 'LF005';
    end if;

    v_lines := v_lines || jsonb_build_object(
      'quantity', r.quantity, 'unit_price', r.unit_price, 'discount_rate', r.discount_rate,
      'vat_treatment', case when v_is_vat then r.code_treatment::text else 'none' end,
      'tax_rate', case when v_is_vat then r.vat_rate else 0 end,
      'withholding_rate', case when r.withholding_code_id is not null and not v_doc.is_opening then r.wht_rate end
    );
  end loop;

  v_input := jsonb_build_object(
    'prices_include_tax', v_is_vat and v_doc.prices_include_tax,
    'minor_units', v_minor,
    'percentage_tax_rate', case
      when not v_is_vat and not v_doc.is_opening and v_profile.percentage_tax_enabled
           and v_profile.percentage_tax_basis = 'accrual' then v_profile.percentage_tax_rate end,
    'lines', v_lines
  );
  v_result := private.calculate_lines(v_input);

  for r in
    select l.id, l.tax_code_id, l.withholding_code_id, row_number() over (order by l.line_no) - 1 as idx,
           vat.vat_treatment as code_treatment, vat.rate as vat_rate, wht.rate as wht_rate
    from public.document_lines l
    left join public.tax_codes vat on vat.id = l.tax_code_id
    left join public.tax_codes wht on wht.id = l.withholding_code_id
    where l.document_id = p_document_id
  loop
    update public.document_lines set
      tax_code_id = case when v_is_vat then r.tax_code_id end,
      vat_treatment = case when v_is_vat then r.code_treatment else 'none' end,
      tax_rate = case when v_is_vat and r.code_treatment = 'vatable' then r.vat_rate else 0 end,
      withholding_code_id = case when v_doc.is_opening then null else r.withholding_code_id end,
      withholding_rate = case when v_doc.is_opening then 0 else coalesce(r.wht_rate, 0) end,
      line_amount = (v_result -> 'lines' -> r.idx::integer ->> 'line_amount')::numeric,
      net_amount = (v_result -> 'lines' -> r.idx::integer ->> 'net_amount')::numeric,
      tax_amount = (v_result -> 'lines' -> r.idx::integer ->> 'tax_amount')::numeric,
      gross_amount = (v_result -> 'lines' -> r.idx::integer ->> 'gross_amount')::numeric,
      withholding_amount = (v_result -> 'lines' -> r.idx::integer ->> 'withholding_amount')::numeric
    where id = r.id;
  end loop;

  update public.documents set
    tax_profile_id = v_profile.id,
    prices_include_tax = v_is_vat and prices_include_tax,
    subtotal = (v_result -> 'totals' ->> 'subtotal')::numeric,
    discount_total = (v_result -> 'totals' ->> 'discount_total')::numeric,
    vatable_amount = (v_result -> 'totals' ->> 'vatable_amount')::numeric,
    vat_exempt_amount = (v_result -> 'totals' ->> 'vat_exempt_amount')::numeric,
    zero_rated_amount = (v_result -> 'totals' ->> 'zero_rated_amount')::numeric,
    tax_total = (v_result -> 'totals' ->> 'tax_total')::numeric,
    total = (v_result -> 'totals' ->> 'total')::numeric,
    withholding_total = (v_result -> 'totals' ->> 'withholding_total')::numeric,
    percentage_tax_total = (v_result -> 'totals' ->> 'percentage_tax_total')::numeric
  where id = p_document_id
  returning * into v_doc;

  return v_doc;
end;
$$;

-- Lets the app preview with exactly the server's arithmetic if it ever needs to.
create function public.calculate_tax_preview(p_input jsonb)
returns jsonb
language sql
immutable
set search_path = ''
as $$
  select private.calculate_lines(p_input);
$$;

grant execute on function private.calculate_lines(jsonb) to authenticated;
revoke execute on function public.calculate_tax_preview(jsonb) from public, anon;
grant execute on function public.calculate_tax_preview(jsonb) to authenticated;
