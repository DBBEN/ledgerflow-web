-- Multi-currency (Phase 6). Customers and vendors may deal in a foreign currency; their
-- quotes, invoices, credit notes, purchase orders, bills, vendor credits, payments and refunds
-- are in that currency at an exchange rate (base currency per 1 unit), taken from the
-- organization's exchange_rates on the document date unless entered on the document.
--
-- Ledger: journal lines keep base amounts in debit/credit and the amount in the entry's own
-- currency in fc_debit/fc_credit (both balance per entry). Each line's base amount is
-- round(fc × rate, 2); the control line (AR, AP, or the money account of a receipt/expense)
-- takes the sum of the others, so entries balance in both. Open items are tracked in the
-- document currency (fc), so a USD invoice is paid in USD. Settling an open item takes its
-- base at its own rate (all of what is left on the last settlement); the difference from the
-- payment's rate is posted to Realized FX Gain or Loss (system account fx_gain_loss) and kept
-- on the allocation. Money accounts stay in the base currency. Unrealized revaluation is not
-- built. BIR certificates (2307) are in the base currency.

-- ---------------------------------------------------------------------------
-- Permission, exchange rates
-- ---------------------------------------------------------------------------

insert into public.permissions (key, module, description) values
  ('settings.currencies.manage', 'settings', 'Record exchange rates')
on conflict (key) do nothing;
insert into public.system_role_permissions (system_key, permission_key) values
  ('admin', 'settings.currencies.manage'), ('accountant', 'settings.currencies.manage')
on conflict do nothing;
select private.sync_system_role_permissions(id) from public.organizations;

create table public.exchange_rates (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations (id) on delete cascade,
  currency_code text not null references public.currencies (code),
  rate_date date not null,
  rate numeric(19, 10) not null check (rate > 0),
  source text check (length(source) <= 120),
  created_at timestamptz not null default now(),
  created_by uuid default auth.uid(),
  updated_at timestamptz not null default now(),
  updated_by uuid,
  unique (id, organization_id),
  unique (organization_id, currency_code, rate_date)
);

create function private.exchange_rates_guard()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.currency_code = (select base_currency from public.organizations where id = new.organization_id) then
    raise exception 'The base currency needs no exchange rate' using errcode = 'LF005';
  end if;
  return new;
end;
$$;

create trigger exchange_rates_guard before insert or update on public.exchange_rates
  for each row execute function private.exchange_rates_guard();
create trigger exchange_rates_set_updated before update on public.exchange_rates
  for each row execute function private.set_updated();

alter table public.exchange_rates enable row level security;
create policy exchange_rates_select on public.exchange_rates for select to authenticated
  using (organization_id in (select private.user_org_ids()));
create policy exchange_rates_insert on public.exchange_rates for insert to authenticated
  with check (organization_id in (select private.user_org_ids_with('settings.currencies.manage')));
create policy exchange_rates_update on public.exchange_rates for update to authenticated
  using (organization_id in (select private.user_org_ids_with('settings.currencies.manage')))
  with check (organization_id in (select private.user_org_ids_with('settings.currencies.manage')));
create policy exchange_rates_delete on public.exchange_rates for delete to authenticated
  using (organization_id in (select private.user_org_ids_with('settings.currencies.manage')));
select private.enable_audit('public.exchange_rates');

-- The rate on a date: 1 for the base currency, else the latest recorded on or before it.
create function public.exchange_rate_on(p_organization_id uuid, p_currency text, p_date date)
returns numeric
language sql
stable
security invoker
set search_path = ''
as $$
  select case
    when p_currency = (select base_currency from public.organizations where id = p_organization_id) then 1::numeric
    else (select rate from public.exchange_rates
          where organization_id = p_organization_id and currency_code = p_currency and rate_date <= p_date
          order by rate_date desc limit 1)
  end;
$$;

alter table public.allocations add column fx_gain_loss numeric(19, 4) not null default 0;

-- ---------------------------------------------------------------------------
-- Helpers
-- ---------------------------------------------------------------------------

create function private.to_base(p_amount numeric, p_rate numeric)
returns numeric
language sql
immutable
set search_path = ''
as $$
  select round(p_amount * p_rate, 2);
$$;

-- Open balance of a document in its own currency (fc): debit − credit of the control-account
-- lines tagged with it. Base-currency documents have fc = base.
create or replace function private.open_balance(p_document_id uuid)
returns numeric
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce(sum(fc_debit - fc_credit), 0) from public.journal_lines where open_item_document_id = p_document_id;
$$;

create function private.open_base_balance(p_document_id uuid)
returns numeric
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce(sum(debit - credit), 0) from public.journal_lines where open_item_document_id = p_document_id;
$$;

-- Base value of settling p_fc (> 0) of an open item: at the item's own rate, or everything left
-- in base when the settlement clears it, so no cents remain on a settled item.
create function private.settle_base(p_document_id uuid, p_fc numeric)
returns numeric
language sql
stable
security definer
set search_path = ''
as $$
  select case
    when p_fc = abs(private.open_balance(p_document_id)) then abs(private.open_base_balance(p_document_id))
    else private.to_base(p_fc, (select exchange_rate from public.documents where id = p_document_id))
  end;
$$;

-- One journal line with its base and entry-currency amounts. Positive = debit.
create function private.add_line_fc(
  p_entry_id uuid, p_organization_id uuid, inout p_line_no integer, p_account_id uuid, p_base numeric, p_fc numeric,
  p_description text default null, p_contact_id uuid default null, p_open_item uuid default null,
  p_tax_code_id uuid default null
)
language plpgsql
security definer
set search_path = ''
as $$
begin
  if p_base = 0 and p_fc = 0 then
    return;
  end if;
  if p_base = 0 or (p_fc <> 0 and sign(p_fc) <> sign(p_base)) then
    raise exception 'Line amounts in % and the base currency disagree (% / %)', 'document currency', p_fc, p_base
      using errcode = 'LF002';
  end if;
  p_line_no := p_line_no + 1;
  insert into public.journal_lines
    (organization_id, journal_entry_id, line_no, account_id, debit, credit, fc_debit, fc_credit, description,
     contact_id, open_item_document_id, tax_code_id)
  values (p_organization_id, p_entry_id, p_line_no, p_account_id,
          greatest(p_base, 0), greatest(-p_base, 0), greatest(p_fc, 0), greatest(-p_fc, 0),
          p_description, p_contact_id, p_open_item, p_tax_code_id);
end;
$$;

-- Whatever the entry is off by in the base currency goes to Realized FX Gain or Loss. Returns
-- the amount posted there as a gain (+) or loss (−).
create function private.post_fx_difference(p_entry_id uuid, p_organization_id uuid, inout p_line_no integer,
  p_contact_id uuid default null, out p_gain numeric)
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_diff numeric;
begin
  select coalesce(sum(debit - credit), 0) into v_diff from public.journal_lines where journal_entry_id = p_entry_id;
  p_gain := v_diff;
  if v_diff = 0 then
    return;
  end if;
  p_line_no := p_line_no + 1;
  insert into public.journal_lines
    (organization_id, journal_entry_id, line_no, account_id, debit, credit, fc_debit, fc_credit, description, contact_id)
  values (p_organization_id, p_entry_id, p_line_no, private.system_account(p_organization_id, 'fx_gain_loss'),
          greatest(-v_diff, 0), greatest(v_diff, 0), 0, 0, 'Exchange difference', p_contact_id);
end;
$$;

-- The document currency and rate for a contact on a date: the contact's currency (base for
-- none), the rate entered or else the recorded rate. Raises when a foreign rate is missing.
create function private.document_rate(p_organization_id uuid, p_contact public.contacts, p_date date, p_entered text)
returns table (currency_code text, exchange_rate numeric)
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_base text := (select base_currency from public.organizations where id = p_organization_id);
  v_currency text := coalesce(p_contact.currency_code, v_base);
  v_rate numeric;
begin
  if v_currency = v_base then
    return query select v_currency, 1::numeric;
    return;
  end if;
  v_rate := coalesce(nullif(trim(p_entered), '')::numeric, public.exchange_rate_on(p_organization_id, v_currency, p_date));
  if v_rate is null or v_rate <= 0 then
    raise exception 'Enter the exchange rate for % on % (or record it under Settings › Currencies)', v_currency, p_date
      using errcode = 'LF005';
  end if;
  return query select v_currency, v_rate;
end;
$$;

-- A posted document's currency or rate can't change once payments or credits settle it: they
-- were valued at the old rate.
create function private.guard_rate_change(p_doc public.documents, p_currency text, p_rate numeric)
returns void
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if p_doc.status <> 'draft' and (p_doc.currency_code <> p_currency or p_doc.exchange_rate <> p_rate) and exists (
    select 1 from public.allocations where reversed_at is null
      and (source_document_id = p_doc.id or target_document_id = p_doc.id)
  ) then
    raise exception 'Remove the payments and credits applied to this document before changing its currency or exchange rate'
      using errcode = 'LF004';
  end if;
end;
$$;

-- ---------------------------------------------------------------------------
-- Contacts: a currency, fixed once documents exist
-- ---------------------------------------------------------------------------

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
  v_currency text;
begin
  perform private.require_permission(p_organization_id, 'contacts.records.manage');
  select base_currency into v_base from public.organizations where id = p_organization_id;
  v_currency := coalesce(nullif(trim(p_contact ->> 'currency_code'), ''), v_base);
  if not exists (select 1 from public.currencies where code = v_currency) then
    raise exception 'Unknown currency %', v_currency using errcode = 'LF005';
  end if;

  if p_contact_id is null then
    insert into public.contacts (organization_id, display_name, currency_code)
    values (p_organization_id, coalesce(nullif(trim(p_contact ->> 'display_name'), ''), '?'), v_currency)
    returning * into v_contact;
  else
    select * into v_contact from public.contacts where id = p_contact_id and organization_id = p_organization_id for update;
    if not found then
      raise exception 'Contact not found' using errcode = 'LF005';
    end if;
    if v_contact.currency_code <> v_currency and exists (
      select 1 from public.documents where contact_id = v_contact.id and status <> 'draft'
    ) then
      raise exception 'The currency can''t change once the contact has documents' using errcode = 'LF004';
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
    currency_code = v_currency,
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
-- Sales and purchase entries in the document currency
-- ---------------------------------------------------------------------------

-- Invoice: Dr AR; Cr income (net, per account and tax code); Cr Output VAT (per code);
-- non-VAT percentage tax: Dr expense / Cr payable. Sales receipt: the money account instead of
-- AR. Credit note: the mirror image. Opening invoice: Dr AR / Cr Opening Balance Equity.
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
  v_rate numeric := p_document.exchange_rate;
  v_base numeric;
  v_pt numeric;
  r record;
begin
  v_entry := private.new_entry(p_document, 'original', p_document.document_date);

  if p_document.is_opening then
    v_base := private.to_base(p_document.total, v_rate);
    v_n := private.add_line_fc(v_entry, v_org, v_n, private.system_account(v_org, 'accounts_receivable'),
                               v_sign * v_base, v_sign * p_document.total, p_document.number, p_document.contact_id, p_document.id);
    v_n := private.add_line_fc(v_entry, v_org, v_n, private.system_account(v_org, 'opening_balance_equity'),
                               -v_sign * v_base, -v_sign * p_document.total, 'Opening balance', p_document.contact_id);
    return v_entry;
  end if;

  -- The receivable is the sum of the converted lines, so the entry balances in both currencies.
  select coalesce(sum(b), 0) into v_base from (
    select private.to_base(sum(net_amount), v_rate) as b
    from public.document_lines where document_id = p_document.id group by account_id, tax_code_id
    union all
    select private.to_base(sum(l.tax_amount), v_rate)
    from public.document_lines l join public.tax_codes t on t.id = l.tax_code_id
    where l.document_id = p_document.id group by l.tax_code_id, t.sales_account_id
  ) s;

  if p_document.document_type = 'sales_receipt' then
    v_n := private.add_line_fc(v_entry, v_org, v_n, p_document.cash_account_id, v_base, p_document.total,
                               p_document.number, p_document.contact_id);
  else
    v_n := private.add_line_fc(v_entry, v_org, v_n, private.system_account(v_org, 'accounts_receivable'),
                               v_sign * v_base, v_sign * p_document.total, p_document.number, p_document.contact_id, p_document.id);
  end if;

  for r in
    select account_id, tax_code_id, sum(net_amount) as net
    from public.document_lines where document_id = p_document.id
    group by account_id, tax_code_id
    order by min(line_no)
  loop
    v_n := private.add_line_fc(v_entry, v_org, v_n, r.account_id, -v_sign * private.to_base(r.net, v_rate), -v_sign * r.net,
                               null, p_document.contact_id, null, r.tax_code_id);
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
    v_n := private.add_line_fc(v_entry, v_org, v_n, r.sales_account_id, -v_sign * private.to_base(r.tax, v_rate), -v_sign * r.tax,
                               null, p_document.contact_id, null, r.tax_code_id);
  end loop;

  if p_document.percentage_tax_total <> 0 then
    v_pt := private.to_base(p_document.percentage_tax_total, v_rate);
    v_n := private.add_line_fc(v_entry, v_org, v_n, private.system_account(v_org, 'percentage_tax_expense'),
                               v_sign * v_pt, v_sign * p_document.percentage_tax_total, 'Percentage tax');
    v_n := private.add_line_fc(v_entry, v_org, v_n, private.system_account(v_org, 'percentage_tax_payable'),
                               -v_sign * v_pt, -v_sign * p_document.percentage_tax_total, 'Percentage tax');
  end if;

  return v_entry;
end;
$$;

-- Bill: Dr expense/asset (net, per account and tax code); Dr Input VAT (per code); Cr AP
-- (total − EWT); Cr EWT Payable (per ATC) unless EWT waits for the payment. Expense: the
-- paid-through account in place of AP. Vendor credit: the mirror of a bill, without
-- withholding. Opening bill: Dr Opening Balance Equity / Cr AP.
create or replace function private.build_purchase_entry(p_document public.documents)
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
  v_rate numeric := p_document.exchange_rate;
  v_wht_posted boolean := p_document.document_type = 'expense'
                          or (p_document.document_type = 'bill' and not p_document.withholding_on_payment);
  v_wht numeric := case when v_wht_posted then p_document.withholding_total else 0 end;
  v_cost_base numeric;
  v_wht_base numeric := 0;
  v_base numeric;
  r record;
begin
  v_entry := private.new_entry(p_document, 'original', p_document.document_date);

  if p_document.is_opening then
    v_base := private.to_base(p_document.total, v_rate);
    v_n := private.add_line_fc(v_entry, v_org, v_n, private.system_account(v_org, 'accounts_payable'),
                               -v_sign * v_base, -v_sign * p_document.total, p_document.number, p_document.contact_id, p_document.id);
    v_n := private.add_line_fc(v_entry, v_org, v_n, private.system_account(v_org, 'opening_balance_equity'),
                               v_sign * v_base, v_sign * p_document.total, 'Opening balance', p_document.contact_id);
    return v_entry;
  end if;

  select coalesce(sum(b), 0) into v_cost_base from (
    select private.to_base(sum(net_amount), v_rate) as b
    from public.document_lines where document_id = p_document.id group by account_id, tax_code_id
    union all
    select private.to_base(sum(l.tax_amount), v_rate)
    from public.document_lines l join public.tax_codes t on t.id = l.tax_code_id
    where l.document_id = p_document.id group by l.tax_code_id, t.purchase_account_id
  ) s;
  if v_wht <> 0 then
    select coalesce(sum(b), 0) into v_wht_base from (
      select private.to_base(sum(l.withholding_amount), v_rate) as b
      from public.document_lines l join public.tax_codes t on t.id = l.withholding_code_id
      where l.document_id = p_document.id group by l.withholding_code_id, t.purchase_account_id, t.code
    ) s;
  end if;

  if p_document.document_type = 'expense' then
    v_n := private.add_line_fc(v_entry, v_org, v_n, p_document.cash_account_id, -(v_cost_base - v_wht_base),
                               -(p_document.total - v_wht), p_document.number, p_document.contact_id);
  else
    v_n := private.add_line_fc(v_entry, v_org, v_n, private.system_account(v_org, 'accounts_payable'),
                               -v_sign * v_cost_base + v_wht_base, -v_sign * p_document.total + v_wht,
                               p_document.number, p_document.contact_id, p_document.id);
  end if;

  for r in
    select account_id, tax_code_id, sum(net_amount) as net
    from public.document_lines where document_id = p_document.id
    group by account_id, tax_code_id
    order by min(line_no)
  loop
    v_n := private.add_line_fc(v_entry, v_org, v_n, r.account_id, v_sign * private.to_base(r.net, v_rate), v_sign * r.net,
                               null, p_document.contact_id, null, r.tax_code_id);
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
    v_n := private.add_line_fc(v_entry, v_org, v_n, r.purchase_account_id, v_sign * private.to_base(r.tax, v_rate), v_sign * r.tax,
                               null, p_document.contact_id, null, r.tax_code_id);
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
      v_n := private.add_line_fc(v_entry, v_org, v_n, r.purchase_account_id, -private.to_base(r.wht, v_rate), -r.wht,
                                 'EWT ' || r.code, p_document.contact_id, null, r.withholding_code_id);
    end loop;
  end if;

  return v_entry;
end;
$$;

-- 2307 lines are in the base currency: the withholding converted at the document's rate.
create or replace function private.record_document_withholding(p_document public.documents)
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
         private.to_base(sum(withholding_base), p_document.exchange_rate), private.to_base(sum(withholding_amount), p_document.exchange_rate)
  from public.document_lines
  where document_id = p_document.id and withholding_code_id is not null
  group by withholding_code_id
  having sum(withholding_amount) <> 0;
end;
$$;

-- Withholding on a payment allocation, in the base currency at the payment's rate.
create or replace function private.record_withholding(p_allocation public.allocations, p_contact_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_source public.documents;
  v_rate numeric;
  v_withheld numeric;
begin
  if p_allocation.withholding_amount = 0 then
    return;
  end if;
  select * into v_source from public.documents where id = p_allocation.source_document_id;
  select rate into v_rate from public.tax_codes where id = p_allocation.withholding_code_id;
  v_withheld := private.to_base(p_allocation.withholding_amount, v_source.exchange_rate);

  insert into public.withholding_certificate_lines
    (organization_id, certificate_id, allocation_id, tax_code_id, income_payment, tax_withheld)
  values (p_allocation.organization_id,
          private.certificate_for(p_allocation.organization_id,
                                  case when v_source.document_type = 'vendor_payment' then 'issued' else 'received' end,
                                  p_contact_id, p_allocation.allocation_date),
          p_allocation.id, p_allocation.withholding_code_id,
          case when coalesce(v_rate, 0) > 0 then round(v_withheld / v_rate, 2) else 0 end,
          v_withheld);
end;
$$;

-- ---------------------------------------------------------------------------
-- save_sales_document: the customer's currency at the rate entered (header exchange_rate) or
-- recorded for the date.
-- ---------------------------------------------------------------------------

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
      perform private.guard_rate_change(v_doc, v_currency, v_rate);
    end if;
  end if;

  update public.documents set
    contact_id = v_contact.id,
    document_date = v_date,
    currency_code = v_currency,
    exchange_rate = v_rate,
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

-- ---------------------------------------------------------------------------
-- save_purchase_document: the vendor's currency, as on the sales side.
-- ---------------------------------------------------------------------------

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
-- Payments in the document currency
-- p_header: { contact_id, document_date, cash_account_id, amount, exchange_rate, reference,
--             payment_method, notes }
-- p_allocations: [{ target_document_id, amount, withholding_amount, withholding_code_id }]
-- Amounts are in the contact's currency; the money account receives (or pays) their value at
-- the payment's rate.
-- ---------------------------------------------------------------------------

create or replace function public.save_customer_payment(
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
  v_currency text;
  v_rate numeric;
  v_ar uuid;
  v_entry uuid;
  v_n integer := 0;
  v_applied_cash numeric := 0;
  v_withheld numeric := 0;
  v_affected uuid[] := '{}';
  v_alloc public.allocations;
  v_settled numeric;
  v_wht_base numeric;
  v_gain numeric;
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
  select x.currency_code, x.exchange_rate into v_currency, v_rate
  from private.document_rate(p_organization_id, v_contact, v_date, p_header ->> 'exchange_rate') x;

  if p_document_id is null then
    insert into public.documents (organization_id, document_type, status, document_date, contact_id, currency_code, exchange_rate, cash_account_id)
    values (p_organization_id, 'customer_payment', 'draft', v_date, v_contact.id, v_currency, v_rate, v_cash_account)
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
    currency_code = v_currency, exchange_rate = v_rate,
    reference = nullif(trim(p_header ->> 'reference'), ''),
    payment_method = nullif(trim(p_header ->> 'payment_method'), ''),
    notes = nullif(trim(p_header ->> 'notes'), ''),
    number = coalesce(number, private.next_document_number(organization_id, document_type))
  where id = v_doc.id
  returning * into v_doc;

  v_entry := private.new_entry(v_doc, 'original', v_date, coalesce(v_doc.reference, v_doc.number));

  for r in
    select e.ord, x.target_document_id, coalesce(x.amount, 0) as amount, coalesce(x.withholding_amount, 0) as withheld,
           x.withholding_code_id, d.document_type, d.status, d.contact_id, d.document_date, d.number, d.currency_code,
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
    if r.currency_code <> v_currency then
      raise exception 'Invoice % is in %; record the payment in that currency', r.number, r.currency_code using errcode = 'LF005';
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

    v_settled := private.settle_base(r.target_document_id, r.amount);
    v_wht_base := private.to_base(r.withheld, v_rate);
    v_n := private.add_line_fc(v_entry, p_organization_id, v_n, v_ar, -v_settled, -r.amount, r.number, v_contact.id, r.target_document_id);
    if r.withheld > 0 then
      v_n := private.add_line_fc(v_entry, p_organization_id, v_n, r.wht_account, v_wht_base, r.withheld,
                                 'Withholding on ' || r.number, v_contact.id, null, r.withholding_code_id);
    end if;
    insert into public.allocations
      (organization_id, source_document_id, target_document_id, allocation_date, amount, withholding_amount,
       withholding_code_id, journal_entry_id, fx_gain_loss)
    values (p_organization_id, v_doc.id, r.target_document_id, v_date, r.amount, r.withheld,
            case when r.withheld > 0 then r.withholding_code_id end, v_entry,
            private.to_base(r.amount - r.withheld, v_rate) + v_wht_base - v_settled)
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

  v_n := private.add_line_fc(v_entry, p_organization_id, v_n, v_cash_account, private.to_base(v_amount, v_rate), v_amount,
                             null, v_contact.id);
  v_n := private.add_line_fc(v_entry, p_organization_id, v_n, v_ar, -private.to_base(v_amount - v_applied_cash, v_rate),
                             -(v_amount - v_applied_cash), 'Unapplied payment', v_contact.id, v_doc.id);
  select x.p_line_no, x.p_gain into v_n, v_gain from private.post_fx_difference(v_entry, p_organization_id, v_n, v_contact.id) x;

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

create or replace function public.save_vendor_payment(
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
  v_currency text;
  v_rate numeric;
  v_ap uuid;
  v_entry uuid;
  v_n integer := 0;
  v_applied_cash numeric := 0;
  v_withheld numeric := 0;
  v_affected uuid[] := '{}';
  v_alloc public.allocations;
  v_settled numeric;
  v_wht_base numeric;
  v_gain numeric;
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
  select x.currency_code, x.exchange_rate into v_currency, v_rate
  from private.document_rate(p_organization_id, v_contact, v_date, p_header ->> 'exchange_rate') x;

  if p_document_id is null then
    insert into public.documents (organization_id, document_type, status, document_date, contact_id, currency_code, exchange_rate, cash_account_id)
    values (p_organization_id, 'vendor_payment', 'draft', v_date, v_contact.id, v_currency, v_rate, v_cash_account)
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
    currency_code = v_currency, exchange_rate = v_rate,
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
           x.withholding_code_id, d.document_type, d.status, d.contact_id, d.document_date, d.number, d.currency_code,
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
    if r.currency_code <> v_currency then
      raise exception 'Bill % is in %; record the payment in that currency', r.number, r.currency_code using errcode = 'LF005';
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

    v_settled := private.settle_base(r.target_document_id, r.amount);
    v_wht_base := private.to_base(r.withheld, v_rate);
    v_n := private.add_line_fc(v_entry, p_organization_id, v_n, v_ap, v_settled, r.amount, r.number, v_contact.id, r.target_document_id);
    if r.withheld > 0 then
      v_n := private.add_line_fc(v_entry, p_organization_id, v_n, r.wht_account, -v_wht_base, -r.withheld,
                                 'EWT on ' || r.number, v_contact.id, null, r.withholding_code_id);
    end if;
    insert into public.allocations
      (organization_id, source_document_id, target_document_id, allocation_date, amount, withholding_amount,
       withholding_code_id, journal_entry_id, fx_gain_loss)
    values (p_organization_id, v_doc.id, r.target_document_id, v_date, r.amount, r.withheld,
            case when r.withheld > 0 then r.withholding_code_id end, v_entry,
            v_settled - private.to_base(r.amount - r.withheld, v_rate) - v_wht_base)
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

  v_n := private.add_line_fc(v_entry, p_organization_id, v_n, v_cash_account, -private.to_base(v_amount, v_rate), -v_amount,
                             null, v_contact.id);
  v_n := private.add_line_fc(v_entry, p_organization_id, v_n, v_ap, private.to_base(v_amount - v_applied_cash, v_rate),
                             v_amount - v_applied_cash, 'Unapplied payment', v_contact.id, v_doc.id);
  select x.p_line_no, x.p_gain into v_n, v_gain from private.post_fx_difference(v_entry, p_organization_id, v_n, v_contact.id) x;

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
-- Applying credits and refunds in the document currency, with the exchange difference
-- ---------------------------------------------------------------------------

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
  v_gain numeric;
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
    select x.target_document_id, x.amount, d.document_type, d.status, d.contact_id, d.number, d.document_date, d.currency_code
    from jsonb_to_recordset(coalesce(p_allocations, '[]')) as x (target_document_id uuid, amount numeric)
    left join public.documents d on d.id = x.target_document_id and d.organization_id = v_source.organization_id
    where coalesce(x.amount, 0) <> 0
  loop
    if r.document_type is distinct from v_target_type or r.contact_id <> v_source.contact_id
       or r.status not in ('open', 'partially_paid') then
      raise exception 'Choose open %s of the same %', v_target_type, case when v_dir = 1 then 'customer' else 'vendor' end
        using errcode = 'LF005';
    end if;
    if r.currency_code <> v_source.currency_code then
      raise exception '% is in % and the credit in %', r.number, r.currency_code, v_source.currency_code using errcode = 'LF005';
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
    v_n := private.add_line_fc(v_entry, v_source.organization_id, v_n, v_control,
                               v_dir * private.settle_base(v_source.id, r.amount), v_dir * r.amount,
                               v_source.number, v_source.contact_id, v_source.id);
    v_n := private.add_line_fc(v_entry, v_source.organization_id, v_n, v_control,
                               -v_dir * private.settle_base(r.target_document_id, r.amount), -v_dir * r.amount,
                               r.number, v_source.contact_id, r.target_document_id);
    select x.p_line_no, x.p_gain into v_n, v_gain from private.post_fx_difference(v_entry, v_source.organization_id, v_n, v_source.contact_id) x;
    insert into public.allocations (organization_id, source_document_id, target_document_id, allocation_date, amount, journal_entry_id, fx_gain_loss)
    values (v_source.organization_id, v_source.id, r.target_document_id, v_date, r.amount, v_entry, coalesce(v_gain, 0));
    perform private.refresh_document_balance(r.target_document_id);
  end loop;

  perform private.refresh_document_balance(v_source.id);
  select * into v_source from public.documents where id = v_source.id;
  return v_source;
end;
$$;

-- p_header: { document_date, cash_account_id, amount, exchange_rate, reference, payment_method }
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
  v_contact public.contacts;
  v_dir integer;
  v_date date := coalesce(nullif(p_header ->> 'document_date', '')::date, current_date);
  v_amount numeric := coalesce(nullif(p_header ->> 'amount', '')::numeric, 0);
  v_cash uuid := nullif(p_header ->> 'cash_account_id', '')::uuid;
  v_rate numeric;
  v_currency text;
  v_entry uuid;
  v_n integer := 0;
  v_gain numeric;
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
  select * into v_contact from public.contacts where id = v_source.contact_id;
  v_contact.currency_code := v_source.currency_code;
  select x.currency_code, x.exchange_rate into v_currency, v_rate
  from private.document_rate(v_source.organization_id, v_contact, v_date, p_header ->> 'exchange_rate') x;

  insert into public.documents
    (organization_id, document_type, status, document_date, contact_id, currency_code, exchange_rate, cash_account_id, reference,
     payment_method, total)
  values (v_source.organization_id, case when v_dir = 1 then 'customer_refund' else 'vendor_refund' end::public.document_type,
          'draft', v_date, v_source.contact_id, v_currency, v_rate, v_cash,
          nullif(trim(p_header ->> 'reference'), ''), nullif(trim(p_header ->> 'payment_method'), ''), v_amount)
  returning * into v_refund;
  update public.documents set number = private.next_document_number(organization_id, document_type)
  where id = v_refund.id returning * into v_refund;

  v_entry := private.new_entry(v_refund, 'original', v_date, 'Refund of ' || v_source.number);
  v_n := private.add_line_fc(v_entry, v_refund.organization_id, v_n,
                             private.system_account(v_refund.organization_id, case when v_dir = 1 then 'accounts_receivable' else 'accounts_payable' end),
                             v_dir * private.settle_base(v_source.id, v_amount), v_dir * v_amount,
                             v_source.number, v_refund.contact_id, v_source.id);
  v_n := private.add_line_fc(v_entry, v_refund.organization_id, v_n, v_cash, -v_dir * private.to_base(v_amount, v_rate),
                             -v_dir * v_amount, null, v_refund.contact_id);
  select x.p_line_no, x.p_gain into v_n, v_gain from private.post_fx_difference(v_entry, v_refund.organization_id, v_n, v_refund.contact_id) x;
  insert into public.allocations (organization_id, source_document_id, target_document_id, allocation_date, amount, journal_entry_id, fx_gain_loss)
  values (v_refund.organization_id, v_source.id, v_refund.id, v_date, v_amount, v_entry, coalesce(v_gain, 0));

  update public.documents set status = 'posted', current_entry_id = v_entry, posted_at = now(), posted_by = (select auth.uid())
  where id = v_refund.id returning * into v_refund;
  perform private.refresh_document_balance(v_source.id);
  return v_refund;
end;
$$;

-- ---------------------------------------------------------------------------
-- Reports: aging and the item reports in the base currency, with the document currency beside
-- ---------------------------------------------------------------------------

drop function public.ar_aging(uuid, date);
create function public.ar_aging(p_organization_id uuid, p_as_of date default current_date)
returns table (
  document_id uuid,
  document_type public.document_type,
  number text,
  contact_id uuid,
  contact_name text,
  document_date date,
  due_date date,
  total numeric,
  balance numeric,
  days_overdue integer,
  bucket text,
  currency_code text,
  total_fc numeric,
  balance_fc numeric
)
language sql
stable
security invoker
set search_path = ''
as $$
  with items as (
    select jl.open_item_document_id as document_id, sum(jl.debit - jl.credit) as balance,
           sum(jl.fc_debit - jl.fc_credit) as balance_fc
    from public.journal_lines jl
    join public.journal_entries je on je.id = jl.journal_entry_id
    where jl.organization_id = p_organization_id
      and jl.open_item_document_id is not null
      and je.entry_date <= p_as_of
      and jl.account_id = (select id from public.accounts where organization_id = p_organization_id and system_key = 'accounts_receivable')
    group by jl.open_item_document_id
    having sum(jl.debit - jl.credit) <> 0 or sum(jl.fc_debit - jl.fc_credit) <> 0
  )
  select d.id, d.document_type, d.number, d.contact_id, c.display_name, d.document_date, d.due_date,
         private.to_base(d.total, d.exchange_rate)::numeric(19, 4),
         i.balance::numeric(19, 4),
         greatest(p_as_of - coalesce(d.due_date, d.document_date), 0),
         case
           when i.balance_fc < 0 then 'credit'
           when p_as_of <= coalesce(d.due_date, d.document_date) then 'current'
           when p_as_of - coalesce(d.due_date, d.document_date) <= 30 then '1_30'
           when p_as_of - coalesce(d.due_date, d.document_date) <= 60 then '31_60'
           when p_as_of - coalesce(d.due_date, d.document_date) <= 90 then '61_90'
           else 'over_90'
         end,
         d.currency_code, d.total, i.balance_fc::numeric(19, 4)
  from items i
  join public.documents d on d.id = i.document_id
  join public.contacts c on c.id = d.contact_id
  order by c.display_name, coalesce(d.due_date, d.document_date), d.number;
$$;

drop function public.ap_aging(uuid, date);
create function public.ap_aging(p_organization_id uuid, p_as_of date default current_date)
returns table (
  document_id uuid,
  document_type public.document_type,
  number text,
  reference text,
  contact_id uuid,
  contact_name text,
  document_date date,
  due_date date,
  total numeric,
  balance numeric,
  days_overdue integer,
  bucket text,
  currency_code text,
  total_fc numeric,
  balance_fc numeric
)
language sql
stable
security invoker
set search_path = ''
as $$
  with items as (
    select jl.open_item_document_id as document_id, sum(jl.credit - jl.debit) as balance,
           sum(jl.fc_credit - jl.fc_debit) as balance_fc
    from public.journal_lines jl
    join public.journal_entries je on je.id = jl.journal_entry_id
    where jl.organization_id = p_organization_id
      and jl.open_item_document_id is not null
      and je.entry_date <= p_as_of
      and jl.account_id = (select id from public.accounts where organization_id = p_organization_id and system_key = 'accounts_payable')
    group by jl.open_item_document_id
    having sum(jl.credit - jl.debit) <> 0 or sum(jl.fc_credit - jl.fc_debit) <> 0
  )
  select d.id, d.document_type, d.number, d.reference, d.contact_id, c.display_name, d.document_date, d.due_date,
         private.to_base(d.total, d.exchange_rate)::numeric(19, 4),
         i.balance::numeric(19, 4),
         greatest(p_as_of - coalesce(d.due_date, d.document_date), 0),
         case
           when i.balance_fc < 0 then 'credit'
           when p_as_of <= coalesce(d.due_date, d.document_date) then 'current'
           when p_as_of - coalesce(d.due_date, d.document_date) <= 30 then '1_30'
           when p_as_of - coalesce(d.due_date, d.document_date) <= 60 then '31_60'
           when p_as_of - coalesce(d.due_date, d.document_date) <= 90 then '61_90'
           else 'over_90'
         end,
         d.currency_code, d.total, i.balance_fc::numeric(19, 4)
  from items i
  join public.documents d on d.id = i.document_id
  join public.contacts c on c.id = d.contact_id
  order by c.display_name, coalesce(d.due_date, d.document_date), d.number;
$$;

create or replace function public.sales_lines_report(p_organization_id uuid, p_from date, p_to date)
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
         (s.sign * l.quantity)::numeric(19, 4), (s.sign * private.to_base(l.net_amount, d.exchange_rate))::numeric(19, 4),
         (s.sign * private.to_base(l.net_amount + l.tax_amount, d.exchange_rate))::numeric(19, 4)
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

create or replace function public.purchase_lines_report(p_organization_id uuid, p_from date, p_to date)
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
         (s.sign * l.quantity)::numeric(19, 4), (s.sign * private.to_base(l.net_amount, d.exchange_rate))::numeric(19, 4),
         (s.sign * private.to_base(l.net_amount + l.tax_amount, d.exchange_rate))::numeric(19, 4)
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

grant execute on function private.to_base(numeric, numeric) to authenticated;

revoke execute on function
  public.exchange_rate_on(uuid, text, date),
  public.ar_aging(uuid, date),
  public.ap_aging(uuid, date)
from public, anon;
grant execute on function
  public.exchange_rate_on(uuid, text, date),
  public.ar_aging(uuid, date),
  public.ap_aging(uuid, date)
to authenticated;
