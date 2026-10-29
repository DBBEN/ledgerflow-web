-- Phase 4 reports. Every figure comes from journal_lines (plus allocations for cash-basis timing
-- and 2307 lines for withholding detail); none reads document totals. All public functions are
-- security invoker, so the caller's RLS applies. Amounts are numeric(19,4).
--
-- Reversals carry the date of the entry they reverse, so summing every line in a date range
-- gives the books as they stand now: an edited or voided document nets out of its own period.

-- ---------------------------------------------------------------------------
-- Reference data: tax report definitions (ADR-0011). Titles, BIR form codes and CSV columns
-- are data so they can change without code changes. ⚠️ Q25
-- ---------------------------------------------------------------------------

create table public.tax_report_definitions (
  id uuid primary key default gen_random_uuid(),
  country_code text not null references public.tax_jurisdictions (country_code),
  key text not null check (key ~ '^[a-z_]+$'),
  name text not null,
  form_code text,
  description text not null,
  columns jsonb not null default '[]' check (jsonb_typeof(columns) = 'array'),
  sort_order smallint not null default 0,
  unique (country_code, key)
);
alter table public.tax_report_definitions enable row level security;
create policy tax_report_definitions_read on public.tax_report_definitions for select to authenticated using (true);

insert into public.tax_report_definitions (country_code, key, name, form_code, description, columns, sort_order) values
  ('PH', 'vat_summary', 'VAT summary', '2550Q',
   'Output VAT on sales and input VAT on purchases by tax code, with the net VAT payable for the period.',
   '[{"key":"side","label":"Side"},{"key":"code","label":"Tax code"},{"key":"description","label":"Description"},{"key":"base","label":"Taxable base"},{"key":"tax","label":"VAT"}]', 10),
  ('PH', 'percentage_tax', 'Percentage tax', '2551Q',
   'Gross sales and gross receipts per month with the percentage tax on each basis, and what the books accrued.',
   '[{"key":"month","label":"Month"},{"key":"gross_sales","label":"Gross sales"},{"key":"receipts","label":"Gross receipts"},{"key":"rate","label":"Rate"},{"key":"tax_on_sales","label":"Tax on sales"},{"key":"tax_on_receipts","label":"Tax on receipts"},{"key":"tax_accrued","label":"Tax accrued"}]', 20),
  ('PH', 'withholding_issued', 'Expanded withholding tax', '1601-EQ / QAP',
   'EWT withheld from vendors, by ATC and payee, from the 2307s the organization issues.',
   '[{"key":"tin","label":"TIN"},{"key":"contact_name","label":"Registered name"},{"key":"atc","label":"ATC"},{"key":"description","label":"Nature of payment"},{"key":"rate","label":"Rate"},{"key":"income_payment","label":"Income payment"},{"key":"tax_withheld","label":"Tax withheld"}]', 30),
  ('PH', 'withholding_received', 'Creditable withholding tax', 'SAWT',
   'CWT customers withheld on their payments, by ATC and payor, from the 2307s recorded on payments.',
   '[{"key":"tin","label":"TIN"},{"key":"contact_name","label":"Registered name"},{"key":"atc","label":"ATC"},{"key":"description","label":"Nature of payment"},{"key":"rate","label":"Rate"},{"key":"income_payment","label":"Income payment"},{"key":"tax_withheld","label":"Tax withheld"}]', 40),
  ('PH', 'sls', 'Summary list of sales', 'SLS',
   'Sales per customer split into exempt, zero-rated and taxable, with output VAT.',
   '[{"key":"tin","label":"TIN"},{"key":"contact_name","label":"Registered name"},{"key":"exempt","label":"Exempt sales"},{"key":"zero_rated","label":"Zero-rated sales"},{"key":"taxable","label":"Taxable sales"},{"key":"no_vat","label":"Sales without VAT"},{"key":"tax","label":"Output VAT"},{"key":"gross","label":"Gross sales"}]', 50),
  ('PH', 'slp', 'Summary list of purchases', 'SLP',
   'Purchases per vendor split into exempt, zero-rated and taxable, with input VAT.',
   '[{"key":"tin","label":"TIN"},{"key":"contact_name","label":"Registered name"},{"key":"exempt","label":"Exempt purchases"},{"key":"zero_rated","label":"Zero-rated purchases"},{"key":"taxable","label":"Taxable purchases"},{"key":"no_vat","label":"Purchases without VAT"},{"key":"tax","label":"Input VAT"},{"key":"gross","label":"Gross purchases"}]', 60);

-- Share of the VAT threshold at which a non-VAT organization is warned (Q18).
update public.tax_jurisdictions set rules = rules || jsonb_build_object('vat_threshold_warning_ratio', '0.8')
where country_code = 'PH';

-- ---------------------------------------------------------------------------
-- Helpers
-- ---------------------------------------------------------------------------

-- Was NULL instead of false for accounts without a system key, so `not is_cash` dropped them.
create or replace function private.is_cash_account(p_subtype public.account_subtype, p_system_key text)
returns boolean
language sql
immutable
set search_path = ''
as $$
  select p_subtype in ('cash', 'bank', 'e_wallet') or coalesce(p_system_key = 'undeposited_funds', false);
$$;

create function private.fiscal_year_start(p_start_month smallint, p_date date)
returns date
language sql
immutable
set search_path = ''
as $$
  select case
    when extract(month from p_date) >= p_start_month then make_date(extract(year from p_date)::int, p_start_month, 1)
    else make_date(extract(year from p_date)::int - 1, p_start_month, 1)
  end;
$$;

-- Cash flow statement section of a non-cash balance sheet account.
create function private.cash_flow_section(p_subtype public.account_subtype)
returns text
language sql
immutable
set search_path = ''
as $$
  select case
    when p_subtype in ('fixed_asset', 'other_asset') then 'investing'
    when p_subtype in ('long_term_liability', 'equity', 'retained_earnings', 'opening_balance_equity') then 'financing'
    else 'operating'
  end;
$$;

-- Document types that sit in AR/AP until settled; on the cash basis their income and expense
-- lines are recognized when allocations settle them.
create function private.is_settled_type(p_type public.document_type)
returns boolean
language sql
immutable
set search_path = ''
as $$
  select p_type in ('invoice', 'credit_note', 'bill', 'vendor_credit');
$$;

-- Income and expense movements in a date range, amount = debit − credit.
--   accrual: every income/expense journal line dated in the range.
--   cash:    invoices, credit notes, bills and vendor credits are recognized pro rata as
--            allocations settle them (payments, applied credits, refunds), on the allocation
--            date: line × allocated ÷ the document's AR/AP amount, from its current entry.
--            Everything else (expenses, journals) counts on its entry date, as on accrual.
create function private.pnl_movements(p_organization_id uuid, p_from date, p_to date, p_basis text)
returns table (entry_date date, document_id uuid, contact_id uuid, account_id uuid, amount numeric)
language sql
stable
security invoker
set search_path = ''
as $$
  select je.entry_date, d.id, d.contact_id, jl.account_id, jl.debit - jl.credit
  from public.journal_lines jl
  join public.journal_entries je on je.id = jl.journal_entry_id
  join public.accounts a on a.id = jl.account_id
  join public.documents d on d.id = je.document_id
  where jl.organization_id = p_organization_id
    and je.entry_date between p_from and p_to
    and a.account_type in ('income', 'expense')
    and (p_basis is distinct from 'cash' or not private.is_settled_type(d.document_type) or d.is_opening)
  union all
  select al.allocation_date, d.id, d.contact_id, jl.account_id, round((jl.debit - jl.credit) * al.amount / b.base, 4)
  from public.allocations al
  cross join lateral (values (al.target_document_id), (al.source_document_id)) as x (document_id)
  join public.documents d on d.id = x.document_id
  cross join lateral (
    select abs(sum(ol.debit - ol.credit)) as base
    from public.journal_lines ol
    where ol.journal_entry_id = d.current_entry_id and ol.open_item_document_id = d.id
  ) b
  join public.journal_lines jl on jl.journal_entry_id = d.current_entry_id
  join public.accounts a on a.id = jl.account_id
  where p_basis = 'cash'
    and al.organization_id = p_organization_id
    and al.reversed_at is null
    and al.allocation_date between p_from and p_to
    and private.is_settled_type(d.document_type) and not d.is_opening and d.status <> 'void'
    and a.account_type in ('income', 'expense')
    and b.base > 0;
$$;

grant execute on function
  private.fiscal_year_start(smallint, date),
  private.cash_flow_section(public.account_subtype),
  private.is_settled_type(public.document_type),
  private.pnl_movements(uuid, date, date, text)
to authenticated;

-- ---------------------------------------------------------------------------
-- Financial statements
-- ---------------------------------------------------------------------------

-- Profit and loss per account and month. amount: income credit − debit, expenses debit − credit.
create function public.profit_and_loss(p_organization_id uuid, p_from date, p_to date, p_basis text default 'accrual')
returns table (month date, account_id uuid, code text, name text, account_type public.account_type,
               account_subtype public.account_subtype, parent_id uuid, amount numeric)
language sql
stable
security invoker
set search_path = ''
as $$
  select date_trunc('month', m.entry_date)::date, a.id, a.code, a.name, a.account_type, a.account_subtype, a.parent_id,
         sum(case when a.account_type = 'income' then -m.amount else m.amount end)::numeric(19, 4)
  from private.pnl_movements(p_organization_id, p_from, p_to, p_basis) m
  join public.accounts a on a.id = m.account_id
  group by 1, a.id, a.code, a.name, a.account_type, a.account_subtype, a.parent_id
  having sum(m.amount) <> 0
  order by a.code, 1;
$$;

-- Account balances at the end of a day (balance = debit − credit). Balance sheet accounts are
-- cumulative; income and expense accounts run from the start of the fiscal year containing the
-- date, and everything before that is one 'prior_years_earnings' row (ARCHITECTURE §6.3).
-- Serves the trial balance and the balance sheet.
create function public.account_balances_at(p_organization_id uuid, p_as_of date)
returns table (line_kind text, account_id uuid, code text, name text, account_type public.account_type,
               account_subtype public.account_subtype, parent_id uuid, balance numeric)
language sql
stable
security invoker
set search_path = ''
as $$
  with fy as (
    select private.fiscal_year_start(o.fiscal_year_start_month, p_as_of) as start
    from public.organizations o where o.id = p_organization_id
  ),
  lines as (
    select a.id, a.code, a.name, a.account_type, a.account_subtype, a.parent_id, je.entry_date, jl.debit - jl.credit as amount,
           a.account_type in ('income', 'expense') and je.entry_date < fy.start as is_prior
    from public.journal_lines jl
    join public.journal_entries je on je.id = jl.journal_entry_id
    join public.accounts a on a.id = jl.account_id
    cross join fy
    where jl.organization_id = p_organization_id and je.entry_date <= p_as_of
  )
  select * from (
    select 'account'::text, id, code, name, account_type, account_subtype, parent_id, sum(amount)::numeric(19, 4)
    from lines where not is_prior
    group by id, code, name, account_type, account_subtype, parent_id
    having sum(amount) <> 0
    union all
    select 'prior_years_earnings', null, null, null, 'equity'::public.account_type, 'retained_earnings'::public.account_subtype, null,
           sum(amount)::numeric(19, 4)
    from lines where is_prior
    having sum(amount) <> 0
  ) r
  order by r.code nulls last;
$$;

-- Per account: balance before the period (same fiscal-year rule as account_balances_at, taken
-- at the day before p_from), period debits and credits (reversals included), closing balance.
create function public.account_summary(p_organization_id uuid, p_from date, p_to date)
returns table (account_id uuid, code text, name text, account_type public.account_type, account_subtype public.account_subtype,
               opening_balance numeric, debit numeric, credit numeric, closing_balance numeric)
language sql
stable
security invoker
set search_path = ''
as $$
  with fy as (
    select private.fiscal_year_start(o.fiscal_year_start_month, p_from - 1) as start
    from public.organizations o where o.id = p_organization_id
  ),
  s as (
    select a.id, a.code, a.name, a.account_type, a.account_subtype,
           coalesce(sum(jl.debit - jl.credit) filter (
             where je.entry_date < p_from and (a.account_type not in ('income', 'expense') or je.entry_date >= fy.start)), 0) as opening,
           coalesce(sum(jl.debit) filter (where je.entry_date >= p_from), 0) as debit,
           coalesce(sum(jl.credit) filter (where je.entry_date >= p_from), 0) as credit
    from public.journal_lines jl
    join public.journal_entries je on je.id = jl.journal_entry_id
    join public.accounts a on a.id = jl.account_id
    cross join fy
    where jl.organization_id = p_organization_id and je.entry_date <= p_to
    group by a.id, a.code, a.name, a.account_type, a.account_subtype
  )
  select id, code, name, account_type, account_subtype, opening::numeric(19, 4), debit::numeric(19, 4), credit::numeric(19, 4),
         (opening + debit - credit)::numeric(19, 4)
  from s
  where opening <> 0 or debit <> 0 or credit <> 0
  order by code;
$$;

-- Cash flow statement, indirect method. Rows:
--   ('operating', 'net_income')      accrual net income for the period
--   (section, 'account', account…)   cash effect (credit − debit) of each non-cash balance sheet
--                                    account's movement, in its section (private.cash_flow_section)
--   ('cash', 'cash_begin' / 'cash_end')
-- Opening-balance documents and opening invoices/bills are not cash flows: their cash lines
-- count in the beginning balance. cash_begin + all section rows = cash_end by construction.
create function public.cash_flow(p_organization_id uuid, p_from date, p_to date)
returns table (section text, line_kind text, account_id uuid, code text, name text, amount numeric)
language sql
stable
security invoker
set search_path = ''
as $$
  with lines as (
    select a.id, a.code, a.name, a.account_type, a.account_subtype,
           private.is_cash_account(a.account_subtype, a.system_key) as is_cash,
           (d.document_type = 'opening_balance' or d.is_opening) as is_opening,
           je.entry_date >= p_from as in_period, jl.debit, jl.credit
    from public.journal_lines jl
    join public.journal_entries je on je.id = jl.journal_entry_id
    join public.accounts a on a.id = jl.account_id
    join public.documents d on d.id = je.document_id
    where jl.organization_id = p_organization_id and je.entry_date <= p_to
  )
  select 'operating'::text, 'net_income'::text, null::uuid, null::text, null::text,
         coalesce(sum(credit - debit) filter (where in_period and not is_opening and account_type in ('income', 'expense')), 0)::numeric(19, 4)
  from lines
  union all
  select * from (
    select private.cash_flow_section(account_subtype), 'account', id, code, name, sum(credit - debit)::numeric(19, 4)
    from lines
    where in_period and not is_opening and not is_cash and account_type in ('asset', 'liability', 'equity')
    group by account_subtype, id, code, name
    having sum(credit - debit) <> 0
    order by code
  ) movements
  union all
  select 'cash', 'cash_begin', null, null, null,
         coalesce(sum(debit - credit) filter (where is_cash and (not in_period or is_opening)), 0)::numeric(19, 4)
  from lines
  union all
  select 'cash', 'cash_end', null, null, null, coalesce(sum(debit - credit) filter (where is_cash), 0)::numeric(19, 4)
  from lines;
$$;

-- ---------------------------------------------------------------------------
-- Sales and expenses
-- ---------------------------------------------------------------------------

-- Sales from invoices and credit notes, net of VAT, grouped by 'customer', 'month' or 'item'.
--   customer / month: income lines of sales documents (cash basis via private.pnl_movements).
--   item: the posted lines of current entries (the entry is built from these same lines and
--         accounts, so the totals agree); accrual only, with quantities.
-- document_count counts invoices (credit notes reduce the amount, not the count).
create function public.sales_by(p_organization_id uuid, p_from date, p_to date, p_group text, p_basis text default 'accrual')
returns table (group_key text, label text, document_count bigint, quantity numeric, amount numeric)
language plpgsql
stable
security invoker
set search_path = ''
as $$
begin
  if p_group = 'item' then
    return query
      select l.item_id::text, i.name, count(distinct d.id) filter (where d.document_type = 'invoice'),
             sum(case when d.document_type = 'credit_note' then -l.quantity else l.quantity end)::numeric(19, 4),
             sum(case when d.document_type = 'credit_note' then -l.net_amount else l.net_amount end)::numeric(19, 4)
      from public.document_lines l
      join public.documents d on d.id = l.document_id
      left join public.items i on i.id = l.item_id
      where d.organization_id = p_organization_id
        and d.document_type in ('invoice', 'credit_note') and not d.is_opening
        and d.current_entry_id is not null and d.status <> 'void'
        and d.document_date between p_from and p_to
      group by l.item_id, i.name
      order by 5 desc;
  elsif p_group in ('customer', 'month') then
    return query
      select case when p_group = 'customer' then m.contact_id::text else to_char(date_trunc('month', m.entry_date), 'YYYY-MM-DD') end,
             case when p_group = 'customer' then c.display_name else to_char(date_trunc('month', m.entry_date), 'YYYY-MM-DD') end,
             count(distinct d.id) filter (where d.document_type = 'invoice'),
             null::numeric,
             (-sum(m.amount))::numeric(19, 4)
      from private.pnl_movements(p_organization_id, p_from, p_to, p_basis) m
      join public.accounts a on a.id = m.account_id and a.account_type = 'income'
      join public.documents d on d.id = m.document_id and d.document_type in ('invoice', 'credit_note')
      left join public.contacts c on c.id = m.contact_id
      group by 1, 2
      having sum(m.amount) <> 0
      order by case when p_group = 'month' then min(m.entry_date) end, 5 desc;
  else
    raise exception 'Unknown grouping %', p_group using errcode = 'LF005';
  end if;
end;
$$;

-- Expenses (expense accounts, any document including journals), grouped by 'account', 'vendor'
-- or 'month'. Vendor is the document's contact; journals have none.
create function public.expenses_by(p_organization_id uuid, p_from date, p_to date, p_group text, p_basis text default 'accrual')
returns table (group_key text, label text, document_count bigint, amount numeric)
language plpgsql
stable
security invoker
set search_path = ''
as $$
begin
  if p_group not in ('account', 'vendor', 'month') then
    raise exception 'Unknown grouping %', p_group using errcode = 'LF005';
  end if;
  return query
    select case p_group when 'account' then a.id::text when 'vendor' then m.contact_id::text
                else to_char(date_trunc('month', m.entry_date), 'YYYY-MM-DD') end,
           case p_group when 'account' then a.code || ' ' || a.name when 'vendor' then c.display_name
                else to_char(date_trunc('month', m.entry_date), 'YYYY-MM-DD') end,
           count(distinct m.document_id),
           sum(m.amount)::numeric(19, 4)
    from private.pnl_movements(p_organization_id, p_from, p_to, p_basis) m
    join public.accounts a on a.id = m.account_id and a.account_type = 'expense'
    left join public.contacts c on c.id = m.contact_id
    group by 1, 2
    having sum(m.amount) <> 0
    order by case when p_group = 'month' then min(m.entry_date) end, 4 desc;
end;
$$;

-- ---------------------------------------------------------------------------
-- Ledger detail: general ledger, account transactions, journal report
-- ---------------------------------------------------------------------------

create function public.ledger_lines(p_organization_id uuid, p_from date, p_to date, p_account_id uuid default null)
returns table (journal_line_id uuid, journal_entry_id uuid, entry_kind public.entry_kind, entry_date date, posted_at timestamptz,
               line_no smallint, document_id uuid, document_type public.document_type, number text, contact_name text,
               description text, account_id uuid, code text, name text, debit numeric, credit numeric)
language sql
stable
security invoker
set search_path = ''
as $$
  select jl.id, je.id, je.entry_kind, je.entry_date, je.posted_at, jl.line_no, d.id, d.document_type, d.number,
         c.display_name, coalesce(jl.description, je.memo), a.id, a.code, a.name, jl.debit, jl.credit
  from public.journal_lines jl
  join public.journal_entries je on je.id = jl.journal_entry_id
  join public.accounts a on a.id = jl.account_id
  join public.documents d on d.id = je.document_id
  left join public.contacts c on c.id = coalesce(jl.contact_id, d.contact_id)
  where jl.organization_id = p_organization_id
    and je.entry_date between p_from and p_to
    and (p_account_id is null or jl.account_id = p_account_id)
  order by je.entry_date, je.posted_at, je.reverses_entry_id is not null, je.id, jl.line_no;
$$;

-- ---------------------------------------------------------------------------
-- Tax reports (ARCHITECTURE §7.4)
-- ---------------------------------------------------------------------------

-- Lines tagged with a VAT code. Side comes from the document type (journals: the tax code's
-- account). base = the non-tax lines (income, expense or asset), tax = the VAT account lines.
-- Treatment is the document line's (a VAT code on a non-VAT supplier's bill is
-- 'non_vat_supplier'), else the code's. Sales: credit − debit; purchases: debit − credit.
create function private.vat_lines(p_organization_id uuid, p_from date, p_to date)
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
             when d.document_type in ('invoice', 'credit_note') then 'sales'
             when d.document_type in ('bill', 'expense', 'vendor_credit') then 'purchase'
             when jl.account_id = t.sales_account_id then 'sales'
             else 'purchase'
           end as side,
           coalesce(jl.account_id = t.sales_account_id, false) or coalesce(jl.account_id = t.purchase_account_id, false) as is_tax
  ) s
  where jl.organization_id = p_organization_id and je.entry_date between p_from and p_to;
$$;

grant execute on function private.vat_lines(uuid, date, date) to authenticated;

create function public.vat_summary(p_organization_id uuid, p_from date, p_to date)
returns table (side text, tax_code_id uuid, code text, description text, vat_treatment public.vat_treatment, rate numeric,
               base numeric, tax numeric)
language sql
stable
security invoker
set search_path = ''
as $$
  select v.side, t.id, t.code, t.description, v.vat_treatment, t.rate,
         coalesce(sum(v.amount) filter (where not v.is_tax), 0)::numeric(19, 4),
         coalesce(sum(v.amount) filter (where v.is_tax), 0)::numeric(19, 4)
  from private.vat_lines(p_organization_id, p_from, p_to) v
  join public.tax_codes t on t.id = v.tax_code_id
  group by v.side, t.id, t.code, t.description, v.vat_treatment, t.rate
  having sum(abs(v.amount)) <> 0
  order by v.side desc, t.code;
$$;

-- SLS / SLP: per contact, the base by VAT treatment and the VAT. Lines of the side's documents
-- without a VAT code (non-VAT organizations, non-VAT suppliers) count as no_vat.
create function public.vat_by_contact(p_organization_id uuid, p_from date, p_to date, p_side text)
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
      and d.document_type = any (case when p_side = 'sales' then array['invoice', 'credit_note']::public.document_type[]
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

-- Withholding per contact and ATC from the 2307 lines: 'issued' (EWT we withheld from vendors)
-- or 'received' (CWT customers withheld). Lines of voided documents and removed allocations
-- are excluded. Dated by the bill/expense date or the allocation date.
create function public.withholding_summary(p_organization_id uuid, p_from date, p_to date, p_direction text)
returns table (contact_id uuid, contact_name text, tin text, tax_code_id uuid, atc text, description text, rate numeric,
               income_payment numeric, tax_withheld numeric)
language sql
stable
security invoker
set search_path = ''
as $$
  select c.id, coalesce(c.company_name, c.display_name), c.tin || coalesce('-' || c.tin_branch_code, ''),
         t.id, coalesce(t.atc_code, t.code), t.description, t.rate,
         sum(l.income_payment)::numeric(19, 4), sum(l.tax_withheld)::numeric(19, 4)
  from public.withholding_certificate_lines l
  join public.withholding_certificates wc on wc.id = l.certificate_id
  join public.tax_codes t on t.id = l.tax_code_id
  left join public.contacts c on c.id = wc.contact_id
  left join public.documents d on d.id = l.document_id
  left join public.allocations al on al.id = l.allocation_id
  where l.organization_id = p_organization_id
    and wc.direction = p_direction
    and (d.id is null or d.status <> 'void')
    and (al.id is null or al.reversed_at is null)
    and coalesce(d.document_date, al.allocation_date) between p_from and p_to
  group by c.id, c.company_name, c.display_name, c.tin, c.tin_branch_code, t.id, t.atc_code, t.code, t.description, t.rate
  order by 5, 2;
$$;

-- Percentage tax per month (non-VAT organizations, ⚠️ Q5, Q19):
--   gross_sales: income on invoices and credit notes (accrual)
--   receipts:    amounts customer payments settled on invoices, withholding included
--   tax_on_sales / tax_on_receipts: each × the profile's rate in effect at month end
--   tax_accrued: what the books posted to percentage tax payable
create function public.percentage_tax_summary(p_organization_id uuid, p_from date, p_to date)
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
           sum(jl.credit - jl.debit) filter (where a.account_type = 'income' and d.document_type in ('invoice', 'credit_note')) as sales,
           sum(jl.credit - jl.debit) filter (where a.system_key = 'percentage_tax_payable') as accrued
    from public.journal_lines jl
    join public.journal_entries je on je.id = jl.journal_entry_id
    join public.accounts a on a.id = jl.account_id
    join public.documents d on d.id = je.document_id
    where jl.organization_id = p_organization_id and je.entry_date between p_from and p_to
    group by 1
  ),
  receipts as (
    select date_trunc('month', al.allocation_date)::date as month, sum(al.amount) as receipts
    from public.allocations al
    join public.documents s on s.id = al.source_document_id and s.document_type = 'customer_payment'
    join public.documents t on t.id = al.target_document_id and t.document_type = 'invoice'
    where al.organization_id = p_organization_id and al.reversed_at is null
      and al.allocation_date between p_from and p_to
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

-- Q18: a non-VAT organization's sales over the 12 months to a date against the VAT threshold.
create function public.vat_threshold_status(p_organization_id uuid, p_as_of date)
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
             and a.account_type = 'income' and d.document_type in ('invoice', 'credit_note')
         ), 0)::numeric(19, 4)
  from public.tax_profiles tp
  join public.tax_jurisdictions j on j.country_code = tp.country_code
  where tp.organization_id = p_organization_id and tp.branch_id is null and tp.effective_during @> p_as_of
  limit 1;
$$;

-- ---------------------------------------------------------------------------
-- Global search: contacts (kind customer or vendor), documents, items and accounts matching
-- a text of at least two characters.
-- ---------------------------------------------------------------------------

create function public.global_search(p_organization_id uuid, p_query text)
returns table (kind text, id uuid, document_type public.document_type, title text, subtitle text)
language sql
stable
security invoker
set search_path = ''
as $$
  with q as (
    select '%' || replace(replace(replace(trim(p_query), '\', '\\'), '%', '\%'), '_', '\_') || '%' as p
    where length(trim(coalesce(p_query, ''))) >= 2
  )
  (select case when c.is_customer then 'customer' else 'vendor' end, c.id, null::public.document_type, c.display_name,
          concat_ws(' · ', case when c.is_customer and c.is_vendor then 'Customer and vendor' when c.is_vendor then 'Vendor' else 'Customer' end,
                    nullif(c.company_name, c.display_name), c.email, c.tin)
   from public.contacts c, q
   where c.organization_id = p_organization_id
     and (c.display_name ilike q.p or c.company_name ilike q.p or c.email ilike q.p or c.tin ilike q.p)
   order by c.display_name limit 8)
  union all
  (select 'document', d.id, d.document_type, coalesce(d.number, 'Draft'),
          concat_ws(' · ', c.display_name, d.reference, to_char(d.document_date, 'YYYY-MM-DD'))
   from public.documents d
   left join public.contacts c on c.id = d.contact_id
   cross join q
   where d.organization_id = p_organization_id
     and d.document_type not in ('opening_balance')
     and (d.number ilike q.p or d.reference ilike q.p or c.display_name ilike q.p)
   order by d.document_date desc, d.number desc limit 12)
  union all
  (select 'item', i.id, null, i.name, concat_ws(' · ', i.sku, i.description)
   from public.items i, q
   where i.organization_id = p_organization_id and (i.name ilike q.p or i.sku ilike q.p)
   order by i.name limit 8)
  union all
  (select 'account', a.id, null, a.code || ' ' || a.name, a.account_type::text
   from public.accounts a, q
   where a.organization_id = p_organization_id and (a.code ilike q.p or a.name ilike q.p)
   order by a.code limit 8);
$$;

revoke execute on function
  public.profit_and_loss(uuid, date, date, text),
  public.account_balances_at(uuid, date),
  public.account_summary(uuid, date, date),
  public.cash_flow(uuid, date, date),
  public.sales_by(uuid, date, date, text, text),
  public.expenses_by(uuid, date, date, text, text),
  public.ledger_lines(uuid, date, date, uuid),
  public.vat_summary(uuid, date, date),
  public.vat_by_contact(uuid, date, date, text),
  public.withholding_summary(uuid, date, date, text),
  public.percentage_tax_summary(uuid, date, date),
  public.vat_threshold_status(uuid, date),
  public.global_search(uuid, text)
from public, anon;
grant execute on function
  public.profit_and_loss(uuid, date, date, text),
  public.account_balances_at(uuid, date),
  public.account_summary(uuid, date, date),
  public.cash_flow(uuid, date, date),
  public.sales_by(uuid, date, date, text, text),
  public.expenses_by(uuid, date, date, text, text),
  public.ledger_lines(uuid, date, date, uuid),
  public.vat_summary(uuid, date, date),
  public.vat_by_contact(uuid, date, date, text),
  public.withholding_summary(uuid, date, date, text),
  public.percentage_tax_summary(uuid, date, date),
  public.vat_threshold_status(uuid, date),
  public.global_search(uuid, text)
to authenticated;
