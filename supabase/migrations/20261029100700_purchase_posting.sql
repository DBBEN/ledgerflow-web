-- Purchase posting (ARCHITECTURE.md §8.2). Purchase orders, bills, expenses, vendor credits,
-- vendor payments (EWT on payment), applying vendor credits and prepayments, vendor refunds,
-- and BIR 2307 certificate lines for the EWT we withhold. AP lines carry contact_id and
-- open_item_document_id like AR (ADR-0008); a bill's open balance is a credit on AP.
-- apply_credit, remove_allocation and refund_credit now serve both sides.

-- ---------------------------------------------------------------------------
-- Helpers
-- ---------------------------------------------------------------------------

create or replace function private.refresh_document_balance(p_document_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_doc public.documents;
  v_balance numeric;
  v_payable numeric;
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
    when 'bill' then
      -- What the vendor is owed after EWT posted on the bill.
      v_payable := v_doc.total - case when v_doc.withholding_on_payment then 0 else v_doc.withholding_total end;
      update public.documents set
        balance_due = -v_balance,
        status = case when v_balance = 0 then 'paid'
                      when -v_balance < v_payable then 'partially_paid'
                      else 'open' end::public.document_status
      where id = p_document_id;
    when 'vendor_credit' then
      update public.documents set
        balance_due = v_balance,
        status = case when v_balance = 0 then 'closed' else 'open' end::public.document_status
      where id = p_document_id;
    when 'vendor_payment' then
      update public.documents set balance_due = v_balance where id = p_document_id and balance_due <> v_balance;
    else
      null;
  end case;
end;
$$;

create function private.require_vendor(p_organization_id uuid, p_contact_id uuid)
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
  if not found or not v_contact.is_vendor then
    raise exception 'Choose a vendor' using errcode = 'LF005';
  end if;
  if not v_contact.is_active then
    raise exception 'Vendor "%" is archived', v_contact.display_name using errcode = 'LF005';
  end if;
  return v_contact;
end;
$$;

-- Accounts money is paid from: cash, bank, e-wallet, or a credit card (a liability).
create function private.require_paid_through_account(p_organization_id uuid, p_account_id uuid)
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
      and account_subtype in ('cash', 'bank', 'e_wallet', 'credit_card')
  ) then
    raise exception 'Choose a cash, bank, e-wallet or credit card account' using errcode = 'LF005';
  end if;
end;
$$;

-- The quarterly certificate a withholding line belongs to (created on first use).
create function private.certificate_for(p_organization_id uuid, p_direction text, p_contact_id uuid, p_date date)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_from date := date_trunc('quarter', p_date)::date;
  v_id uuid;
begin
  insert into public.withholding_certificates (organization_id, direction, contact_id, period_from, period_to)
  values (p_organization_id, p_direction, p_contact_id, v_from, (v_from + interval '3 months - 1 day')::date)
  on conflict (organization_id, direction, contact_id, period_from) do nothing;
  select id into v_id from public.withholding_certificates
  where organization_id = p_organization_id and direction = p_direction and contact_id = p_contact_id and period_from = v_from;
  return v_id;
end;
$$;

-- Withholding recorded on a payment allocation: received from customers, issued to vendors.
create or replace function private.record_withholding(p_allocation public.allocations, p_contact_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_direction text;
  v_rate numeric;
begin
  if p_allocation.withholding_amount = 0 then
    return;
  end if;
  select case when document_type = 'vendor_payment' then 'issued' else 'received' end into v_direction
  from public.documents where id = p_allocation.source_document_id;
  select rate into v_rate from public.tax_codes where id = p_allocation.withholding_code_id;

  insert into public.withholding_certificate_lines
    (organization_id, certificate_id, allocation_id, tax_code_id, income_payment, tax_withheld)
  values (p_allocation.organization_id,
          private.certificate_for(p_allocation.organization_id, v_direction, p_contact_id, p_allocation.allocation_date),
          p_allocation.id, p_allocation.withholding_code_id,
          case when coalesce(v_rate, 0) > 0 then round(p_allocation.withholding_amount / v_rate, 2) else 0 end,
          p_allocation.withholding_amount);
end;
$$;

-- Drops a document's own 2307 lines; expected certificates left empty go with them.
create function private.drop_document_withholding(p_document_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_certificates uuid[];
begin
  with removed as (
    delete from public.withholding_certificate_lines where document_id = p_document_id returning certificate_id
  )
  select array_agg(distinct certificate_id) into v_certificates from removed;
  delete from public.withholding_certificates c
  where c.id = any (coalesce(v_certificates, '{}')) and c.status = 'expected'
    and not exists (select 1 from public.withholding_certificate_lines l where l.certificate_id = c.id);
end;
$$;

-- EWT posted with a bill or expense: one 2307 line per ATC, income payment = the VAT-exclusive
-- base the tax was computed on.
create function private.record_document_withholding(p_document public.documents)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_certificate uuid;
begin
  perform private.drop_document_withholding(p_document.id);
  if p_document.withholding_total = 0 or p_document.withholding_on_payment then
    return;
  end if;
  v_certificate := private.certificate_for(p_document.organization_id, 'issued', p_document.contact_id, p_document.document_date);
  insert into public.withholding_certificate_lines
    (organization_id, certificate_id, document_id, tax_code_id, income_payment, tax_withheld)
  select p_document.organization_id, v_certificate, p_document.id, withholding_code_id,
         sum(withholding_base), sum(withholding_amount)
  from public.document_lines
  where document_id = p_document.id and withholding_code_id is not null
  group by withholding_code_id
  having sum(withholding_amount) <> 0;
end;
$$;

-- ---------------------------------------------------------------------------
-- Bill / expense / vendor credit entries
-- ---------------------------------------------------------------------------

-- Bill: Dr expense/asset (net, per account and tax code); Dr Input VAT (per code); Cr AP
-- (total − EWT); Cr EWT Payable (per ATC) unless EWT waits for the payment.
-- Expense: the same with the paid-through account in place of AP; EWT always on the expense.
-- Vendor credit: the mirror of a bill, without withholding. Opening bill: Dr Opening Balance
-- Equity / Cr AP.
create function private.build_purchase_entry(p_document public.documents)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_entry uuid;
  v_n integer := 0;
  v_sign integer := case when p_document.document_type = 'vendor_credit' then -1 else 1 end;
  v_org uuid := p_document.organization_id;
  v_wht_posted boolean := p_document.document_type = 'expense'
                          or (p_document.document_type = 'bill' and not p_document.withholding_on_payment);
  v_wht numeric := case when v_wht_posted then p_document.withholding_total else 0 end;
  r record;
begin
  v_entry := private.new_entry(p_document, 'original', p_document.document_date);

  if p_document.document_type = 'expense' then
    v_n := private.add_line(v_entry, v_org, v_n, p_document.cash_account_id, -(p_document.total - v_wht),
                            p_document.number, p_document.contact_id);
  else
    v_n := private.add_line(v_entry, v_org, v_n, private.system_account(v_org, 'accounts_payable'),
                            -v_sign * (p_document.total - v_wht), p_document.number, p_document.contact_id, p_document.id);
  end if;

  if p_document.is_opening then
    v_n := private.add_line(v_entry, v_org, v_n, private.system_account(v_org, 'opening_balance_equity'),
                            v_sign * p_document.total, 'Opening balance', p_document.contact_id);
    return v_entry;
  end if;

  for r in
    select account_id, tax_code_id, sum(net_amount) as net
    from public.document_lines where document_id = p_document.id
    group by account_id, tax_code_id
    order by min(line_no)
  loop
    v_n := private.add_line(v_entry, v_org, v_n, r.account_id, v_sign * r.net, null, p_document.contact_id, null, r.tax_code_id);
  end loop;

  for r in
    select l.tax_code_id, t.purchase_account_id, sum(l.tax_amount) as tax
    from public.document_lines l join public.tax_codes t on t.id = l.tax_code_id
    where l.document_id = p_document.id
    group by l.tax_code_id, t.purchase_account_id
    having sum(l.tax_amount) <> 0
  loop
    if r.purchase_account_id is null then
      raise exception 'Tax code has no input tax account' using errcode = 'LF005';
    end if;
    v_n := private.add_line(v_entry, v_org, v_n, r.purchase_account_id, v_sign * r.tax, null, p_document.contact_id, null, r.tax_code_id);
  end loop;

  if v_wht <> 0 then
    for r in
      select l.withholding_code_id, t.purchase_account_id, t.code, sum(l.withholding_amount) as wht
      from public.document_lines l join public.tax_codes t on t.id = l.withholding_code_id
      where l.document_id = p_document.id
      group by l.withholding_code_id, t.purchase_account_id, t.code
      having sum(l.withholding_amount) <> 0
    loop
      if r.purchase_account_id is null then
        raise exception 'Withholding code % has no payable account', r.code using errcode = 'LF005';
      end if;
      v_n := private.add_line(v_entry, v_org, v_n, r.purchase_account_id, -r.wht, 'EWT ' || r.code,
                              p_document.contact_id, null, r.withholding_code_id);
    end loop;
  end if;

  return v_entry;
end;
$$;

create function private.post_purchase_document(p_document_id uuid)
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

-- ---------------------------------------------------------------------------
-- save_purchase_document: purchase orders, bills, expenses, vendor credits.
--   p_header: { contact_id, document_date, due_date, payment_terms_id, reference, notes,
--               prices_include_tax, is_opening (bills), cash_account_id, payment_method
--               (expenses), credit_for_bill_id (vendor credits) }
--   p_lines:  [{ item_id, description, quantity, unit_price, discount_rate, account_id,
--               tax_code_id, withholding_code_id }]
-- p_post: posts a bill, expense or vendor credit; issues (numbers) a purchase order. Saving a
-- posted document re-posts it (reversal + new entry), refused below what is already settled.
-- ---------------------------------------------------------------------------

create function public.save_purchase_document(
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
  if v_contact.id is not null and v_contact.currency_code <> v_org.base_currency then
    raise exception 'Foreign-currency vendors are supported from Phase 6' using errcode = 'LF005';
  end if;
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
    insert into public.documents (organization_id, document_type, status, document_date, contact_id, branch_id, currency_code)
    values (p_organization_id, p_document_type, 'draft', v_date, v_contact.id, v_branch, v_org.base_currency)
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
    end if;
  end if;

  update public.documents set
    contact_id = v_contact.id,
    document_date = v_date,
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
-- Purchase orders: draft → open (issued, numbered) → closed (billed or closed by hand).
-- ---------------------------------------------------------------------------

create function private.issue_purchase_order(p_document_id uuid)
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

create function public.set_purchase_order_status(p_document_id uuid, p_status public.document_status)
returns public.documents
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_doc public.documents;
begin
  select * into v_doc from public.documents where id = p_document_id for update;
  if not found or not private.is_member(v_doc.organization_id) or v_doc.document_type <> 'purchase_order' then
    raise exception 'Purchase order not found' using errcode = 'LF005';
  end if;
  perform private.require_permission(v_doc.organization_id, 'purchases.documents.post');
  if not ((p_status = 'closed' and v_doc.status = 'open') or (p_status = 'open' and v_doc.status = 'closed')) then
    raise exception 'A % purchase order cannot be marked %', v_doc.status, p_status using errcode = 'LF004';
  end if;
  update public.documents set status = p_status where id = p_document_id returning * into v_doc;
  return v_doc;
end;
$$;

create function public.convert_purchase_order_to_bill(p_document_id uuid)
returns public.documents
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_po public.documents;
  v_bill public.documents;
begin
  select * into v_po from public.documents where id = p_document_id for update;
  if not found or not private.is_member(v_po.organization_id) or v_po.document_type <> 'purchase_order' then
    raise exception 'Purchase order not found' using errcode = 'LF005';
  end if;
  perform private.require_permission(v_po.organization_id, 'purchases.documents.create');
  if v_po.status not in ('draft', 'open') then
    raise exception 'A % purchase order cannot be converted', v_po.status using errcode = 'LF004';
  end if;

  insert into public.documents
    (organization_id, document_type, status, document_date, contact_id, branch_id, currency_code, exchange_rate,
     payment_terms_id, reference, notes, prices_include_tax)
  values (v_po.organization_id, 'bill', 'draft', greatest(current_date, v_po.document_date), v_po.contact_id,
          v_po.branch_id, v_po.currency_code, v_po.exchange_rate, v_po.payment_terms_id, v_po.reference, v_po.notes,
          v_po.prices_include_tax)
  returning * into v_bill;

  insert into public.document_lines
    (organization_id, document_id, line_no, item_id, description, quantity, unit_price, discount_rate, account_id,
     tax_code_id, withholding_code_id, branch_id)
  select organization_id, v_bill.id, line_no, item_id, description, quantity, unit_price, discount_rate, account_id,
         tax_code_id, withholding_code_id, branch_id
  from public.document_lines where document_id = v_po.id;

  insert into public.document_relations (organization_id, from_document_id, to_document_id, relation)
  values (v_po.organization_id, v_po.id, v_bill.id, 'converted_to');

  update public.documents set
    status = 'closed',
    number = coalesce(number, private.next_document_number(organization_id, document_type))
  where id = v_po.id;

  perform private.calculate_document(v_bill.id);
  select * into v_bill from public.documents where id = v_bill.id;
  return v_bill;
end;
$$;

-- ---------------------------------------------------------------------------
-- Vendor payments
-- p_header: { contact_id, document_date, cash_account_id, amount, reference, payment_method, notes }
-- p_allocations: [{ target_document_id, amount, withholding_amount, withholding_code_id }]
--   amount = how much of the bill this settles, including EWT withheld now (only for bills
--   whose EWT is recognized on payment).
-- Entry: Dr AP per bill; Cr EWT Payable (withheld); Cr paid-through account (amount paid);
--        Dr AP on the payment itself for any unapplied amount (a prepayment to the vendor).
-- ---------------------------------------------------------------------------

create function public.save_vendor_payment(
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
  v_ap uuid;
  v_entry uuid;
  v_n integer := 0;
  v_applied_cash numeric := 0;
  v_withheld numeric := 0;
  v_affected uuid[] := '{}';
  v_alloc public.allocations;
  r record;
begin
  perform private.require_permission(p_organization_id, 'purchases.documents.post');
  select * into v_org from public.organizations where id = p_organization_id;
  v_contact := private.require_vendor(p_organization_id, nullif(p_header ->> 'contact_id', '')::uuid);
  perform private.require_paid_through_account(p_organization_id, v_cash_account);
  v_ap := private.system_account(p_organization_id, 'accounts_payable');

  if v_date is null or v_date < v_org.books_start_date then
    raise exception 'The date must be on or after the books start date (%)', v_org.books_start_date using errcode = 'LF005';
  end if;
  if v_amount < 0 or v_amount <> round(v_amount, 2) then
    raise exception 'Enter the amount paid, with at most 2 decimal places' using errcode = 'LF005';
  end if;

  if p_document_id is null then
    insert into public.documents (organization_id, document_type, status, document_date, contact_id, currency_code, cash_account_id)
    values (p_organization_id, 'vendor_payment', 'draft', v_date, v_contact.id, v_org.base_currency, v_cash_account)
    returning * into v_doc;
  else
    select * into v_doc from public.documents where id = p_document_id for update;
    if not found or v_doc.organization_id <> p_organization_id or v_doc.document_type <> 'vendor_payment' then
      raise exception 'Payment not found' using errcode = 'LF005';
    end if;
    if v_doc.status <> 'posted' then
      raise exception 'A % payment cannot be edited', v_doc.status using errcode = 'LF004';
    end if;
    if exists (select 1 from public.allocations where source_document_id = v_doc.id and reversed_at is null
               and journal_entry_id <> v_doc.current_entry_id) then
      raise exception 'Remove the prepayment applied or refunded from this payment before editing it' using errcode = 'LF004';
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
    number = coalesce(number, private.next_document_number(organization_id, document_type)),
    contact_snapshot = private.contact_snapshot(v_contact.id)
  where id = v_doc.id
  returning * into v_doc;

  v_entry := private.new_entry(v_doc, 'original', v_date, coalesce(v_doc.reference, v_doc.number));

  for r in
    select e.ord, x.target_document_id, coalesce(x.amount, 0) as amount, coalesce(x.withholding_amount, 0) as withheld,
           x.withholding_code_id, d.document_type, d.status, d.contact_id, d.document_date, d.number,
           d.withholding_on_payment, t.kind as wht_kind, t.purchase_account_id as wht_account
    from jsonb_array_elements(coalesce(p_allocations, '[]')) with ordinality as e (value, ord)
    cross join lateral jsonb_to_record(e.value) as x (target_document_id uuid, amount numeric, withholding_amount numeric, withholding_code_id uuid)
    left join public.documents d on d.id = x.target_document_id and d.organization_id = p_organization_id
    left join public.tax_codes t on t.id = x.withholding_code_id and t.organization_id = p_organization_id
    where coalesce(x.amount, 0) <> 0
  loop
    if r.document_type is distinct from 'bill' or r.contact_id <> v_contact.id or r.status not in ('open', 'partially_paid', 'paid') then
      raise exception 'Allocation %: choose an open bill of this vendor', r.ord using errcode = 'LF005';
    end if;
    if r.amount < 0 or r.withheld < 0 or r.withheld > r.amount or r.amount <> round(r.amount, 2) or r.withheld <> round(r.withheld, 2) then
      raise exception 'Bill %: amounts must be positive, with withholding no more than the amount applied', r.number
        using errcode = 'LF005';
    end if;
    if r.withheld > 0 and not r.withholding_on_payment then
      raise exception 'Bill %: the tax was already withheld on the bill', r.number using errcode = 'LF005';
    end if;
    if r.withheld > 0 and (r.wht_kind is distinct from 'withholding' or r.wht_account is null) then
      raise exception 'Bill %: choose the withholding tax code (ATC)', r.number using errcode = 'LF005';
    end if;
    if r.document_date > v_date then
      raise exception 'Bill % is dated after this payment', r.number using errcode = 'LF005';
    end if;
    if r.amount > -private.open_balance(r.target_document_id) then
      raise exception 'Bill %: % is more than the balance due', r.number, r.amount using errcode = 'LF005';
    end if;

    v_n := private.add_line(v_entry, p_organization_id, v_n, v_ap, r.amount, r.number, v_contact.id, r.target_document_id);
    if r.withheld > 0 then
      v_n := private.add_line(v_entry, p_organization_id, v_n, r.wht_account, -r.withheld,
                              'EWT on ' || r.number, v_contact.id, null, r.withholding_code_id);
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
    raise exception 'The amounts applied (%) are more than the amount paid (%)', v_applied_cash, v_amount
      using errcode = 'LF005';
  end if;
  if v_amount + v_withheld = 0 then
    raise exception 'Enter the amount paid' using errcode = 'LF005';
  end if;

  v_n := private.add_line(v_entry, p_organization_id, v_n, v_cash_account, -v_amount, null, v_contact.id);
  v_n := private.add_line(v_entry, p_organization_id, v_n, v_ap, v_amount - v_applied_cash, 'Unapplied payment',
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
-- Applying credits and refunds, both sides. "dir" is +1 for receivables (credits are credit
-- balances on AR) and −1 for payables (credits are debit balances on AP), so
--   outstanding on the target = dir × open balance, credit left on the source = −dir × open balance.
-- ---------------------------------------------------------------------------

create or replace function private.require_credit_source(p_document_id uuid)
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
     or v_doc.document_type not in ('credit_note', 'customer_payment', 'vendor_credit', 'vendor_payment')
     or v_doc.status not in ('open', 'posted') then
    raise exception 'Choose a posted credit or payment with credit remaining' using errcode = 'LF005';
  end if;
  perform private.require_permission(v_doc.organization_id, private.document_permission(v_doc.document_type, 'post'));
  return v_doc;
end;
$$;

create function private.credit_side(p_document_type public.document_type)
returns integer
language sql
immutable
set search_path = ''
as $$
  select case when p_document_type in ('vendor_credit', 'vendor_payment', 'vendor_refund', 'bill') then -1 else 1 end;
$$;

-- p_allocations: [{ target_document_id, amount }]. One application entry per target:
-- the control account moves from the credit's open item to the invoice's or bill's.
create or replace function public.apply_credit(p_source_document_id uuid, p_allocations jsonb, p_date date default null)
returns public.documents
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_source public.documents;
  v_date date := coalesce(p_date, current_date);
  v_dir integer;
  v_target_type public.document_type;
  v_control uuid;
  v_entry uuid;
  v_n integer;
  r record;
begin
  v_source := private.require_credit_source(p_source_document_id);
  v_dir := private.credit_side(v_source.document_type);
  v_target_type := case when v_dir = 1 then 'invoice' else 'bill' end;
  v_control := private.system_account(v_source.organization_id, case when v_dir = 1 then 'accounts_receivable' else 'accounts_payable' end);
  if v_date < v_source.document_date then
    raise exception 'Credits can''t be applied before the credit''s own date (%)', v_source.document_date using errcode = 'LF005';
  end if;

  for r in
    select x.target_document_id, x.amount, d.document_type, d.status, d.contact_id, d.number, d.document_date
    from jsonb_to_recordset(coalesce(p_allocations, '[]')) as x (target_document_id uuid, amount numeric)
    left join public.documents d on d.id = x.target_document_id and d.organization_id = v_source.organization_id
    where coalesce(x.amount, 0) <> 0
  loop
    if r.document_type is distinct from v_target_type or r.contact_id <> v_source.contact_id
       or r.status not in ('open', 'partially_paid') then
      raise exception 'Choose open %s of the same %', v_target_type, case when v_dir = 1 then 'customer' else 'vendor' end
        using errcode = 'LF005';
    end if;
    if r.amount < 0 or r.amount <> round(r.amount, 2) or r.amount > v_dir * private.open_balance(r.target_document_id) then
      raise exception '%: the amount must be positive and no more than the balance due', r.number using errcode = 'LF005';
    end if;
    if r.amount > -v_dir * private.open_balance(v_source.id) then
      raise exception 'The amounts are more than the credit remaining' using errcode = 'LF005';
    end if;
    if v_date < r.document_date then
      raise exception '% is dated after %', r.number, v_date using errcode = 'LF005';
    end if;

    v_entry := private.new_entry(v_source, 'application', v_date, 'Applied to ' || r.number);
    v_n := 0;
    v_n := private.add_line(v_entry, v_source.organization_id, v_n, v_control, v_dir * r.amount, v_source.number, v_source.contact_id, v_source.id);
    v_n := private.add_line(v_entry, v_source.organization_id, v_n, v_control, -v_dir * r.amount, r.number, v_source.contact_id, r.target_document_id);
    insert into public.allocations (organization_id, source_document_id, target_document_id, allocation_date, amount, journal_entry_id)
    values (v_source.organization_id, v_source.id, r.target_document_id, v_date, r.amount, v_entry);
    perform private.refresh_document_balance(r.target_document_id);
  end loop;

  perform private.refresh_document_balance(v_source.id);
  select * into v_source from public.documents where id = v_source.id;
  return v_source;
end;
$$;

create or replace function public.remove_allocation(p_allocation_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_alloc public.allocations;
  v_kind public.entry_kind;
  v_source_type public.document_type;
begin
  select * into v_alloc from public.allocations where id = p_allocation_id for update;
  if not found or not private.is_member(v_alloc.organization_id) then
    raise exception 'Allocation not found' using errcode = 'LF005';
  end if;
  select document_type into v_source_type from public.documents where id = v_alloc.source_document_id;
  perform private.require_permission(v_alloc.organization_id, private.document_permission(v_source_type, 'post'));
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
-- Customer refund: Dr AR (open item = credit) / Cr cash. Vendor refund: Dr cash / Cr AP.
create or replace function public.refund_credit(p_source_document_id uuid, p_header jsonb)
returns public.documents
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_source public.documents;
  v_refund public.documents;
  v_dir integer;
  v_date date := coalesce(nullif(p_header ->> 'document_date', '')::date, current_date);
  v_amount numeric := coalesce(nullif(p_header ->> 'amount', '')::numeric, 0);
  v_cash uuid := nullif(p_header ->> 'cash_account_id', '')::uuid;
  v_entry uuid;
  v_n integer := 0;
begin
  v_source := private.require_credit_source(p_source_document_id);
  v_dir := private.credit_side(v_source.document_type);
  perform private.require_cash_account(v_source.organization_id, v_cash);
  if v_amount <= 0 or v_amount <> round(v_amount, 2) or v_amount > -v_dir * private.open_balance(v_source.id) then
    raise exception 'The refund must be more than zero and no more than the credit remaining' using errcode = 'LF005';
  end if;
  if v_date < v_source.document_date then
    raise exception 'The refund can''t be dated before the credit (%)', v_source.document_date using errcode = 'LF005';
  end if;

  insert into public.documents
    (organization_id, document_type, status, document_date, contact_id, currency_code, cash_account_id, reference,
     payment_method, total)
  values (v_source.organization_id, case when v_dir = 1 then 'customer_refund' else 'vendor_refund' end::public.document_type,
          'draft', v_date, v_source.contact_id, v_source.currency_code, v_cash,
          nullif(trim(p_header ->> 'reference'), ''), nullif(trim(p_header ->> 'payment_method'), ''), v_amount)
  returning * into v_refund;
  update public.documents set number = private.next_document_number(organization_id, document_type)
  where id = v_refund.id returning * into v_refund;

  v_entry := private.new_entry(v_refund, 'original', v_date, 'Refund of ' || v_source.number);
  v_n := private.add_line(v_entry, v_refund.organization_id, v_n,
                          private.system_account(v_refund.organization_id, case when v_dir = 1 then 'accounts_receivable' else 'accounts_payable' end),
                          v_dir * v_amount, v_source.number, v_refund.contact_id, v_source.id);
  v_n := private.add_line(v_entry, v_refund.organization_id, v_n, v_cash, -v_dir * v_amount, null, v_refund.contact_id);
  insert into public.allocations (organization_id, source_document_id, target_document_id, allocation_date, amount, journal_entry_id)
  values (v_refund.organization_id, v_source.id, v_refund.id, v_date, v_amount, v_entry);

  update public.documents set status = 'posted', current_entry_id = v_entry, posted_at = now(), posted_by = (select auth.uid())
  where id = v_refund.id returning * into v_refund;
  perform private.refresh_document_balance(v_source.id);
  return v_refund;
end;
$$;

-- ---------------------------------------------------------------------------
-- post_document / void_document: purchase types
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
  elsif v_doc.document_type in ('bill', 'expense', 'vendor_credit') then
    return private.post_purchase_document(v_doc.id);
  elsif v_doc.document_type = 'purchase_order' then
    return private.issue_purchase_order(v_doc.id);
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
    when v_doc.document_type in ('invoice', 'credit_note', 'bill', 'vendor_credit') then
      if exists (select 1 from public.allocations where reversed_at is null
                 and (source_document_id = v_doc.id or target_document_id = v_doc.id)) then
        raise exception 'Remove the payments and credits applied to this document first' using errcode = 'LF004';
      end if;
    when v_doc.document_type in ('customer_payment', 'vendor_payment') then
      if exists (select 1 from public.allocations where source_document_id = v_doc.id and reversed_at is null
                 and journal_entry_id <> v_doc.current_entry_id) then
        raise exception 'Remove the credits applied or refunded from this payment first' using errcode = 'LF004';
      end if;
    else
      null;
  end case;

  select array_agg(x) into v_affected from private.reverse_allocations(v_doc.current_entry_id) x;
  perform private.reverse_entry(v_doc.current_entry_id);
  perform private.drop_document_withholding(v_doc.id);

  update public.documents
  set status = 'void', balance_due = 0, voided_at = now(), voided_by = (select auth.uid()),
      void_reason = nullif(trim(p_reason), '')
  where id = v_doc.id
  returning * into v_doc;

  perform private.refresh_document_balance(x) from unnest(coalesce(v_affected, '{}')) x where x <> v_doc.id;
  return v_doc;
end;
$$;

revoke execute on function
  public.save_purchase_document(uuid, uuid, public.document_type, jsonb, jsonb, boolean),
  public.set_purchase_order_status(uuid, public.document_status),
  public.convert_purchase_order_to_bill(uuid),
  public.save_vendor_payment(uuid, uuid, jsonb, jsonb)
from public, anon;

grant execute on function
  public.save_purchase_document(uuid, uuid, public.document_type, jsonb, jsonb, boolean),
  public.set_purchase_order_status(uuid, public.document_status),
  public.convert_purchase_order_to_bill(uuid),
  public.save_vendor_payment(uuid, uuid, jsonb, jsonb)
to authenticated;
