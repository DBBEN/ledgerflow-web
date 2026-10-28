-- Sales posting (ARCHITECTURE.md §8.1). Quotes, invoices, credit notes, customer payments
-- (with creditable withholding), applying credits, refunds. Everything that touches the
-- ledger is one RPC call / one transaction. AR lines carry contact_id and
-- open_item_document_id, so balances due are ledger-derived (ADR-0008).

-- ---------------------------------------------------------------------------
-- Helpers
-- ---------------------------------------------------------------------------

create function private.document_permission(p_document_type public.document_type, p_action text)
returns text
language sql
immutable
set search_path = ''
as $$
  select case
    when p_document_type in ('journal', 'opening_balance') then private.journal_permission(p_document_type, p_action)
    when p_document_type in ('quote', 'sales_order', 'invoice', 'credit_note', 'customer_payment', 'customer_refund')
      then 'sales.documents.' || p_action
    when p_document_type in ('purchase_order', 'bill', 'vendor_credit', 'vendor_payment', 'vendor_refund', 'expense')
      then 'purchases.documents.' || p_action
    else 'accountant.journals.' || p_action
  end;
$$;

create function private.system_account(p_organization_id uuid, p_system_key text)
returns uuid
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_id uuid;
begin
  select id into v_id from public.accounts where organization_id = p_organization_id and system_key = p_system_key;
  if v_id is null then
    raise exception 'The % account is missing from the chart of accounts', p_system_key using errcode = 'LF005';
  end if;
  return v_id;
end;
$$;

-- Open balance of a document on the AR/AP control accounts: debit − credit of the lines
-- tagged with it. Positive for invoices, negative for credits and unapplied payments.
create function private.open_balance(p_document_id uuid)
returns numeric
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce(sum(debit - credit), 0) from public.journal_lines where open_item_document_id = p_document_id;
$$;

-- Updates the cached balance_due and settlement status from the ledger.
create function private.refresh_document_balance(p_document_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_doc public.documents;
  v_balance numeric;
begin
  select * into v_doc from public.documents where id = p_document_id;
  if v_doc.status in ('draft', 'void') then
    return;
  end if;
  v_balance := private.open_balance(p_document_id);
  case v_doc.document_type
    when 'invoice' then
      update public.documents set
        balance_due = v_balance,
        status = case when v_balance = 0 then 'paid'
                      when v_balance < total then 'partially_paid'
                      else 'open' end::public.document_status
      where id = p_document_id;
    when 'credit_note' then
      update public.documents set
        balance_due = -v_balance,
        status = case when v_balance = 0 then 'closed' else 'open' end::public.document_status
      where id = p_document_id;
    when 'customer_payment' then
      update public.documents set balance_due = -v_balance where id = p_document_id and balance_due <> -v_balance;
    else
      null;
  end case;
end;
$$;

create function private.due_date(p_payment_terms_id uuid, p_date date)
returns date
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce((
    select case t.kind
      when 'net_days' then p_date + t.days
      when 'end_of_month' then (date_trunc('month', p_date) + interval '1 month - 1 day')::date + t.days
      else p_date
    end
    from public.payment_terms t where t.id = p_payment_terms_id
  ), p_date);
$$;

-- What the printed document shows about the customer, frozen when it is posted.
create function private.contact_snapshot(p_contact_id uuid)
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select jsonb_build_object(
    'display_name', c.display_name,
    'company_name', c.company_name,
    'entity_type', c.entity_type,
    'tin', c.tin,
    'tin_branch_code', c.tin_branch_code,
    'vat_status', c.vat_status,
    'email', c.email,
    'address', (
      select jsonb_build_object('line1', a.line1, 'city', a.city, 'province', a.province, 'postal_code', a.postal_code)
      from public.contact_addresses a
      where a.contact_id = c.id and a.kind = 'billing'
      order by a.is_default desc limit 1
    )
  )
  from public.contacts c where c.id = p_contact_id;
$$;

create function private.require_customer(p_organization_id uuid, p_contact_id uuid)
returns public.contacts
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_contact public.contacts;
begin
  select * into v_contact from public.contacts where id = p_contact_id and organization_id = p_organization_id;
  if not found or not v_contact.is_customer then
    raise exception 'Choose a customer' using errcode = 'LF005';
  end if;
  if not v_contact.is_active then
    raise exception 'Customer "%" is archived', v_contact.display_name using errcode = 'LF005';
  end if;
  return v_contact;
end;
$$;

create function private.require_cash_account(p_organization_id uuid, p_account_id uuid)
returns void
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if not exists (
    select 1 from public.accounts
    where id = p_account_id and organization_id = p_organization_id and is_active
      and (account_subtype in ('cash', 'bank', 'e_wallet') or system_key = 'undeposited_funds')
  ) then
    raise exception 'Choose a cash, bank or e-wallet account' using errcode = 'LF005';
  end if;
end;
$$;

-- Appends one journal line; skips zero amounts. Positive p_amount = debit, negative = credit.
create function private.add_line(
  p_entry_id uuid, p_organization_id uuid, inout p_line_no integer, p_account_id uuid, p_amount numeric,
  p_description text default null, p_contact_id uuid default null, p_open_item uuid default null,
  p_tax_code_id uuid default null
)
language plpgsql
security definer
set search_path = ''
as $$
begin
  if p_amount = 0 then
    return;
  end if;
  p_line_no := p_line_no + 1;
  insert into public.journal_lines
    (organization_id, journal_entry_id, line_no, account_id, debit, credit, fc_debit, fc_credit, description,
     contact_id, open_item_document_id, tax_code_id)
  values (p_organization_id, p_entry_id, p_line_no, p_account_id,
          greatest(p_amount, 0), greatest(-p_amount, 0), greatest(p_amount, 0), greatest(-p_amount, 0),
          p_description, p_contact_id, p_open_item, p_tax_code_id);
end;
$$;

create function private.new_entry(p_document public.documents, p_kind public.entry_kind, p_date date, p_memo text default null)
returns uuid
language sql
security definer
set search_path = ''
as $$
  insert into public.journal_entries (organization_id, document_id, entry_kind, entry_date, currency_code, exchange_rate, memo)
  values (p_document.organization_id, p_document.id, p_kind, p_date, p_document.currency_code, p_document.exchange_rate,
          coalesce(p_memo, p_document.reference))
  returning id;
$$;

-- ---------------------------------------------------------------------------
-- Invoice / credit note entries
-- ---------------------------------------------------------------------------

-- Invoice: Dr AR total; Cr income (net, per account and tax code); Cr Output VAT (per code);
-- non-VAT percentage tax accrual: Dr Percentage Tax Expense / Cr Percentage Tax Payable.
-- Credit note: the mirror image. Opening invoice: Dr AR / Cr Opening Balance Equity, no tax.
create function private.build_sales_entry(p_document public.documents)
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

  v_n := private.add_line(v_entry, v_org, v_n, private.system_account(v_org, 'accounts_receivable'),
                          v_sign * p_document.total, p_document.number, p_document.contact_id, p_document.id);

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

create function private.post_sales_document(p_document_id uuid)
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
    status = 'open', current_entry_id = v_entry, posted_at = now(), posted_by = (select auth.uid())
  where id = p_document_id;
  perform private.refresh_document_balance(p_document_id);

  select * into v_doc from public.documents where id = p_document_id;
  return v_doc;
end;
$$;

-- ---------------------------------------------------------------------------
-- save_sales_document: quotes, invoices, credit notes.
--   p_header: { contact_id, document_date, due_date, expiry_date, payment_terms_id, reference,
--               notes, terms_text, prices_include_tax, is_opening, credit_for_invoice_id }
--   p_lines:  [{ item_id, description, quantity, unit_price, discount_rate, account_id,
--               tax_code_id, withholding_code_id }]
-- Saving a posted invoice or credit note re-posts it (reversal + new entry); it is refused if
-- the new total would be less than what has already been paid or applied.
-- ---------------------------------------------------------------------------

create function public.save_sales_document(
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
  v_branch uuid;
  r record;
begin
  if p_document_type not in ('quote', 'invoice', 'credit_note') then
    raise exception 'save_sales_document handles quotes, invoices and credit notes' using errcode = 'LF005';
  end if;
  perform private.require_permission(p_organization_id, private.document_permission(p_document_type, 'create'));
  select * into v_org from public.organizations where id = p_organization_id;
  v_contact := private.require_customer(p_organization_id, nullif(p_header ->> 'contact_id', '')::uuid);

  if v_date is null then
    raise exception 'Choose a date' using errcode = 'LF005';
  end if;
  if not v_opening and v_date < v_org.books_start_date then
    raise exception 'The date must be on or after the books start date (%)', v_org.books_start_date using errcode = 'LF005';
  end if;
  if v_opening and v_date >= v_org.books_start_date then
    raise exception 'Opening invoices are dated before the books start date (%)', v_org.books_start_date using errcode = 'LF005';
  end if;
  if v_contact.currency_code <> v_org.base_currency then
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
      if v_contact.id <> v_doc.contact_id and exists (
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
    payment_terms_id = v_terms,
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

-- ---------------------------------------------------------------------------
-- Quotes
-- ---------------------------------------------------------------------------

-- Marks a document as sent: quotes get their number and become open; invoices and credit
-- notes record the send time.
create function public.mark_document_sent(p_document_id uuid)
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
  perform private.require_permission(v_doc.organization_id, private.document_permission(v_doc.document_type, 'post'));
  if v_doc.document_type = 'quote' then
    if v_doc.status not in ('draft', 'open', 'accepted') then
      raise exception 'A % quote cannot be sent', v_doc.status using errcode = 'LF004';
    end if;
    perform private.calculate_document(p_document_id);
    update public.documents set
      number = coalesce(number, private.next_document_number(organization_id, document_type)),
      contact_snapshot = private.contact_snapshot(contact_id),
      status = case when status = 'draft' then 'open' else status end,
      sent_at = now()
    where id = p_document_id returning * into v_doc;
  elsif v_doc.status in ('draft', 'void') then
    raise exception 'Post the document before sending it' using errcode = 'LF004';
  else
    update public.documents set sent_at = now() where id = p_document_id returning * into v_doc;
  end if;
  return v_doc;
end;
$$;

create function public.set_quote_status(p_document_id uuid, p_status public.document_status)
returns public.documents
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_doc public.documents;
begin
  select * into v_doc from public.documents where id = p_document_id for update;
  if not found or not private.is_member(v_doc.organization_id) or v_doc.document_type <> 'quote' then
    raise exception 'Quote not found' using errcode = 'LF005';
  end if;
  perform private.require_permission(v_doc.organization_id, 'sales.documents.post');
  if p_status not in ('accepted', 'declined', 'open') or v_doc.status not in ('open', 'accepted', 'declined') then
    raise exception 'A % quote cannot be marked %', v_doc.status, p_status using errcode = 'LF004';
  end if;
  update public.documents set status = p_status where id = p_document_id returning * into v_doc;
  return v_doc;
end;
$$;

create function public.convert_quote_to_invoice(p_document_id uuid)
returns public.documents
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_quote public.documents;
  v_invoice public.documents;
begin
  select * into v_quote from public.documents where id = p_document_id for update;
  if not found or not private.is_member(v_quote.organization_id) or v_quote.document_type <> 'quote' then
    raise exception 'Quote not found' using errcode = 'LF005';
  end if;
  perform private.require_permission(v_quote.organization_id, 'sales.documents.create');
  if v_quote.status not in ('draft', 'open', 'accepted') then
    raise exception 'A % quote cannot be converted', v_quote.status using errcode = 'LF004';
  end if;

  insert into public.documents
    (organization_id, document_type, status, document_date, contact_id, branch_id, currency_code, exchange_rate,
     payment_terms_id, reference, notes, terms_text, prices_include_tax)
  values (v_quote.organization_id, 'invoice', 'draft', greatest(current_date, v_quote.document_date), v_quote.contact_id,
          v_quote.branch_id, v_quote.currency_code, v_quote.exchange_rate, v_quote.payment_terms_id,
          coalesce(v_quote.reference, v_quote.number), v_quote.notes, v_quote.terms_text, v_quote.prices_include_tax)
  returning * into v_invoice;

  insert into public.document_lines
    (organization_id, document_id, line_no, item_id, description, quantity, unit_price, discount_rate, account_id,
     tax_code_id, withholding_code_id, branch_id)
  select organization_id, v_invoice.id, line_no, item_id, description, quantity, unit_price, discount_rate, account_id,
         tax_code_id, withholding_code_id, branch_id
  from public.document_lines where document_id = v_quote.id;

  insert into public.document_relations (organization_id, from_document_id, to_document_id, relation)
  values (v_quote.organization_id, v_quote.id, v_invoice.id, 'converted_to');

  update public.documents set
    status = 'closed',
    number = coalesce(number, private.next_document_number(organization_id, document_type))
  where id = v_quote.id;

  perform private.calculate_document(v_invoice.id);
  select * into v_invoice from public.documents where id = v_invoice.id;
  return v_invoice;
end;
$$;

-- ---------------------------------------------------------------------------
-- Customer payments
-- ---------------------------------------------------------------------------

-- Expected BIR 2307 for the customer and calendar quarter of the payment.
create function private.record_withholding(p_allocation public.allocations, p_contact_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_from date := date_trunc('quarter', p_allocation.allocation_date)::date;
  v_certificate uuid;
  v_rate numeric;
begin
  if p_allocation.withholding_amount = 0 then
    return;
  end if;
  insert into public.withholding_certificates (organization_id, direction, contact_id, period_from, period_to)
  values (p_allocation.organization_id, 'received', p_contact_id, v_from, (v_from + interval '3 months - 1 day')::date)
  on conflict (organization_id, direction, contact_id, period_from) do nothing;
  select id into v_certificate from public.withholding_certificates
  where organization_id = p_allocation.organization_id and direction = 'received'
    and contact_id = p_contact_id and period_from = v_from;
  select rate into v_rate from public.tax_codes where id = p_allocation.withholding_code_id;

  insert into public.withholding_certificate_lines
    (organization_id, certificate_id, allocation_id, tax_code_id, income_payment, tax_withheld)
  values (p_allocation.organization_id, v_certificate, p_allocation.id, p_allocation.withholding_code_id,
          case when coalesce(v_rate, 0) > 0 then round(p_allocation.withholding_amount / v_rate, 2) else 0 end,
          p_allocation.withholding_amount);
end;
$$;

-- Marks allocations posted by an entry as reversed and drops their 2307 lines.
create function private.reverse_allocations(p_journal_entry_id uuid)
returns setof uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_targets uuid[];
  v_certificates uuid[];
begin
  with removed as (
    delete from public.withholding_certificate_lines
    where allocation_id in (select id from public.allocations where journal_entry_id = p_journal_entry_id and reversed_at is null)
    returning certificate_id
  )
  select array_agg(distinct certificate_id) into v_certificates from removed;
  -- Expected certificates left without lines are dropped; received ones are kept for the record.
  delete from public.withholding_certificates c
  where c.id = any (coalesce(v_certificates, '{}')) and c.status = 'expected'
    and not exists (select 1 from public.withholding_certificate_lines l where l.certificate_id = c.id);
  with updated as (
    update public.allocations set reversed_at = now()
    where journal_entry_id = p_journal_entry_id and reversed_at is null
    returning source_document_id, target_document_id
  )
  select array_agg(distinct d) into v_targets
  from updated, lateral (values (source_document_id), (target_document_id)) as t (d);
  return query select unnest(coalesce(v_targets, '{}'));
end;
$$;

-- p_header: { contact_id, document_date, cash_account_id, amount, reference, payment_method, notes }
-- p_allocations: [{ target_document_id, amount, withholding_amount, withholding_code_id }]
--   amount = how much of the invoice this settles, including the tax the customer withheld.
-- Entry: Dr cash (amount received); Dr CWT receivable (withheld); Cr AR per invoice;
--        Cr AR on the payment itself for any unapplied amount (a credit for the customer).
-- Saving an existing payment reverses its entry and allocations and posts the new version.
create function public.save_customer_payment(
  p_organization_id uuid,
  p_document_id uuid,
  p_header jsonb,
  p_allocations jsonb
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
  v_amount numeric := coalesce(nullif(p_header ->> 'amount', '')::numeric, 0);
  v_cash_account uuid := nullif(p_header ->> 'cash_account_id', '')::uuid;
  v_ar uuid;
  v_entry uuid;
  v_n integer := 0;
  v_applied_cash numeric := 0;
  v_withheld numeric := 0;
  v_affected uuid[] := '{}';
  v_alloc public.allocations;
  r record;
begin
  perform private.require_permission(p_organization_id, 'sales.documents.post');
  select * into v_org from public.organizations where id = p_organization_id;
  v_contact := private.require_customer(p_organization_id, nullif(p_header ->> 'contact_id', '')::uuid);
  perform private.require_cash_account(p_organization_id, v_cash_account);
  v_ar := private.system_account(p_organization_id, 'accounts_receivable');

  if v_date is null or v_date < v_org.books_start_date then
    raise exception 'The date must be on or after the books start date (%)', v_org.books_start_date using errcode = 'LF005';
  end if;
  if v_amount < 0 or v_amount <> round(v_amount, 2) then
    raise exception 'Enter the amount received, with at most 2 decimal places' using errcode = 'LF005';
  end if;

  if p_document_id is null then
    insert into public.documents (organization_id, document_type, status, document_date, contact_id, currency_code, cash_account_id)
    values (p_organization_id, 'customer_payment', 'draft', v_date, v_contact.id, v_org.base_currency, v_cash_account)
    returning * into v_doc;
  else
    select * into v_doc from public.documents where id = p_document_id for update;
    if not found or v_doc.organization_id <> p_organization_id or v_doc.document_type <> 'customer_payment' then
      raise exception 'Payment not found' using errcode = 'LF005';
    end if;
    if v_doc.status <> 'posted' then
      raise exception 'A % payment cannot be edited', v_doc.status using errcode = 'LF004';
    end if;
    if exists (select 1 from public.allocations where source_document_id = v_doc.id and reversed_at is null
               and journal_entry_id <> v_doc.current_entry_id) then
      raise exception 'Remove the credits applied from this payment before editing it' using errcode = 'LF004';
    end if;
    select array_agg(x) into v_affected from private.reverse_allocations(v_doc.current_entry_id) x;
    v_affected := coalesce(v_affected, '{}');
    perform private.reverse_entry(v_doc.current_entry_id);
  end if;

  update public.documents set
    contact_id = v_contact.id, document_date = v_date, cash_account_id = v_cash_account,
    reference = nullif(trim(p_header ->> 'reference'), ''),
    payment_method = nullif(trim(p_header ->> 'payment_method'), ''),
    notes = nullif(trim(p_header ->> 'notes'), ''),
    number = coalesce(number, private.next_document_number(organization_id, document_type))
  where id = v_doc.id
  returning * into v_doc;

  v_entry := private.new_entry(v_doc, 'original', v_date, coalesce(v_doc.reference, v_doc.number));

  for r in
    select e.ord, x.target_document_id, coalesce(x.amount, 0) as amount, coalesce(x.withholding_amount, 0) as withheld,
           x.withholding_code_id, d.document_type, d.status, d.contact_id, d.document_date, d.number,
           t.kind as wht_kind, t.sales_account_id as wht_account
    from jsonb_array_elements(coalesce(p_allocations, '[]')) with ordinality as e (value, ord)
    cross join lateral jsonb_to_record(e.value) as x (target_document_id uuid, amount numeric, withholding_amount numeric, withholding_code_id uuid)
    left join public.documents d on d.id = x.target_document_id and d.organization_id = p_organization_id
    left join public.tax_codes t on t.id = x.withholding_code_id and t.organization_id = p_organization_id
    where coalesce(x.amount, 0) <> 0
  loop
    if r.document_type is distinct from 'invoice' or r.contact_id <> v_contact.id or r.status not in ('open', 'partially_paid', 'paid') then
      raise exception 'Allocation %: choose an open invoice of this customer', r.ord using errcode = 'LF005';
    end if;
    if r.amount < 0 or r.withheld < 0 or r.withheld > r.amount or r.amount <> round(r.amount, 2) or r.withheld <> round(r.withheld, 2) then
      raise exception 'Invoice %: amounts must be positive, with withholding no more than the amount applied', r.number
        using errcode = 'LF005';
    end if;
    if r.withheld > 0 and (r.wht_kind is distinct from 'withholding' or r.wht_account is null) then
      raise exception 'Invoice %: choose the withholding tax code (ATC)', r.number using errcode = 'LF005';
    end if;
    if r.document_date > v_date then
      raise exception 'Invoice % is dated after this payment', r.number using errcode = 'LF005';
    end if;
    if r.amount > private.open_balance(r.target_document_id) then
      raise exception 'Invoice %: % is more than the balance due', r.number, r.amount using errcode = 'LF005';
    end if;

    v_n := private.add_line(v_entry, p_organization_id, v_n, v_ar, -r.amount, r.number, v_contact.id, r.target_document_id);
    if r.withheld > 0 then
      v_n := private.add_line(v_entry, p_organization_id, v_n, r.wht_account, r.withheld,
                              'Withholding on ' || r.number, v_contact.id, null, r.withholding_code_id);
    end if;
    insert into public.allocations
      (organization_id, source_document_id, target_document_id, allocation_date, amount, withholding_amount,
       withholding_code_id, journal_entry_id)
    values (p_organization_id, v_doc.id, r.target_document_id, v_date, r.amount, r.withheld,
            case when r.withheld > 0 then r.withholding_code_id end, v_entry)
    returning * into v_alloc;
    perform private.record_withholding(v_alloc, v_contact.id);

    v_applied_cash := v_applied_cash + r.amount - r.withheld;
    v_withheld := v_withheld + r.withheld;
    v_affected := v_affected || r.target_document_id;
  end loop;

  if v_applied_cash > v_amount then
    raise exception 'The amounts applied (%) are more than the amount received (%)', v_applied_cash, v_amount
      using errcode = 'LF005';
  end if;
  if v_amount + v_withheld = 0 then
    raise exception 'Enter the amount received' using errcode = 'LF005';
  end if;

  v_n := private.add_line(v_entry, p_organization_id, v_n, v_cash_account, v_amount, null, v_contact.id);
  v_n := private.add_line(v_entry, p_organization_id, v_n, v_ar, -(v_amount - v_applied_cash), 'Unapplied payment',
                          v_contact.id, v_doc.id);

  update public.documents set
    status = 'posted', total = v_amount, withholding_total = v_withheld, current_entry_id = v_entry,
    posted_at = coalesce(posted_at, now()), posted_by = coalesce(posted_by, (select auth.uid()))
  where id = v_doc.id;

  perform private.refresh_document_balance(v_doc.id);
  perform private.refresh_document_balance(x) from unnest(v_affected) x;

  select * into v_doc from public.documents where id = v_doc.id;
  return v_doc;
end;
$$;

-- ---------------------------------------------------------------------------
-- Applying credits (credit notes, unapplied payments) and refunds
-- ---------------------------------------------------------------------------

create function private.require_credit_source(p_document_id uuid)
returns public.documents
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_doc public.documents;
begin
  select * into v_doc from public.documents where id = p_document_id for update;
  if not found or not private.is_member(v_doc.organization_id)
     or v_doc.document_type not in ('credit_note', 'customer_payment') or v_doc.status not in ('open', 'posted') then
    raise exception 'Choose a posted credit note or payment with credit remaining' using errcode = 'LF005';
  end if;
  perform private.require_permission(v_doc.organization_id, 'sales.documents.post');
  return v_doc;
end;
$$;

-- p_allocations: [{ target_document_id, amount }]. One application entry per invoice:
-- Dr AR (open item = credit) / Cr AR (open item = invoice).
create function public.apply_credit(p_source_document_id uuid, p_allocations jsonb, p_date date default null)
returns public.documents
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_source public.documents;
  v_date date := coalesce(p_date, current_date);
  v_ar uuid;
  v_entry uuid;
  v_n integer;
  r record;
begin
  v_source := private.require_credit_source(p_source_document_id);
  v_ar := private.system_account(v_source.organization_id, 'accounts_receivable');
  if v_date < v_source.document_date then
    raise exception 'Credits can''t be applied before the credit''s own date (%)', v_source.document_date using errcode = 'LF005';
  end if;

  for r in
    select x.target_document_id, x.amount, d.document_type, d.status, d.contact_id, d.number, d.document_date
    from jsonb_to_recordset(coalesce(p_allocations, '[]')) as x (target_document_id uuid, amount numeric)
    left join public.documents d on d.id = x.target_document_id and d.organization_id = v_source.organization_id
    where coalesce(x.amount, 0) <> 0
  loop
    if r.document_type is distinct from 'invoice' or r.contact_id <> v_source.contact_id
       or r.status not in ('open', 'partially_paid') then
      raise exception 'Choose open invoices of the same customer' using errcode = 'LF005';
    end if;
    if r.amount < 0 or r.amount <> round(r.amount, 2) or r.amount > private.open_balance(r.target_document_id) then
      raise exception 'Invoice %: the amount must be positive and no more than the balance due', r.number using errcode = 'LF005';
    end if;
    if r.amount > -private.open_balance(v_source.id) then
      raise exception 'The amounts are more than the credit remaining' using errcode = 'LF005';
    end if;
    if v_date < r.document_date then
      raise exception 'Invoice % is dated after %', r.number, v_date using errcode = 'LF005';
    end if;

    v_entry := private.new_entry(v_source, 'application', v_date, 'Applied to ' || r.number);
    v_n := 0;
    v_n := private.add_line(v_entry, v_source.organization_id, v_n, v_ar, r.amount, v_source.number, v_source.contact_id, v_source.id);
    v_n := private.add_line(v_entry, v_source.organization_id, v_n, v_ar, -r.amount, r.number, v_source.contact_id, r.target_document_id);
    insert into public.allocations (organization_id, source_document_id, target_document_id, allocation_date, amount, journal_entry_id)
    values (v_source.organization_id, v_source.id, r.target_document_id, v_date, r.amount, v_entry);
    perform private.refresh_document_balance(r.target_document_id);
  end loop;

  perform private.refresh_document_balance(v_source.id);
  select * into v_source from public.documents where id = v_source.id;
  return v_source;
end;
$$;

-- Undoes one applied credit (reverses its application entry). Payment allocations are
-- changed by editing the payment; refunds by voiding the refund.
create function public.remove_allocation(p_allocation_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_alloc public.allocations;
  v_kind public.entry_kind;
begin
  select * into v_alloc from public.allocations where id = p_allocation_id for update;
  if not found or not private.is_member(v_alloc.organization_id) then
    raise exception 'Allocation not found' using errcode = 'LF005';
  end if;
  perform private.require_permission(v_alloc.organization_id, 'sales.documents.post');
  select entry_kind into v_kind from public.journal_entries where id = v_alloc.journal_entry_id;
  if v_alloc.reversed_at is not null or v_kind <> 'application' then
    raise exception 'Only applied credits can be removed here; edit the payment or void the refund instead' using errcode = 'LF004';
  end if;
  perform private.reverse_entry(v_alloc.journal_entry_id);
  update public.allocations set reversed_at = now() where id = v_alloc.id;
  perform private.refresh_document_balance(v_alloc.source_document_id);
  perform private.refresh_document_balance(v_alloc.target_document_id);
end;
$$;

-- p_header: { document_date, cash_account_id, amount, reference, payment_method }
-- Entry: Dr AR (open item = credit) / Cr cash.
create function public.refund_credit(p_source_document_id uuid, p_header jsonb)
returns public.documents
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_source public.documents;
  v_refund public.documents;
  v_date date := coalesce(nullif(p_header ->> 'document_date', '')::date, current_date);
  v_amount numeric := coalesce(nullif(p_header ->> 'amount', '')::numeric, 0);
  v_cash uuid := nullif(p_header ->> 'cash_account_id', '')::uuid;
  v_entry uuid;
  v_n integer := 0;
begin
  v_source := private.require_credit_source(p_source_document_id);
  perform private.require_cash_account(v_source.organization_id, v_cash);
  if v_amount <= 0 or v_amount <> round(v_amount, 2) or v_amount > -private.open_balance(v_source.id) then
    raise exception 'The refund must be more than zero and no more than the credit remaining' using errcode = 'LF005';
  end if;
  if v_date < v_source.document_date then
    raise exception 'The refund can''t be dated before the credit (%)', v_source.document_date using errcode = 'LF005';
  end if;

  insert into public.documents
    (organization_id, document_type, status, document_date, contact_id, currency_code, cash_account_id, reference,
     payment_method, total)
  values (v_source.organization_id, 'customer_refund', 'draft', v_date, v_source.contact_id, v_source.currency_code, v_cash,
          nullif(trim(p_header ->> 'reference'), ''), nullif(trim(p_header ->> 'payment_method'), ''), v_amount)
  returning * into v_refund;
  update public.documents set number = private.next_document_number(organization_id, document_type)
  where id = v_refund.id returning * into v_refund;

  v_entry := private.new_entry(v_refund, 'original', v_date, 'Refund of ' || v_source.number);
  v_n := private.add_line(v_entry, v_refund.organization_id, v_n, private.system_account(v_refund.organization_id, 'accounts_receivable'),
                          v_amount, v_source.number, v_refund.contact_id, v_source.id);
  v_n := private.add_line(v_entry, v_refund.organization_id, v_n, v_cash, -v_amount, null, v_refund.contact_id);
  insert into public.allocations (organization_id, source_document_id, target_document_id, allocation_date, amount, journal_entry_id)
  values (v_refund.organization_id, v_source.id, v_refund.id, v_date, v_amount, v_entry);

  update public.documents set status = 'posted', current_entry_id = v_entry, posted_at = now(), posted_by = (select auth.uid())
  where id = v_refund.id returning * into v_refund;
  perform private.refresh_document_balance(v_source.id);
  return v_refund;
end;
$$;

-- ---------------------------------------------------------------------------
-- post_document / void_document / delete_draft_document: dispatch by document type
-- ---------------------------------------------------------------------------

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
  elsif v_doc.document_type in ('invoice', 'credit_note') then
    return private.post_sales_document(v_doc.id);
  else
    raise exception 'Posting % documents this way is not supported', v_doc.document_type using errcode = 'LF005';
  end if;
end;
$$;

create or replace function public.void_document(p_document_id uuid, p_reason text default null)
returns public.documents
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_doc public.documents;
  v_affected uuid[];
begin
  select * into v_doc from public.documents where id = p_document_id for update;
  if not found or not private.is_member(v_doc.organization_id) then
    raise exception 'Document not found' using errcode = 'LF005';
  end if;
  perform private.require_permission(v_doc.organization_id, private.document_permission(v_doc.document_type, 'void'));
  if v_doc.status in ('draft', 'void') or v_doc.current_entry_id is null then
    raise exception 'Only posted documents can be voided (this document is %)', v_doc.status using errcode = 'LF004';
  end if;

  case
    when v_doc.document_type in ('invoice', 'credit_note') then
      if exists (select 1 from public.allocations where reversed_at is null
                 and (source_document_id = v_doc.id or target_document_id = v_doc.id)) then
        raise exception 'Remove the payments and credits applied to this document first' using errcode = 'LF004';
      end if;
    when v_doc.document_type = 'customer_payment' then
      if exists (select 1 from public.allocations where source_document_id = v_doc.id and reversed_at is null
                 and journal_entry_id <> v_doc.current_entry_id) then
        raise exception 'Remove the credits applied or refunded from this payment first' using errcode = 'LF004';
      end if;
    else
      null;
  end case;

  select array_agg(x) into v_affected from private.reverse_allocations(v_doc.current_entry_id) x;
  perform private.reverse_entry(v_doc.current_entry_id);

  update public.documents
  set status = 'void', balance_due = 0, voided_at = now(), voided_by = (select auth.uid()),
      void_reason = nullif(trim(p_reason), '')
  where id = v_doc.id
  returning * into v_doc;

  perform private.refresh_document_balance(x) from unnest(coalesce(v_affected, '{}')) x where x <> v_doc.id;
  return v_doc;
end;
$$;

create or replace function public.delete_draft_document(p_document_id uuid)
returns void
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
  perform private.require_permission(v_doc.organization_id, private.document_permission(v_doc.document_type, 'create'));
  if v_doc.status <> 'draft' then
    raise exception 'Only drafts can be deleted; void the document instead' using errcode = 'LF004';
  end if;
  delete from public.documents where id = v_doc.id;
end;
$$;

revoke execute on function
  public.save_sales_document(uuid, uuid, public.document_type, jsonb, jsonb, boolean),
  public.mark_document_sent(uuid),
  public.set_quote_status(uuid, public.document_status),
  public.convert_quote_to_invoice(uuid),
  public.save_customer_payment(uuid, uuid, jsonb, jsonb),
  public.apply_credit(uuid, jsonb, date),
  public.remove_allocation(uuid),
  public.refund_credit(uuid, jsonb)
from public, anon;

grant execute on function
  public.save_sales_document(uuid, uuid, public.document_type, jsonb, jsonb, boolean),
  public.mark_document_sent(uuid),
  public.set_quote_status(uuid, public.document_status),
  public.convert_quote_to_invoice(uuid),
  public.save_customer_payment(uuid, uuid, jsonb, jsonb),
  public.apply_credit(uuid, jsonb, date),
  public.remove_allocation(uuid),
  public.refund_credit(uuid, jsonb)
to authenticated;
