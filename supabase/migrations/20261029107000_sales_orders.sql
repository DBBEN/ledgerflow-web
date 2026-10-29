-- Sales orders (Phase 6): a customer's confirmed order, between the quote and the invoice. Like
-- purchase orders they never touch the ledger: draft → open (confirmed, numbered) → closed
-- (invoiced, or closed by hand; can be reopened). A quote converts to a sales order, a sales
-- order to an invoice (all its lines, in its currency and rate).

alter table public.documents
  drop constraint documents_contact_chk,
  add constraint documents_contact_chk check (
    document_type not in ('quote', 'sales_order', 'invoice', 'credit_note', 'customer_payment', 'customer_refund',
                          'purchase_order', 'bill', 'vendor_credit', 'vendor_payment', 'vendor_refund')
    or contact_id is not null
  );

-- Confirms a draft sales order: totals from the tax engine, a number, status open.
create function private.confirm_sales_order(p_document_id uuid)
returns public.documents
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_doc public.documents;
begin
  v_doc := private.calculate_document(p_document_id);
  if not exists (select 1 from public.document_lines where document_id = p_document_id) then
    raise exception 'Add at least one line' using errcode = 'LF005';
  end if;
  update public.documents set
    number = coalesce(number, private.next_document_number(organization_id, document_type)),
    contact_snapshot = private.contact_snapshot(contact_id),
    status = 'open'
  where id = p_document_id
  returning * into v_doc;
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
  elsif v_doc.document_type = 'sales_order' then
    return private.confirm_sales_order(v_doc.id);
  else
    raise exception 'Posting % documents this way is not supported', v_doc.document_type using errcode = 'LF005';
  end if;
end;
$$;

-- Close an open sales order by hand, or reopen a closed one.
create function public.set_sales_order_status(p_document_id uuid, p_status public.document_status)
returns public.documents
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_doc public.documents;
begin
  select * into v_doc from public.documents where id = p_document_id for update;
  if not found or not private.is_member(v_doc.organization_id) or v_doc.document_type <> 'sales_order' then
    raise exception 'Sales order not found' using errcode = 'LF005';
  end if;
  perform private.require_permission(v_doc.organization_id, 'sales.documents.post');
  if not ((p_status = 'closed' and v_doc.status = 'open') or (p_status = 'open' and v_doc.status = 'closed')) then
    raise exception 'A % sales order cannot be marked %', v_doc.status, p_status using errcode = 'LF004';
  end if;
  update public.documents set status = p_status where id = p_document_id returning * into v_doc;
  return v_doc;
end;
$$;

-- Copies a quote or sales order into a new draft document of another sales type, links them
-- (converted_to) and closes the source, numbering it if it was a draft.
create function private.convert_sales_document(p_source public.documents, p_to public.document_type)
returns public.documents
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_new public.documents;
begin
  insert into public.documents
    (organization_id, document_type, status, document_date, contact_id, branch_id, currency_code, exchange_rate,
     payment_terms_id, reference, notes, terms_text, prices_include_tax, due_date)
  values (p_source.organization_id, p_to, 'draft', greatest(current_date, p_source.document_date), p_source.contact_id,
          p_source.branch_id, p_source.currency_code, p_source.exchange_rate, p_source.payment_terms_id,
          coalesce(p_source.reference, p_source.number), p_source.notes, p_source.terms_text, p_source.prices_include_tax,
          case when p_to = 'invoice' then private.due_date(p_source.payment_terms_id, greatest(current_date, p_source.document_date)) end)
  returning * into v_new;

  insert into public.document_lines
    (organization_id, document_id, line_no, item_id, description, quantity, unit_price, discount_rate, account_id,
     tax_code_id, withholding_code_id, branch_id)
  select organization_id, v_new.id, line_no, item_id, description, quantity, unit_price, discount_rate, account_id,
         tax_code_id, withholding_code_id, branch_id
  from public.document_lines where document_id = p_source.id;

  insert into public.document_relations (organization_id, from_document_id, to_document_id, relation)
  values (p_source.organization_id, p_source.id, v_new.id, 'converted_to');

  update public.documents set
    status = 'closed',
    number = coalesce(number, private.next_document_number(organization_id, document_type))
  where id = p_source.id;

  perform private.calculate_document(v_new.id);
  select * into v_new from public.documents where id = v_new.id;
  return v_new;
end;
$$;

create function public.convert_quote_to_sales_order(p_document_id uuid)
returns public.documents
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_quote public.documents;
begin
  select * into v_quote from public.documents where id = p_document_id for update;
  if not found or not private.is_member(v_quote.organization_id) or v_quote.document_type <> 'quote' then
    raise exception 'Quote not found' using errcode = 'LF005';
  end if;
  perform private.require_permission(v_quote.organization_id, 'sales.documents.create');
  if v_quote.status not in ('draft', 'open', 'accepted') then
    raise exception 'A % quote cannot be converted', v_quote.status using errcode = 'LF004';
  end if;
  return private.convert_sales_document(v_quote, 'sales_order');
end;
$$;

create function public.convert_sales_order_to_invoice(p_document_id uuid)
returns public.documents
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_order public.documents;
begin
  select * into v_order from public.documents where id = p_document_id for update;
  if not found or not private.is_member(v_order.organization_id) or v_order.document_type <> 'sales_order' then
    raise exception 'Sales order not found' using errcode = 'LF005';
  end if;
  perform private.require_permission(v_order.organization_id, 'sales.documents.create');
  if v_order.status not in ('draft', 'open') then
    raise exception 'A % sales order cannot be converted', v_order.status using errcode = 'LF004';
  end if;
  return private.convert_sales_document(v_order, 'invoice');
end;
$$;

revoke execute on function
  public.set_sales_order_status(uuid, public.document_status),
  public.convert_quote_to_sales_order(uuid),
  public.convert_sales_order_to_invoice(uuid)
from public, anon;
grant execute on function
  public.set_sales_order_status(uuid, public.document_status),
  public.convert_quote_to_sales_order(uuid),
  public.convert_sales_order_to_invoice(uuid)
to authenticated;
