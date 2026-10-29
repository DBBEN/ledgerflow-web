-- Approvals (Phase 6, Q13): maker-checker for the document types an organization chooses,
-- optionally only from an amount (in the base currency). Posting such a document as a member
-- who can't approve sends it for approval (status pending_approval: no number, no ledger
-- effect); a member with approvals.documents.approve approves it (it posts then, numbered and
-- dated as entered) or rejects it with a reason (back to draft). The submitter can withdraw it.
-- Members who can approve post directly. Editing documents already posted is unchanged.

insert into public.permissions (key, module, description) values
  ('approvals.documents.approve', 'approvals', 'Approve or reject documents sent for approval')
on conflict (key) do nothing;
insert into public.system_role_permissions (system_key, permission_key) values
  ('admin', 'approvals.documents.approve'), ('accountant', 'approvals.documents.approve')
on conflict do nothing;
select private.sync_system_role_permissions(id) from public.organizations;

-- {enabled, document_types: [...], min_amount: null | base-currency amount}.
alter table public.organization_settings
  add column approvals jsonb not null default '{"enabled": false, "document_types": [], "min_amount": null}';

create function private.valid_approval_settings(p_settings jsonb)
returns boolean
language sql
immutable
set search_path = ''
as $$
  select jsonb_typeof(p_settings -> 'enabled') = 'boolean'
     and jsonb_typeof(p_settings -> 'document_types') = 'array'
     and not exists (
       select 1 from jsonb_array_elements_text(p_settings -> 'document_types') t
       where t not in ('invoice', 'sales_receipt', 'credit_note', 'bill', 'expense', 'vendor_credit')
     )
     and (p_settings -> 'min_amount' is null or jsonb_typeof(p_settings -> 'min_amount') = 'null'
          or (jsonb_typeof(p_settings -> 'min_amount') = 'number' and (p_settings ->> 'min_amount')::numeric >= 0));
$$;

alter table public.organization_settings
  add constraint organization_settings_approvals_chk check (private.valid_approval_settings(approvals));

alter table public.documents
  add column submitted_at timestamptz,
  add column submitted_by uuid,
  add column approved_at timestamptz,
  add column approved_by uuid,
  add column approval_note text,
  drop constraint documents_check,
  add constraint documents_number_chk check (status in ('draft', 'pending_approval') or number is not null);
create index documents_pending_idx on public.documents (organization_id) where status = 'pending_approval';

-- Whether posting this document needs someone else's approval right now.
create function private.needs_approval(p_doc public.documents)
returns boolean
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_settings jsonb;
begin
  if coalesce(current_setting('ledgerflow.approving', true), '') = p_doc.id::text then
    return false;
  end if;
  select approvals into v_settings from public.organization_settings where organization_id = p_doc.organization_id;
  if not coalesce((v_settings ->> 'enabled')::boolean, false)
     or not (v_settings -> 'document_types') ? p_doc.document_type::text
     or p_doc.is_opening then
    return false;
  end if;
  if jsonb_typeof(v_settings -> 'min_amount') = 'number'
     and private.to_base(p_doc.total, p_doc.exchange_rate) < (v_settings ->> 'min_amount')::numeric then
    return false;
  end if;
  return not private.has_permission(p_doc.organization_id, 'approvals.documents.approve');
end;
$$;

-- Sends a calculated draft for approval instead of posting it.
create function private.submit_for_approval(p_document_id uuid)
returns public.documents
language sql
security definer
set search_path = ''
as $$
  update public.documents set status = 'pending_approval', submitted_at = now(), submitted_by = (select auth.uid()),
    approval_note = null
  where id = p_document_id
  returning *;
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
  if private.needs_approval(v_doc) then
    return private.submit_for_approval(p_document_id);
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

create or replace function private.post_purchase_document(p_document_id uuid)
returns public.documents
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_doc public.documents;
  v_entry uuid;
  v_on_payment boolean;
begin
  v_doc := private.calculate_document(p_document_id);
  if not exists (select 1 from public.document_lines where document_id = p_document_id) then
    raise exception 'Add at least one line' using errcode = 'LF005';
  end if;
  if v_doc.total <= 0 then
    raise exception 'The total must be more than zero' using errcode = 'LF005';
  end if;
  if v_doc.withholding_total <> 0 and v_doc.contact_id is null then
    raise exception 'Choose the vendor (payee) the tax is withheld from' using errcode = 'LF005';
  end if;
  if v_doc.document_type = 'expense' then
    perform private.require_paid_through_account(v_doc.organization_id, v_doc.cash_account_id);
  end if;
  if private.needs_approval(v_doc) then
    return private.submit_for_approval(p_document_id);
  end if;
  select ewt_recognition = 'on_payment' into v_on_payment from public.organization_settings where organization_id = v_doc.organization_id;

  update public.documents set
    number = coalesce(number, private.next_document_number(organization_id, document_type)),
    contact_snapshot = case when contact_id is not null then private.contact_snapshot(contact_id) end,
    due_date = case when document_type = 'bill' then coalesce(due_date, private.due_date(payment_terms_id, document_date)) end,
    withholding_on_payment = document_type = 'bill' and not is_opening and coalesce(v_on_payment, false)
  where id = p_document_id
  returning * into v_doc;

  v_entry := private.build_purchase_entry(v_doc);

  update public.documents set
    status = case when document_type = 'expense' then 'posted' else 'open' end::public.document_status,
    current_entry_id = v_entry, posted_at = now(), posted_by = (select auth.uid())
  where id = p_document_id
  returning * into v_doc;
  perform private.refresh_document_balance(p_document_id);
  perform private.record_document_withholding(v_doc);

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
  v_currency text;
  v_rate numeric;
  v_branch uuid;
  r record;
begin
  if p_document_type not in ('quote', 'sales_order', 'invoice', 'sales_receipt', 'credit_note') then
    raise exception 'save_sales_document handles quotes, sales orders, invoices, sales receipts and credit notes' using errcode = 'LF005';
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
  select x.currency_code, x.exchange_rate into v_currency, v_rate
  from private.document_rate(p_organization_id, v_contact, v_date, p_header ->> 'exchange_rate') x;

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
    insert into public.documents (organization_id, document_type, status, document_date, contact_id, branch_id, currency_code, exchange_rate)
    values (p_organization_id, p_document_type, 'draft', v_date, v_contact.id, v_branch, v_currency, v_rate)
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
    if v_doc.status = 'pending_approval' then
      raise exception 'This document is waiting for approval; withdraw it to make changes' using errcode = 'LF004';
    end if;
    if v_doc.status = 'void' or (v_doc.document_type in ('quote', 'sales_order') and v_doc.status in ('closed', 'declined')) then
      raise exception 'A % document cannot be edited', v_doc.status using errcode = 'LF004';
    end if;
    v_was_posted := v_doc.document_type not in ('quote', 'sales_order') and v_doc.status <> 'draft';
    if v_was_posted then
      perform private.require_permission(p_organization_id, private.document_permission(p_document_type, 'post'));
      if v_contact.id is distinct from v_doc.contact_id and exists (
        select 1 from public.allocations where reversed_at is null
          and (source_document_id = v_doc.id or target_document_id = v_doc.id)
      ) then
        raise exception 'Remove the payments and credits applied to this document before changing the customer'
          using errcode = 'LF004';
      end if;
      perform private.guard_rate_change(v_doc, v_currency, v_rate);
    end if;
  end if;

  update public.documents set
    contact_id = v_contact.id,
    document_date = v_date,
    currency_code = v_currency,
    exchange_rate = v_rate,
    due_date = case when p_document_type = 'invoice'
                    then coalesce(nullif(p_header ->> 'due_date', '')::date, private.due_date(v_terms, v_date))
                    when p_document_type = 'sales_order' then nullif(p_header ->> 'due_date', '')::date end,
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
  elsif p_post and p_document_type = 'sales_order' and v_doc.status = 'draft' then
    perform private.require_permission(p_organization_id, private.document_permission(p_document_type, 'post'));
    perform private.confirm_sales_order(v_doc.id);
  elsif p_post and p_document_type not in ('quote', 'sales_order') then
    perform private.require_permission(p_organization_id, private.document_permission(p_document_type, 'post'));
    perform private.post_sales_document(v_doc.id);
  end if;

  select * into v_doc from public.documents where id = v_doc.id;
  return v_doc;
end;
$$;

create or replace function public.save_purchase_document(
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
  v_contact_id uuid := nullif(p_header ->> 'contact_id', '')::uuid;
  v_date date := nullif(p_header ->> 'document_date', '')::date;
  v_opening boolean := coalesce((p_header ->> 'is_opening')::boolean, false) and p_document_type = 'bill';
  v_terms uuid := nullif(p_header ->> 'payment_terms_id', '')::uuid;
  v_cash uuid := nullif(p_header ->> 'cash_account_id', '')::uuid;
  v_credit_for uuid := nullif(p_header ->> 'credit_for_bill_id', '')::uuid;
  v_was_posted boolean := false;
  v_currency text;
  v_rate numeric;
  v_branch uuid;
  r record;
begin
  if p_document_type not in ('purchase_order', 'bill', 'expense', 'vendor_credit') then
    raise exception 'save_purchase_document handles purchase orders, bills, expenses and vendor credits' using errcode = 'LF005';
  end if;
  perform private.require_permission(p_organization_id, private.document_permission(p_document_type, 'create'));
  select * into v_org from public.organizations where id = p_organization_id;
  if p_document_type <> 'expense' or v_contact_id is not null then
    v_contact := private.require_vendor(p_organization_id, v_contact_id);
  end if;

  if v_date is null then
    raise exception 'Choose a date' using errcode = 'LF005';
  end if;
  if not v_opening and v_date < v_org.books_start_date then
    raise exception 'The date must be on or after the books start date (%)', v_org.books_start_date using errcode = 'LF005';
  end if;
  if v_opening and v_date >= v_org.books_start_date then
    raise exception 'Opening bills are dated before the books start date (%)', v_org.books_start_date using errcode = 'LF005';
  end if;
  select x.currency_code, x.exchange_rate into v_currency, v_rate
  from private.document_rate(p_organization_id, v_contact, v_date, p_header ->> 'exchange_rate') x;
  if p_document_type = 'expense' then
    perform private.require_paid_through_account(p_organization_id, v_cash);
  end if;

  if jsonb_typeof(coalesce(p_lines, '[]')) <> 'array' then
    raise exception 'Lines must be an array' using errcode = 'LF005';
  end if;
  for r in
    select e.ord, x.*, a.id as found_account, a.is_active as account_active, a.account_type, a.account_subtype,
           a.system_key, i.id as found_item, i.is_active as item_active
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
        raise exception 'Line %: choose an expense or asset account', r.ord using errcode = 'LF005';
      end if;
      -- Expense and asset accounts, except money, receivables, tax and inventory accounts.
      if not r.account_active or r.account_type not in ('expense', 'asset')
         or r.account_subtype in ('cash', 'bank', 'e_wallet', 'accounts_receivable', 'input_tax', 'withholding_receivable',
                                  'inventory', 'accumulated_depreciation')
         or r.system_key is not distinct from 'undeposited_funds' then
        raise exception 'Line %: the account must be an active expense or asset account', r.ord using errcode = 'LF005';
      end if;
    end if;
  end loop;

  select id into v_branch from public.branches where organization_id = p_organization_id and is_head_office;

  if p_document_id is null then
    insert into public.documents (organization_id, document_type, status, document_date, contact_id, branch_id, currency_code, exchange_rate)
    values (p_organization_id, p_document_type, 'draft', v_date, v_contact.id, v_branch, v_currency, v_rate)
    returning * into v_doc;
    if v_credit_for is not null then
      if p_document_type <> 'vendor_credit' or not exists (
        select 1 from public.documents where id = v_credit_for and organization_id = p_organization_id
          and document_type = 'bill' and contact_id = v_contact.id) then
        raise exception 'The original bill belongs to another vendor' using errcode = 'LF005';
      end if;
      insert into public.document_relations (organization_id, from_document_id, to_document_id, relation)
      values (p_organization_id, v_credit_for, v_doc.id, 'credit_for');
    end if;
  else
    select * into v_doc from public.documents where id = p_document_id for update;
    if not found or v_doc.organization_id <> p_organization_id or v_doc.document_type <> p_document_type then
      raise exception 'Document not found' using errcode = 'LF005';
    end if;
    if v_doc.status = 'pending_approval' then
      raise exception 'This document is waiting for approval; withdraw it to make changes' using errcode = 'LF004';
    end if;
    if v_doc.status = 'void' or (v_doc.document_type = 'purchase_order' and v_doc.status = 'closed') then
      raise exception 'A % document cannot be edited', v_doc.status using errcode = 'LF004';
    end if;
    v_was_posted := v_doc.document_type <> 'purchase_order' and v_doc.status <> 'draft';
    if v_was_posted then
      perform private.require_permission(p_organization_id, private.document_permission(p_document_type, 'post'));
      if v_contact.id is distinct from v_doc.contact_id and exists (
        select 1 from public.allocations where reversed_at is null
          and (source_document_id = v_doc.id or target_document_id = v_doc.id)
      ) then
        raise exception 'Remove the payments and credits applied to this document before changing the vendor'
          using errcode = 'LF004';
      end if;
      perform private.guard_rate_change(v_doc, v_currency, v_rate);
    end if;
  end if;

  update public.documents set
    contact_id = v_contact.id,
    document_date = v_date,
    currency_code = v_currency,
    exchange_rate = v_rate,
    due_date = case when p_document_type = 'bill'
                    then coalesce(nullif(p_header ->> 'due_date', '')::date, private.due_date(v_terms, v_date))
                    when p_document_type = 'purchase_order' then nullif(p_header ->> 'due_date', '')::date end,
    payment_terms_id = case when p_document_type in ('bill', 'purchase_order') then v_terms end,
    cash_account_id = case when p_document_type = 'expense' then v_cash end,
    payment_method = case when p_document_type = 'expense' then nullif(trim(p_header ->> 'payment_method'), '') end,
    reference = nullif(trim(p_header ->> 'reference'), ''),
    notes = nullif(trim(p_header ->> 'notes'), ''),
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
    if v_doc.withholding_total <> 0 and v_doc.contact_id is null then
      raise exception 'Choose the vendor (payee) the tax is withheld from' using errcode = 'LF005';
    end if;
    perform private.reverse_entry(v_doc.current_entry_id);
    update public.documents set
      current_entry_id = private.build_purchase_entry(v_doc),
      contact_snapshot = case when contact_id is not null then private.contact_snapshot(contact_id) end
    where id = v_doc.id
    returning * into v_doc;
    if (p_document_type = 'bill' and private.open_balance(v_doc.id) > 0)
       or (p_document_type = 'vendor_credit' and private.open_balance(v_doc.id) < 0) then
      raise exception 'The new total is less than the amount already paid or applied' using errcode = 'LF004';
    end if;
    perform private.refresh_document_balance(v_doc.id);
    perform private.record_document_withholding(v_doc);
  elsif p_post then
    perform private.require_permission(p_organization_id, private.document_permission(p_document_type, 'post'));
    if p_document_type = 'purchase_order' then
      perform private.issue_purchase_order(v_doc.id);
    else
      perform private.post_purchase_document(v_doc.id);
    end if;
  end if;

  select * into v_doc from public.documents where id = v_doc.id;
  return v_doc;
end;
$$;

-- ---------------------------------------------------------------------------
-- Approve, reject, withdraw
-- ---------------------------------------------------------------------------

create function private.require_pending(p_document_id uuid)
returns public.documents
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_doc public.documents;
begin
  select * into v_doc from public.documents where id = p_document_id for update;
  if not found or not private.is_member(v_doc.organization_id) then
    raise exception 'Document not found' using errcode = 'LF005';
  end if;
  if v_doc.status <> 'pending_approval' then
    raise exception 'This document is not waiting for approval (it is %)', v_doc.status using errcode = 'LF004';
  end if;
  return v_doc;
end;
$$;

-- Posts a document waiting for approval, as the approver (who can't be its submitter).
create function public.approve_document(p_document_id uuid)
returns public.documents
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_doc public.documents := private.require_pending(p_document_id);
begin
  perform private.require_permission(v_doc.organization_id, 'approvals.documents.approve');
  if v_doc.submitted_by = (select auth.uid()) then
    raise exception 'Someone else has to approve what you submitted' using errcode = 'LF004';
  end if;
  update public.documents set status = 'draft' where id = v_doc.id;
  perform set_config('ledgerflow.approving', v_doc.id::text, true);
  if v_doc.document_type in ('invoice', 'sales_receipt', 'credit_note') then
    perform private.post_sales_document(v_doc.id);
  else
    perform private.post_purchase_document(v_doc.id);
  end if;
  perform set_config('ledgerflow.approving', '', true);
  update public.documents set approved_at = now(), approved_by = (select auth.uid()), approval_note = null
  where id = v_doc.id returning * into v_doc;
  return v_doc;
end;
$$;

create function public.reject_document(p_document_id uuid, p_reason text)
returns public.documents
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_doc public.documents := private.require_pending(p_document_id);
begin
  perform private.require_permission(v_doc.organization_id, 'approvals.documents.approve');
  if nullif(trim(p_reason), '') is null then
    raise exception 'Say why it is rejected' using errcode = 'LF005';
  end if;
  update public.documents set status = 'draft', approval_note = trim(p_reason)
  where id = v_doc.id returning * into v_doc;
  return v_doc;
end;
$$;

-- Back to draft by its submitter (or anyone who may edit drafts of its kind), to change it.
create function public.withdraw_approval_request(p_document_id uuid)
returns public.documents
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_doc public.documents := private.require_pending(p_document_id);
begin
  perform private.require_permission(v_doc.organization_id, private.document_permission(v_doc.document_type, 'create'));
  update public.documents set status = 'draft', submitted_at = null, submitted_by = null
  where id = v_doc.id returning * into v_doc;
  return v_doc;
end;
$$;

revoke execute on function
  public.approve_document(uuid),
  public.reject_document(uuid, text),
  public.withdraw_approval_request(uuid)
from public, anon;
grant execute on function
  public.approve_document(uuid),
  public.reject_document(uuid, text),
  public.withdraw_approval_request(uuid)
to authenticated;

-- Recurring schedules that post as a member who can't approve send their documents for
-- approval; only documents actually posted are emailed.
create or replace function private.run_recurring_schedule(p_schedule_id uuid, p_today date)
returns uuid[]
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_schedule public.recurring_schedules;
  v_doc public.documents;
  v_claims text;
  v_ids uuid[] := '{}';
  v_email text;
begin
  select * into v_schedule from public.recurring_schedules where id = p_schedule_id for update;
  v_claims := private.act_as(v_schedule.run_as);
  select email into v_email from public.contacts where id = v_schedule.contact_id;

  while v_schedule.status = 'active' and v_schedule.next_run_date <= p_today and cardinality(v_ids) < 24 loop
    v_doc := private.create_recurring_document(v_schedule, v_schedule.next_run_date, v_schedule.auto_post);
    update public.documents set recurring_schedule_id = v_schedule.id where id = v_doc.id;
    v_ids := v_ids || v_doc.id;

    if v_schedule.auto_send and v_doc.status not in ('draft', 'pending_approval') then
      if nullif(trim(v_email), '') is null then
        insert into public.email_messages (organization_id, document_id, to_addresses, subject, provider, status, error, sent_by)
        values (v_doc.organization_id, v_doc.id, '{}', coalesce(v_doc.number, ''), 'none', 'failed',
                'Not sent automatically: the customer has no email address', v_schedule.run_as);
      else
        insert into public.email_outbox (organization_id, document_id, kind, to_addresses)
        values (v_doc.organization_id, v_doc.id, 'document', array[lower(trim(v_email))]);
      end if;
    end if;

    v_schedule.occurrences := v_schedule.occurrences + 1;
    v_schedule.last_document_date := v_schedule.next_run_date;
    v_schedule.next_index := v_schedule.next_index + 1;
    v_schedule := private.recurring_next(v_schedule);
  end loop;

  update public.recurring_schedules set
    occurrences = v_schedule.occurrences, last_document_date = v_schedule.last_document_date,
    next_index = v_schedule.next_index, next_run_date = v_schedule.next_run_date, status = v_schedule.status,
    last_run_at = now(), last_error = null
  where id = v_schedule.id;
  perform private.restore_claims(v_claims);
  return v_ids;
end;
$$;
