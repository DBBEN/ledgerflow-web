-- Purchases schema (Phase 3, ARCHITECTURE.md §5.4): vendor defaults, EWT timing per bill,
-- BIR 2307 certificates we issue to vendors, attachments (receipts) with a private Storage
-- bucket, and the tax engine's purchase rules (input VAT only from VAT suppliers; withholding
-- base net of VAT when the supplier is VAT-registered, ⚠️ Q7).

-- ---------------------------------------------------------------------------
-- Contacts and documents
-- ---------------------------------------------------------------------------

alter table public.contacts
  add column default_purchase_withholding_code_id uuid,
  add constraint contacts_purchase_withholding_fk foreign key (default_purchase_withholding_code_id, organization_id)
    references public.tax_codes (id, organization_id);

-- EWT on a bill is posted with the bill (default) or when it is paid (Q4); fixed when the
-- bill is posted so later setting changes don't move it.
alter table public.documents
  add column withholding_on_payment boolean not null default false,
  drop constraint documents_sales_contact_chk,
  add constraint documents_contact_chk check (
    document_type not in ('quote', 'invoice', 'credit_note', 'customer_payment', 'customer_refund',
                          'purchase_order', 'bill', 'vendor_credit', 'vendor_payment', 'vendor_refund')
    or contact_id is not null
  );

-- The amount withholding is computed on (VAT excluded), kept so 2307 lines show the exact
-- income payment.
alter table public.document_lines
  add column withholding_base numeric(19, 4) not null default 0;

create or replace function public.save_contact(
  p_organization_id uuid,
  p_contact_id uuid,
  p_contact jsonb,
  p_persons jsonb default '[]',
  p_addresses jsonb default '[]'
)
returns public.contacts
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_contact public.contacts;
  v_base text;
begin
  perform private.require_permission(p_organization_id, 'contacts.records.manage');
  select base_currency into v_base from public.organizations where id = p_organization_id;

  if p_contact_id is null then
    insert into public.contacts (organization_id, display_name, currency_code)
    values (p_organization_id, coalesce(nullif(trim(p_contact ->> 'display_name'), ''), '?'), v_base)
    returning * into v_contact;
  else
    select * into v_contact from public.contacts where id = p_contact_id and organization_id = p_organization_id for update;
    if not found then
      raise exception 'Contact not found' using errcode = 'LF005';
    end if;
  end if;

  update public.contacts set
    display_name = trim(p_contact ->> 'display_name'),
    company_name = nullif(trim(p_contact ->> 'company_name'), ''),
    entity_type = coalesce(p_contact ->> 'entity_type', 'corporation'),
    is_customer = coalesce((p_contact ->> 'is_customer')::boolean, true),
    is_vendor = coalesce((p_contact ->> 'is_vendor')::boolean, false),
    tin = nullif(trim(p_contact ->> 'tin'), ''),
    tin_branch_code = nullif(trim(p_contact ->> 'tin_branch_code'), ''),
    vat_status = coalesce(p_contact ->> 'vat_status', 'unknown'),
    email = nullif(lower(trim(p_contact ->> 'email')), ''),
    phone = nullif(trim(p_contact ->> 'phone'), ''),
    website = nullif(trim(p_contact ->> 'website'), ''),
    payment_terms_id = nullif(p_contact ->> 'payment_terms_id', '')::uuid,
    credit_limit = nullif(p_contact ->> 'credit_limit', '')::numeric,
    is_withholding_agent = coalesce((p_contact ->> 'is_withholding_agent')::boolean, false),
    default_sales_withholding_code_id = nullif(p_contact ->> 'default_sales_withholding_code_id', '')::uuid,
    default_purchase_withholding_code_id = nullif(p_contact ->> 'default_purchase_withholding_code_id', '')::uuid,
    notes = nullif(trim(p_contact ->> 'notes'), ''),
    is_active = coalesce((p_contact ->> 'is_active')::boolean, true)
  where id = v_contact.id
  returning * into v_contact;

  delete from public.contact_persons where contact_id = v_contact.id;
  insert into public.contact_persons (organization_id, contact_id, name, email, phone, position, is_primary)
  select p_organization_id, v_contact.id, trim(x.name), nullif(lower(trim(x.email)), ''), nullif(trim(x.phone), ''),
         nullif(trim(x.position), ''), coalesce(x.is_primary, false)
  from jsonb_to_recordset(coalesce(p_persons, '[]')) as x (name text, email text, phone text, position text, is_primary boolean)
  where nullif(trim(x.name), '') is not null;

  delete from public.contact_addresses where contact_id = v_contact.id;
  insert into public.contact_addresses (organization_id, contact_id, kind, line1, city, province, postal_code, is_default)
  select p_organization_id, v_contact.id, x.kind, coalesce(x.line1, ''), coalesce(x.city, ''), coalesce(x.province, ''),
         coalesce(x.postal_code, ''), coalesce(x.is_default, false)
  from jsonb_to_recordset(coalesce(p_addresses, '[]')) as x (kind text, line1 text, city text, province text, postal_code text, is_default boolean);

  return v_contact;
end;
$$;

-- ---------------------------------------------------------------------------
-- Withholding certificates: the issued side (2307 we give vendors). Lines come from a bill or
-- expense (EWT on the document) or from a payment allocation (EWT on payment).
-- ---------------------------------------------------------------------------

alter table public.withholding_certificates
  add column issued_date date,
  drop constraint withholding_certificates_status_check,
  drop constraint withholding_certificates_check1,
  add constraint withholding_certificates_status_chk check (
    (direction = 'received' and status in ('expected', 'received'))
    or (direction = 'issued' and status in ('expected', 'issued'))
  ),
  add constraint withholding_certificates_received_chk check (status <> 'received' or received_date is not null),
  add constraint withholding_certificates_issued_chk check (status <> 'issued' or issued_date is not null);

alter table public.withholding_certificate_lines
  alter column allocation_id drop not null,
  add column document_id uuid,
  add constraint withholding_certificate_lines_document_fk foreign key (document_id, organization_id)
    references public.documents (id, organization_id) on delete cascade,
  add constraint withholding_certificate_lines_source_chk check ((allocation_id is null) <> (document_id is null));
create unique index withholding_certificate_lines_document_code_idx
  on public.withholding_certificate_lines (document_id, tax_code_id) where document_id is not null;

drop policy withholding_certificates_update on public.withholding_certificates;
create policy withholding_certificates_update_received on public.withholding_certificates for update to authenticated
  using (direction = 'received' and organization_id in (select private.user_org_ids_with('sales.documents.post')))
  with check (direction = 'received' and organization_id in (select private.user_org_ids_with('sales.documents.post')));
create policy withholding_certificates_update_issued on public.withholding_certificates for update to authenticated
  using (direction = 'issued' and organization_id in (select private.user_org_ids_with('purchases.documents.post')))
  with check (direction = 'issued' and organization_id in (select private.user_org_ids_with('purchases.documents.post')));

create or replace function private.withholding_certificates_guard()
returns trigger
language plpgsql
set search_path = ''
as $$
declare
  v_editable text[] := array['status', 'certificate_no', 'received_date', 'issued_date', 'notes', 'updated_at', 'updated_by'];
begin
  if (to_jsonb(new) - v_editable) <> (to_jsonb(old) - v_editable)
     and (select auth.uid()) is not null and current_user = 'authenticated' then
    raise exception 'Only the receipt or issue details of a certificate can be changed' using errcode = 'LF005';
  end if;
  return new;
end;
$$;

-- ---------------------------------------------------------------------------
-- Attachments (receipts and supporting files) on documents. Files live in the private
-- "attachments" Storage bucket under <organization_id>/<document_id>/<file>.
-- ---------------------------------------------------------------------------

create table public.attachments (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations (id) on delete cascade,
  document_id uuid not null,
  storage_path text not null unique,
  file_name text not null check (length(trim(file_name)) > 0),
  content_type text not null,
  size_bytes integer not null check (size_bytes > 0 and size_bytes <= 10485760),
  created_at timestamptz not null default now(),
  created_by uuid default auth.uid(),
  unique (id, organization_id),
  foreign key (document_id, organization_id) references public.documents (id, organization_id) on delete cascade,
  check (storage_path like organization_id::text || '/' || document_id::text || '/%')
);
create index attachments_document_idx on public.attachments (document_id, organization_id);

alter table public.attachments enable row level security;

create function private.user_org_ids_attaching()
returns setof uuid
language sql
stable
security definer
set search_path = ''
as $$
  select private.user_org_ids_with('sales.documents.create')
  union
  select private.user_org_ids_with('purchases.documents.create');
$$;
grant execute on function private.user_org_ids_attaching() to authenticated;

create policy attachments_select on public.attachments for select to authenticated
  using (organization_id in (select private.user_org_ids()));
create policy attachments_insert on public.attachments for insert to authenticated
  with check (organization_id in (select private.user_org_ids_attaching()) and created_by = (select auth.uid()));
create policy attachments_delete on public.attachments for delete to authenticated
  using (organization_id in (select private.user_org_ids_attaching()));
revoke update, truncate on public.attachments from authenticated;

select private.enable_audit('public.attachments');

-- The Storage bucket and its policies exist only on a real Supabase stack (not in PGlite).
do $$
begin
  if to_regclass('storage.buckets') is null then
    return;
  end if;
  insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
  values ('attachments', 'attachments', false, 10485760,
          array['image/jpeg', 'image/png', 'image/webp', 'image/heic', 'application/pdf'])
  on conflict (id) do nothing;

  execute $p$
    create policy attachments_objects_select on storage.objects for select to authenticated
    using (bucket_id = 'attachments' and (storage.foldername(name))[1]::uuid in (select private.user_org_ids()))
  $p$;
  execute $p$
    create policy attachments_objects_insert on storage.objects for insert to authenticated
    with check (bucket_id = 'attachments' and (storage.foldername(name))[1]::uuid in (select private.user_org_ids_attaching()))
  $p$;
  execute $p$
    create policy attachments_objects_delete on storage.objects for delete to authenticated
    using (bucket_id = 'attachments' and (storage.foldername(name))[1]::uuid in (select private.user_org_ids_attaching()))
  $p$;
end;
$$;

-- ---------------------------------------------------------------------------
-- Tax engine: purchase rules.
-- New input "supplier_vat_rate": set when a non-VAT organization buys from a VAT-registered
-- supplier. The price stays the cost (VAT included, not claimable), but the withholding base
-- excludes VAT: base = amount ÷ (1 + supplier_vat_rate) (⚠️ Q7). Lines with vat_treatment
-- "non_vat_supplier" (VAT organization buying from a non-VAT supplier) carry no VAT.
-- ---------------------------------------------------------------------------

create or replace function private.calculate_lines(p_input jsonb)
returns jsonb
language plpgsql
immutable
set search_path = ''
as $$
declare
  v_scale integer := coalesce((p_input ->> 'minor_units')::integer, 2);
  v_inclusive boolean := coalesce((p_input ->> 'prices_include_tax')::boolean, false);
  v_pct_rate numeric := nullif(p_input ->> 'percentage_tax_rate', '')::numeric;
  v_supplier_rate numeric := coalesce(nullif(p_input ->> 'supplier_vat_rate', '')::numeric, 0);
  v_line jsonb;
  v_out jsonb := '[]';
  v_qty numeric; v_price numeric; v_disc numeric; v_rate numeric; v_wrate numeric;
  v_treatment text;
  v_full numeric; v_amount numeric; v_net numeric; v_tax numeric; v_base numeric; v_wht numeric;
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
    v_base := case
      when v_wrate = 0 then 0
      when v_treatment = 'none' and v_supplier_rate > 0 then round(v_net / (1 + v_supplier_rate), v_scale)
      else v_net
    end;
    v_wht := round(v_base * v_wrate, v_scale);

    v_out := v_out || jsonb_build_object(
      'line_amount', round(v_amount, v_scale)::text,
      'net_amount', round(v_net, v_scale)::text,
      'tax_amount', round(v_tax, v_scale)::text,
      'gross_amount', round(v_net + v_tax, v_scale)::text,
      'withholding_base', round(v_base, v_scale)::text,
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
-- calculate_lines and stores line and document amounts. Opening documents carry no tax.
-- Purchases: a VAT organization claims input VAT only from suppliers not marked non-VAT or
-- exempt (their lines become "non_vat_supplier"); a non-VAT organization's cost includes the
-- supplier's VAT. Percentage tax accrues on sales documents only.
create or replace function private.calculate_document(p_document_id uuid)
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
  v_purchase boolean;
  v_sales boolean;
  v_vendor_vat text;
  v_supplier_non_vat boolean;
  v_supplier_rate numeric;
  v_direction text;
  v_input jsonb;
  v_result jsonb;
  v_lines jsonb := '[]';
  r record;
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
  v_purchase := v_doc.document_type in ('purchase_order', 'bill', 'vendor_credit', 'expense');
  v_sales := v_doc.document_type in ('quote', 'sales_order', 'invoice', 'credit_note');
  v_direction := case when v_purchase then 'purchase' else 'sales' end;
  if v_purchase then
    select vat_status into v_vendor_vat from public.contacts where id = v_doc.contact_id;
  end if;
  v_supplier_non_vat := v_purchase and v_is_vat and coalesce(v_vendor_vat in ('non_vat', 'exempt'), false);
  if v_purchase and not v_is_vat and not v_doc.is_opening and v_vendor_vat = 'vat_registered' then
    select (j.rules ->> 'default_vat_rate')::numeric into v_supplier_rate
    from public.organizations o join public.tax_jurisdictions j on j.country_code = o.country_code
    where o.id = v_doc.organization_id;
  end if;

  for r in
    select l.id, l.line_no, l.quantity, l.unit_price, l.discount_rate, l.tax_code_id, l.withholding_code_id,
           vat.kind as vat_kind, vat.vat_treatment as code_treatment, vat.rate as vat_rate, vat.direction as vat_direction,
           wht.kind as wht_kind, wht.rate as wht_rate
    from public.document_lines l
    left join public.tax_codes vat on vat.id = l.tax_code_id
    left join public.tax_codes wht on wht.id = l.withholding_code_id
    where l.document_id = p_document_id
    order by l.line_no
  loop
    if v_is_vat and not v_supplier_non_vat then
      if r.tax_code_id is null then
        raise exception 'Line %: choose the VAT treatment', r.line_no using errcode = 'LF005';
      end if;
      if r.vat_kind <> 'vat' then
        raise exception 'Line %: the tax must be a VAT code', r.line_no using errcode = 'LF005';
      end if;
      if r.vat_direction not in ('both', v_direction) then
        raise exception 'Line %: this VAT code is for % only', r.line_no, r.vat_direction using errcode = 'LF005';
      end if;
    end if;
    if r.withholding_code_id is not null and (r.wht_kind <> 'withholding' or not v_withholding) then
      raise exception 'Line %: withholding tax is not enabled for this organization', r.line_no using errcode = 'LF005';
    end if;
    if r.withholding_code_id is not null and v_doc.document_type = 'vendor_credit' then
      raise exception 'Line %: vendor credits don''t carry withholding tax', r.line_no using errcode = 'LF005';
    end if;

    v_lines := v_lines || jsonb_build_object(
      'quantity', r.quantity, 'unit_price', r.unit_price, 'discount_rate', r.discount_rate,
      'vat_treatment', case when v_supplier_non_vat then 'non_vat_supplier' when v_is_vat then r.code_treatment::text else 'none' end,
      'tax_rate', case when v_is_vat and not v_supplier_non_vat then r.vat_rate else 0 end,
      'withholding_rate', case when r.withholding_code_id is not null and not v_doc.is_opening then r.wht_rate end
    );
  end loop;

  v_input := jsonb_build_object(
    'prices_include_tax', v_is_vat and not v_supplier_non_vat and v_doc.prices_include_tax,
    'minor_units', v_minor,
    'percentage_tax_rate', case
      when v_sales and not v_is_vat and not v_doc.is_opening and v_profile.percentage_tax_enabled
           and v_profile.percentage_tax_basis = 'accrual' then v_profile.percentage_tax_rate end,
    'supplier_vat_rate', v_supplier_rate,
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
      tax_code_id = case when v_is_vat and not v_supplier_non_vat then r.tax_code_id end,
      vat_treatment = case when v_supplier_non_vat then 'non_vat_supplier' when v_is_vat then r.code_treatment else 'none' end,
      tax_rate = case when v_is_vat and not v_supplier_non_vat and r.code_treatment = 'vatable' then r.vat_rate else 0 end,
      withholding_code_id = case when v_doc.is_opening then null else r.withholding_code_id end,
      withholding_rate = case when v_doc.is_opening then 0 else coalesce(r.wht_rate, 0) end,
      line_amount = (v_result -> 'lines' -> r.idx::integer ->> 'line_amount')::numeric,
      net_amount = (v_result -> 'lines' -> r.idx::integer ->> 'net_amount')::numeric,
      tax_amount = (v_result -> 'lines' -> r.idx::integer ->> 'tax_amount')::numeric,
      gross_amount = (v_result -> 'lines' -> r.idx::integer ->> 'gross_amount')::numeric,
      withholding_base = (v_result -> 'lines' -> r.idx::integer ->> 'withholding_base')::numeric,
      withholding_amount = (v_result -> 'lines' -> r.idx::integer ->> 'withholding_amount')::numeric
    where id = r.id;
  end loop;

  update public.documents set
    tax_profile_id = v_profile.id,
    prices_include_tax = v_is_vat and not v_supplier_non_vat and prices_include_tax,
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
