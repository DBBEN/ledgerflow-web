-- Sales receipts: a sale paid on the spot (walk-in or quick sale). Posted like an invoice but
-- the total goes straight to the cash, bank or e-wallet account it was received into (no AR);
-- the customer is optional. Status is 'paid' when posted. Edit by reversal, void, delete draft
-- as for invoices. Reports, tax summaries and the VAT threshold count receipts with invoices.

insert into public.document_type_defaults (document_type, prefix, label) values ('sales_receipt', 'SR-', 'Sales Receipt')
on conflict (document_type) do nothing;


create or replace function private.document_permission(p_document_type public.document_type, p_action text)
returns text
language sql
immutable
set search_path = ''
as $$
  select case
    when p_document_type in ('journal', 'opening_balance') then private.journal_permission(p_document_type, p_action)
    when p_document_type in ('quote', 'sales_order', 'invoice', 'sales_receipt', 'credit_note', 'customer_payment', 'customer_refund')
      then 'sales.documents.' || p_action
    when p_document_type in ('purchase_order', 'bill', 'vendor_credit', 'vendor_payment', 'vendor_refund', 'expense')
      then 'purchases.documents.' || p_action
    when p_document_type in ('transfer', 'bank_deposit') then 'banking.transactions.manage'
    else 'accountant.journals.' || p_action
  end;
$$;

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
  v_sales := v_doc.document_type in ('quote', 'sales_order', 'invoice', 'sales_receipt', 'credit_note');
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

-- Sales receipt: Dr the account received into (instead of AR); the rest as an invoice.
create or replace function private.build_sales_entry(p_document public.documents)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_entry uuid;
  v_n integer := 0;
  v_sign integer := case when p_document.document_type = 'credit_note' then -1 else 1 end;
  v_org uuid := p_document.organization_id;
  r record;
begin
  v_entry := private.new_entry(p_document, 'original', p_document.document_date);

  if p_document.document_type = 'sales_receipt' then
    v_n := private.add_line(v_entry, v_org, v_n, p_document.cash_account_id, p_document.total, p_document.number,
                            p_document.contact_id);
  else
    v_n := private.add_line(v_entry, v_org, v_n, private.system_account(v_org, 'accounts_receivable'),
                            v_sign * p_document.total, p_document.number, p_document.contact_id, p_document.id);
  end if;

  if p_document.is_opening then
    v_n := private.add_line(v_entry, v_org, v_n, private.system_account(v_org, 'opening_balance_equity'),
                            -v_sign * p_document.total, 'Opening balance', p_document.contact_id);
    return v_entry;
  end if;

  for r in
    select account_id, tax_code_id, sum(net_amount) as net
    from public.document_lines where document_id = p_document.id
    group by account_id, tax_code_id
    order by min(line_no)
  loop
    v_n := private.add_line(v_entry, v_org, v_n, r.account_id, -v_sign * r.net, null, p_document.contact_id, null, r.tax_code_id);
  end loop;

  for r in
    select l.tax_code_id, t.sales_account_id, sum(l.tax_amount) as tax
    from public.document_lines l join public.tax_codes t on t.id = l.tax_code_id
    where l.document_id = p_document.id
    group by l.tax_code_id, t.sales_account_id
    having sum(l.tax_amount) <> 0
  loop
    if r.sales_account_id is null then
      raise exception 'Tax code has no output tax account' using errcode = 'LF005';
    end if;
    v_n := private.add_line(v_entry, v_org, v_n, r.sales_account_id, -v_sign * r.tax, null, p_document.contact_id, null, r.tax_code_id);
  end loop;

  if p_document.percentage_tax_total <> 0 then
    v_n := private.add_line(v_entry, v_org, v_n, private.system_account(v_org, 'percentage_tax_expense'),
                            v_sign * p_document.percentage_tax_total, 'Percentage tax');
    v_n := private.add_line(v_entry, v_org, v_n, private.system_account(v_org, 'percentage_tax_payable'),
                            -v_sign * p_document.percentage_tax_total, 'Percentage tax');
  end if;

  return v_entry;
end;
$$;

create or replace function private.post_sales_document(p_document_id uuid)
returns public.documents
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_doc public.documents;
  v_entry uuid;
begin
  v_doc := private.calculate_document(p_document_id);
  if not exists (select 1 from public.document_lines where document_id = p_document_id) then
    raise exception 'Add at least one line' using errcode = 'LF005';
  end if;
  if v_doc.total <= 0 then
    raise exception 'The total must be more than zero' using errcode = 'LF005';
  end if;

  update public.documents set
    number = coalesce(number, private.next_document_number(organization_id, document_type)),
    contact_snapshot = private.contact_snapshot(contact_id),
    due_date = case when document_type = 'invoice' then coalesce(due_date, private.due_date(payment_terms_id, document_date)) end
  where id = p_document_id
  returning * into v_doc;

  v_entry := private.build_sales_entry(v_doc);

  update public.documents set
    status = case when document_type = 'sales_receipt' then 'paid' else 'open' end::public.document_status, current_entry_id = v_entry, posted_at = now(), posted_by = (select auth.uid())
  where id = p_document_id;
  perform private.refresh_document_balance(p_document_id);

  select * into v_doc from public.documents where id = p_document_id;
  return v_doc;
end;
$$;

create or replace function public.save_sales_document(
  p_organization_id uuid,
  p_document_id uuid,
  p_document_type public.document_type,
  p_header jsonb,
  p_lines jsonb,
  p_post boolean default false
)
returns public.documents
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_org public.organizations;
  v_doc public.documents;
  v_contact public.contacts;
  v_date date := nullif(p_header ->> 'document_date', '')::date;
  v_opening boolean := coalesce((p_header ->> 'is_opening')::boolean, false) and p_document_type = 'invoice';
  v_terms uuid := nullif(p_header ->> 'payment_terms_id', '')::uuid;
  v_was_posted boolean := false;
  v_credit_for uuid := nullif(p_header ->> 'credit_for_invoice_id', '')::uuid;
  v_cash uuid := nullif(p_header ->> 'cash_account_id', '')::uuid;
  v_contact_id uuid := nullif(p_header ->> 'contact_id', '')::uuid;
  v_branch uuid;
  r record;
begin
  if p_document_type not in ('quote', 'invoice', 'sales_receipt', 'credit_note') then
    raise exception 'save_sales_document handles quotes, invoices, sales receipts and credit notes' using errcode = 'LF005';
  end if;
  perform private.require_permission(p_organization_id, private.document_permission(p_document_type, 'create'));
  select * into v_org from public.organizations where id = p_organization_id;
  -- A sales receipt may be for a walk-in customer (no contact).
  if p_document_type <> 'sales_receipt' or v_contact_id is not null then
    v_contact := private.require_customer(p_organization_id, v_contact_id);
  end if;
  if p_document_type = 'sales_receipt' then
    perform private.require_money_account(p_organization_id, v_cash);
  end if;

  if v_date is null then
    raise exception 'Choose a date' using errcode = 'LF005';
  end if;
  if not v_opening and v_date < v_org.books_start_date then
    raise exception 'The date must be on or after the books start date (%)', v_org.books_start_date using errcode = 'LF005';
  end if;
  if v_opening and v_date >= v_org.books_start_date then
    raise exception 'Opening invoices are dated before the books start date (%)', v_org.books_start_date using errcode = 'LF005';
  end if;
  if v_contact.id is not null and v_contact.currency_code <> v_org.base_currency then
    raise exception 'Foreign-currency customers are supported from Phase 6' using errcode = 'LF005';
  end if;

  if jsonb_typeof(coalesce(p_lines, '[]')) <> 'array' then
    raise exception 'Lines must be an array' using errcode = 'LF005';
  end if;
  for r in
    select e.ord, x.*, a.id as found_account, a.is_active as account_active, a.account_type,
           i.id as found_item, i.is_active as item_active
    from jsonb_array_elements(coalesce(p_lines, '[]')) with ordinality as e (value, ord)
    cross join lateral jsonb_to_record(e.value) as x (
      item_id uuid, description text, quantity numeric, unit_price numeric, discount_rate numeric,
      account_id uuid, tax_code_id uuid, withholding_code_id uuid)
    left join public.accounts a on a.id = x.account_id and a.organization_id = p_organization_id
    left join public.items i on i.id = x.item_id and i.organization_id = p_organization_id
  loop
    if r.item_id is not null and (r.found_item is null or not r.item_active) then
      raise exception 'Line %: the item is missing or archived', r.ord using errcode = 'LF005';
    end if;
    if r.item_id is null and nullif(trim(r.description), '') is null then
      raise exception 'Line %: choose an item or enter a description', r.ord using errcode = 'LF005';
    end if;
    if coalesce(r.quantity, 0) <= 0 then
      raise exception 'Line %: quantity must be more than zero', r.ord using errcode = 'LF005';
    end if;
    if coalesce(r.unit_price, -1) < 0 then
      raise exception 'Line %: enter a rate of zero or more', r.ord using errcode = 'LF005';
    end if;
    if coalesce(r.discount_rate, 0) < 0 or coalesce(r.discount_rate, 0) >= 1 then
      raise exception 'Line %: discount must be between 0%% and 100%%', r.ord using errcode = 'LF005';
    end if;
    if not v_opening then
      if r.found_account is null then
        raise exception 'Line %: choose an income account', r.ord using errcode = 'LF005';
      end if;
      if not r.account_active or r.account_type <> 'income' then
        raise exception 'Line %: the account must be an active income account', r.ord using errcode = 'LF005';
      end if;
    end if;
  end loop;

  select id into v_branch from public.branches where organization_id = p_organization_id and is_head_office;

  if p_document_id is null then
    insert into public.documents (organization_id, document_type, status, document_date, contact_id, branch_id, currency_code)
    values (p_organization_id, p_document_type, 'draft', v_date, v_contact.id, v_branch, v_org.base_currency)
    returning * into v_doc;
    if v_credit_for is not null then
      if not exists (select 1 from public.documents where id = v_credit_for and organization_id = p_organization_id
                     and document_type = 'invoice' and contact_id = v_contact.id) then
        raise exception 'The original invoice belongs to another customer' using errcode = 'LF005';
      end if;
      insert into public.document_relations (organization_id, from_document_id, to_document_id, relation)
      values (p_organization_id, v_credit_for, v_doc.id, 'credit_for');
    end if;
  else
    select * into v_doc from public.documents where id = p_document_id for update;
    if not found or v_doc.organization_id <> p_organization_id or v_doc.document_type <> p_document_type then
      raise exception 'Document not found' using errcode = 'LF005';
    end if;
    if v_doc.status = 'void' or (v_doc.document_type = 'quote' and v_doc.status in ('closed', 'declined')) then
      raise exception 'A % document cannot be edited', v_doc.status using errcode = 'LF004';
    end if;
    v_was_posted := v_doc.document_type <> 'quote' and v_doc.status <> 'draft';
    if v_was_posted then
      perform private.require_permission(p_organization_id, private.document_permission(p_document_type, 'post'));
      if v_contact.id is distinct from v_doc.contact_id and exists (
        select 1 from public.allocations where reversed_at is null
          and (source_document_id = v_doc.id or target_document_id = v_doc.id)
      ) then
        raise exception 'Remove the payments and credits applied to this document before changing the customer'
          using errcode = 'LF004';
      end if;
    end if;
  end if;

  update public.documents set
    contact_id = v_contact.id,
    document_date = v_date,
    due_date = case when p_document_type = 'invoice'
                    then coalesce(nullif(p_header ->> 'due_date', '')::date, private.due_date(v_terms, v_date)) end,
    expiry_date = case when p_document_type = 'quote' then nullif(p_header ->> 'expiry_date', '')::date end,
    payment_terms_id = case when p_document_type = 'sales_receipt' then null else v_terms end,
    cash_account_id = case when p_document_type = 'sales_receipt' then v_cash end,
    payment_method = case when p_document_type = 'sales_receipt' then nullif(trim(p_header ->> 'payment_method'), '') end,
    reference = nullif(trim(p_header ->> 'reference'), ''),
    notes = nullif(trim(p_header ->> 'notes'), ''),
    terms_text = nullif(trim(p_header ->> 'terms_text'), ''),
    prices_include_tax = coalesce((p_header ->> 'prices_include_tax')::boolean, false),
    is_opening = v_opening
  where id = v_doc.id;

  delete from public.document_lines where document_id = v_doc.id;
  insert into public.document_lines
    (organization_id, document_id, line_no, item_id, description, quantity, unit_price, discount_rate, account_id,
     tax_code_id, withholding_code_id, branch_id)
  select p_organization_id, v_doc.id, e.ord, x.item_id, nullif(trim(x.description), ''), x.quantity, x.unit_price,
         coalesce(x.discount_rate, 0), x.account_id, x.tax_code_id, x.withholding_code_id, v_branch
  from jsonb_array_elements(coalesce(p_lines, '[]')) with ordinality as e (value, ord)
  cross join lateral jsonb_to_record(e.value) as x (
    item_id uuid, description text, quantity numeric, unit_price numeric, discount_rate numeric,
    account_id uuid, tax_code_id uuid, withholding_code_id uuid);

  v_doc := private.calculate_document(v_doc.id);

  if v_was_posted then
    perform private.reverse_entry(v_doc.current_entry_id);
    update public.documents set
      current_entry_id = private.build_sales_entry(v_doc),
      contact_snapshot = private.contact_snapshot(contact_id)
    where id = v_doc.id;
    if (p_document_type = 'invoice' and private.open_balance(v_doc.id) < 0)
       or (p_document_type = 'credit_note' and private.open_balance(v_doc.id) > 0) then
      raise exception 'The new total is less than the amount already paid or applied' using errcode = 'LF004';
    end if;
    perform private.refresh_document_balance(v_doc.id);
  elsif p_post and p_document_type <> 'quote' then
    perform private.require_permission(p_organization_id, private.document_permission(p_document_type, 'post'));
    perform private.post_sales_document(v_doc.id);
  end if;

  select * into v_doc from public.documents where id = v_doc.id;
  return v_doc;
end;
$$;

create or replace function public.post_document(p_document_id uuid)
returns public.documents
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_doc public.documents;
  v_entry uuid;
begin
  select * into v_doc from public.documents where id = p_document_id for update;
  if not found or not private.is_member(v_doc.organization_id) then
    raise exception 'Document not found' using errcode = 'LF005';
  end if;
  perform private.require_permission(v_doc.organization_id, private.document_permission(v_doc.document_type, 'post'));
  if v_doc.status <> 'draft' then
    raise exception 'Only drafts can be posted (this document is %)', v_doc.status using errcode = 'LF004';
  end if;

  if v_doc.document_type in ('journal', 'opening_balance') then
    v_entry := private.post_journal_entry(v_doc);
    update public.documents
    set status = 'posted',
        number = coalesce(number, private.next_document_number(organization_id, document_type)),
        current_entry_id = v_entry,
        posted_at = now(),
        posted_by = (select auth.uid())
    where id = v_doc.id
    returning * into v_doc;
    return v_doc;
  elsif v_doc.document_type in ('invoice', 'sales_receipt', 'credit_note') then
    return private.post_sales_document(v_doc.id);
  elsif v_doc.document_type in ('bill', 'expense', 'vendor_credit') then
    return private.post_purchase_document(v_doc.id);
  elsif v_doc.document_type = 'purchase_order' then
    return private.issue_purchase_order(v_doc.id);
  else
    raise exception 'Posting % documents this way is not supported', v_doc.document_type using errcode = 'LF005';
  end if;
end;
$$;

-- Sales receipts count as sales; document_count counts invoices and receipts.
create or replace function public.sales_by(p_organization_id uuid, p_from date, p_to date, p_group text, p_basis text default 'accrual')
returns table (group_key text, label text, document_count bigint, quantity numeric, amount numeric)
language plpgsql
stable
security invoker
set search_path = ''
as $$
begin
  if p_group = 'item' then
    return query
      select l.item_id::text, i.name, count(distinct d.id) filter (where d.document_type in ('invoice', 'sales_receipt')),
             sum(case when d.document_type = 'credit_note' then -l.quantity else l.quantity end)::numeric(19, 4),
             sum(case when d.document_type = 'credit_note' then -l.net_amount else l.net_amount end)::numeric(19, 4)
      from public.document_lines l
      join public.documents d on d.id = l.document_id
      left join public.items i on i.id = l.item_id
      where d.organization_id = p_organization_id
        and d.document_type in ('invoice', 'sales_receipt', 'credit_note') and not d.is_opening
        and d.current_entry_id is not null and d.status <> 'void'
        and d.document_date between p_from and p_to
      group by l.item_id, i.name
      order by 5 desc;
  elsif p_group in ('customer', 'month') then
    return query
      select case when p_group = 'customer' then m.contact_id::text else to_char(date_trunc('month', m.entry_date), 'YYYY-MM-DD') end,
             case when p_group = 'customer' then c.display_name else to_char(date_trunc('month', m.entry_date), 'YYYY-MM-DD') end,
             count(distinct d.id) filter (where d.document_type in ('invoice', 'sales_receipt')),
             null::numeric,
             (-sum(m.amount))::numeric(19, 4)
      from private.pnl_movements(p_organization_id, p_from, p_to, p_basis) m
      join public.accounts a on a.id = m.account_id and a.account_type = 'income'
      join public.documents d on d.id = m.document_id and d.document_type in ('invoice', 'sales_receipt', 'credit_note')
      left join public.contacts c on c.id = m.contact_id
      group by 1, 2
      having sum(m.amount) <> 0
      order by case when p_group = 'month' then min(m.entry_date) end, 5 desc;
  else
    raise exception 'Unknown grouping %', p_group using errcode = 'LF005';
  end if;
end;
$$;

create or replace function private.vat_lines(p_organization_id uuid, p_from date, p_to date)
returns table (side text, contact_id uuid, tax_code_id uuid, vat_treatment public.vat_treatment, is_tax boolean, amount numeric)
language sql
stable
security invoker
set search_path = ''
as $$
  select s.side, jl.contact_id, t.id,
         coalesce((select dl.vat_treatment from public.document_lines dl
                   where dl.document_id = d.id and dl.tax_code_id = t.id and dl.vat_treatment is not null limit 1),
                  t.vat_treatment),
         s.is_tax,
         case when s.side = 'sales' then jl.credit - jl.debit else jl.debit - jl.credit end
  from public.journal_lines jl
  join public.journal_entries je on je.id = jl.journal_entry_id
  join public.documents d on d.id = je.document_id
  join public.tax_codes t on t.id = jl.tax_code_id and t.kind = 'vat'
  cross join lateral (
    select case
             when d.document_type in ('invoice', 'sales_receipt', 'credit_note') then 'sales'
             when d.document_type in ('bill', 'expense', 'vendor_credit') then 'purchase'
             when jl.account_id = t.sales_account_id then 'sales'
             else 'purchase'
           end as side,
           coalesce(jl.account_id = t.sales_account_id, false) or coalesce(jl.account_id = t.purchase_account_id, false) as is_tax
  ) s
  where jl.organization_id = p_organization_id and je.entry_date between p_from and p_to;
$$;

create or replace function public.vat_by_contact(p_organization_id uuid, p_from date, p_to date, p_side text)
returns table (contact_id uuid, contact_name text, tin text, exempt numeric, zero_rated numeric, taxable numeric,
               no_vat numeric, tax numeric, gross numeric)
language sql
stable
security invoker
set search_path = ''
as $$
  with v as (
    select contact_id, vat_treatment, is_tax, amount
    from private.vat_lines(p_organization_id, p_from, p_to)
    where side = p_side
    union all
    select jl.contact_id, null, false,
           case when p_side = 'sales' then jl.credit - jl.debit else jl.debit - jl.credit end
    from public.journal_lines jl
    join public.journal_entries je on je.id = jl.journal_entry_id
    join public.documents d on d.id = je.document_id
    join public.accounts a on a.id = jl.account_id
    where jl.organization_id = p_organization_id and je.entry_date between p_from and p_to
      and jl.tax_code_id is null
      and a.account_type in ('income', 'expense', 'asset') and not private.is_cash_account(a.account_subtype, a.system_key)
      and a.account_subtype not in ('accounts_receivable', 'input_tax', 'withholding_receivable')
      and d.document_type = any (case when p_side = 'sales' then array['invoice', 'sales_receipt', 'credit_note']::public.document_type[]
                                      else array['bill', 'expense', 'vendor_credit']::public.document_type[] end)
      and not d.is_opening
      and (p_side = 'purchase' or a.account_type = 'income')
  )
  select c.id, coalesce(c.company_name, c.display_name), c.tin || coalesce('-' || c.tin_branch_code, ''),
         coalesce(sum(amount) filter (where not is_tax and vat_treatment = 'exempt'), 0)::numeric(19, 4),
         coalesce(sum(amount) filter (where not is_tax and vat_treatment = 'zero_rated'), 0)::numeric(19, 4),
         coalesce(sum(amount) filter (where not is_tax and vat_treatment = 'vatable'), 0)::numeric(19, 4),
         coalesce(sum(amount) filter (where not is_tax and (vat_treatment is null or vat_treatment in ('non_vat_supplier', 'none'))), 0)::numeric(19, 4),
         coalesce(sum(amount) filter (where is_tax), 0)::numeric(19, 4),
         coalesce(sum(amount), 0)::numeric(19, 4)
  from v
  left join public.contacts c on c.id = v.contact_id
  group by c.id, c.company_name, c.display_name, c.tin, c.tin_branch_code
  having sum(abs(amount)) <> 0
  order by 2 nulls last;
$$;

-- Percentage tax: receipts now include sales receipts (collected when made).
create or replace function public.percentage_tax_summary(p_organization_id uuid, p_from date, p_to date)
returns table (month date, rate numeric, gross_sales numeric, receipts numeric, tax_on_sales numeric, tax_on_receipts numeric,
               tax_accrued numeric)
language sql
stable
security invoker
set search_path = ''
as $$
  with months as (
    select generate_series(date_trunc('month', p_from), date_trunc('month', p_to), interval '1 month')::date as month
  ),
  sales as (
    select date_trunc('month', je.entry_date)::date as month,
           sum(jl.credit - jl.debit) filter (where a.account_type = 'income' and d.document_type in ('invoice', 'sales_receipt', 'credit_note')) as sales,
           sum(jl.credit - jl.debit) filter (where a.system_key = 'percentage_tax_payable') as accrued
    from public.journal_lines jl
    join public.journal_entries je on je.id = jl.journal_entry_id
    join public.accounts a on a.id = jl.account_id
    join public.documents d on d.id = je.document_id
    where jl.organization_id = p_organization_id and je.entry_date between p_from and p_to
    group by 1
  ),
  receipts as (
    select month, sum(amount) as receipts from (
      select date_trunc('month', al.allocation_date)::date as month, al.amount
      from public.allocations al
      join public.documents s on s.id = al.source_document_id and s.document_type = 'customer_payment'
      join public.documents t on t.id = al.target_document_id and t.document_type = 'invoice'
      where al.organization_id = p_organization_id and al.reversed_at is null
        and al.allocation_date between p_from and p_to
      union all
      -- Sales receipts are collected when made.
      select date_trunc('month', d.document_date)::date, d.total
      from public.documents d
      where d.organization_id = p_organization_id and d.document_type = 'sales_receipt' and d.status = 'paid'
        and d.document_date between p_from and p_to
    ) x
    group by 1
  ),
  rates as (
    select m.month,
           (select coalesce(tp.percentage_tax_rate, 0) from public.tax_profiles tp
            where tp.organization_id = p_organization_id and tp.branch_id is null and tp.percentage_tax_enabled
              and tp.effective_during @> (m.month + interval '1 month' - interval '1 day')::date
            limit 1) as rate
    from months m
  )
  select m.month, coalesce(r.rate, 0)::numeric(9, 6),
         coalesce(s.sales, 0)::numeric(19, 4), coalesce(rc.receipts, 0)::numeric(19, 4),
         round(coalesce(s.sales, 0) * coalesce(r.rate, 0), 2)::numeric(19, 4),
         round(coalesce(rc.receipts, 0) * coalesce(r.rate, 0), 2)::numeric(19, 4),
         coalesce(s.accrued, 0)::numeric(19, 4)
  from months m
  left join rates r on r.month = m.month
  left join sales s on s.month = m.month
  left join receipts rc on rc.month = m.month
  order by m.month;
$$;

create or replace function public.vat_threshold_status(p_organization_id uuid, p_as_of date)
returns table (registration_type public.registration_type, threshold numeric, warning_ratio numeric, sales_12m numeric)
language sql
stable
security invoker
set search_path = ''
as $$
  select tp.registration_type,
         (j.rules ->> 'vat_threshold')::numeric,
         coalesce((j.rules ->> 'vat_threshold_warning_ratio')::numeric, 1),
         coalesce((
           select sum(jl.credit - jl.debit)
           from public.journal_lines jl
           join public.journal_entries je on je.id = jl.journal_entry_id
           join public.accounts a on a.id = jl.account_id
           join public.documents d on d.id = je.document_id
           where jl.organization_id = p_organization_id
             and je.entry_date > (p_as_of - interval '1 year')::date and je.entry_date <= p_as_of
             and a.account_type = 'income' and d.document_type in ('invoice', 'sales_receipt', 'credit_note')
         ), 0)::numeric(19, 4)
  from public.tax_profiles tp
  join public.tax_jurisdictions j on j.country_code = tp.country_code
  where tp.organization_id = p_organization_id and tp.branch_id is null and tp.effective_during @> p_as_of
  limit 1;
$$;

-- ---------------------------------------------------------------------------
-- Sales and expenses by item, transaction by transaction: one row per posted line of the
-- documents' current entries (the entries are built from these lines, so totals agree with the
-- ledger; ARCHITECTURE §6.7). Credit notes and vendor credits are negative. amount is net of
-- VAT; total includes the line's VAT. Accrual basis.
-- ---------------------------------------------------------------------------

create function public.sales_lines_report(p_organization_id uuid, p_from date, p_to date)
returns table (document_id uuid, document_type public.document_type, number text, document_date date, due_date date,
               status public.document_status, contact_id uuid, contact_name text, item_id uuid, item_name text,
               quantity numeric, amount numeric, total numeric)
language sql
stable
security invoker
set search_path = ''
as $$
  select d.id, d.document_type, d.number, d.document_date, d.due_date, d.status, c.id, c.display_name, i.id,
         coalesce(i.name, l.description),
         (s.sign * l.quantity)::numeric(19, 4), (s.sign * l.net_amount)::numeric(19, 4),
         (s.sign * (l.net_amount + l.tax_amount))::numeric(19, 4)
  from public.document_lines l
  join public.documents d on d.id = l.document_id
  cross join lateral (select case when d.document_type = 'credit_note' then -1 else 1 end as sign) s
  left join public.items i on i.id = l.item_id
  left join public.contacts c on c.id = d.contact_id
  where d.organization_id = p_organization_id
    and d.document_type in ('invoice', 'sales_receipt', 'credit_note') and not d.is_opening
    and d.current_entry_id is not null and d.status <> 'void'
    and d.document_date between p_from and p_to
  order by coalesce(i.name, l.description), d.document_date, d.number, l.line_no;
$$;

-- account is the expense or asset account of the line, for lines without an item.
create function public.purchase_lines_report(p_organization_id uuid, p_from date, p_to date)
returns table (document_id uuid, document_type public.document_type, number text, document_date date, due_date date,
               status public.document_status, contact_id uuid, contact_name text, item_id uuid, item_name text,
               account_code text, account_name text, quantity numeric, amount numeric, total numeric)
language sql
stable
security invoker
set search_path = ''
as $$
  select d.id, d.document_type, d.number, d.document_date, d.due_date, d.status, c.id, c.display_name, i.id,
         coalesce(i.name, l.description), a.code, a.name,
         (s.sign * l.quantity)::numeric(19, 4), (s.sign * l.net_amount)::numeric(19, 4),
         (s.sign * (l.net_amount + l.tax_amount))::numeric(19, 4)
  from public.document_lines l
  join public.documents d on d.id = l.document_id
  cross join lateral (select case when d.document_type = 'vendor_credit' then -1 else 1 end as sign) s
  left join public.items i on i.id = l.item_id
  left join public.accounts a on a.id = l.account_id
  left join public.contacts c on c.id = d.contact_id
  where d.organization_id = p_organization_id
    and d.document_type in ('bill', 'expense', 'vendor_credit') and not d.is_opening
    and d.current_entry_id is not null and d.status <> 'void'
    and d.document_date between p_from and p_to
  order by coalesce(i.name, l.description), d.document_date, d.number, l.line_no;
$$;

revoke execute on function
  public.sales_lines_report(uuid, date, date),
  public.purchase_lines_report(uuid, date, date)
from public, anon;
grant execute on function
  public.sales_lines_report(uuid, date, date),
  public.purchase_lines_report(uuid, date, date)
to authenticated;

