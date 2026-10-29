-- Dashboard figures from the ledger (reports never read document totals). All functions are
-- security invoker, so the caller's RLS applies.

-- Cash, bank and e-wallet accounts (plus Undeposited Funds) count as cash.
create function private.is_cash_account(p_subtype public.account_subtype, p_system_key text)
returns boolean
language sql
immutable
set search_path = ''
as $$
  select p_subtype in ('cash', 'bank', 'e_wallet') or p_system_key = 'undeposited_funds';
$$;

grant execute on function private.is_cash_account(public.account_subtype, text) to authenticated;

-- Cash on hand and in banks at the end of a day. A one-row table so clients can select it as text.
create function public.cash_balance(p_organization_id uuid, p_as_of date)
returns table (balance numeric)
language sql
stable
security invoker
set search_path = ''
as $$
  select coalesce(sum(jl.debit - jl.credit), 0)::numeric(19, 4)
  from public.journal_lines jl
  join public.journal_entries je on je.id = jl.journal_entry_id
  join public.accounts a on a.id = jl.account_id
  where jl.organization_id = p_organization_id
    and je.entry_date <= p_as_of
    and private.is_cash_account(a.account_subtype, a.system_key);
$$;

-- One row per month in the range (months with no activity included):
--   cash_in / cash_out: net cash movement per document in the month, so a receipt voided or
--     edited in the same month doesn't count twice. Transfers between two cash accounts net
--     to zero for the same reason.
--     Opening-balance documents are reported separately (opening_balances), not as money in/out.
--   income / expense: accrual basis, net of reversals.
create function public.dashboard_monthly(p_organization_id uuid, p_from date, p_to date)
returns table (month date, cash_in numeric, cash_out numeric, opening_balances numeric, income numeric, expense numeric)
language sql
stable
security invoker
set search_path = ''
as $$
  with months as (
    select generate_series(date_trunc('month', p_from), date_trunc('month', p_to), interval '1 month')::date as month
  ),
  lines as (
    select date_trunc('month', je.entry_date)::date as month, je.document_id, a.account_type, d.document_type,
           private.is_cash_account(a.account_subtype, a.system_key) as is_cash, jl.debit, jl.credit
    from public.journal_lines jl
    join public.journal_entries je on je.id = jl.journal_entry_id
    join public.accounts a on a.id = jl.account_id
    join public.documents d on d.id = je.document_id
    where jl.organization_id = p_organization_id and je.entry_date between p_from and p_to
  ),
  cash as (
    select month, document_id, document_type = 'opening_balance' as is_opening, sum(debit - credit) as net
    from lines where is_cash
    group by month, document_id, document_type
  ),
  pnl as (
    select month,
           sum(credit - debit) filter (where account_type = 'income') as income,
           sum(debit - credit) filter (where account_type = 'expense') as expense
    from lines group by month
  )
  select m.month,
         coalesce((select sum(net) from cash c where c.month = m.month and not is_opening and net > 0), 0)::numeric(19, 4),
         coalesce((select -sum(net) from cash c where c.month = m.month and not is_opening and net < 0), 0)::numeric(19, 4),
         coalesce((select sum(net) from cash c where c.month = m.month and is_opening), 0)::numeric(19, 4),
         coalesce(p.income, 0)::numeric(19, 4),
         coalesce(p.expense, 0)::numeric(19, 4)
  from months m
  left join pnl p on p.month = m.month
  order by m.month;
$$;

-- Expense accounts by amount in the range (accrual, net of reversals), largest first.
create function public.expenses_by_account(p_organization_id uuid, p_from date, p_to date)
returns table (account_id uuid, code text, name text, amount numeric)
language sql
stable
security invoker
set search_path = ''
as $$
  select a.id, a.code, a.name, sum(jl.debit - jl.credit)::numeric(19, 4)
  from public.journal_lines jl
  join public.journal_entries je on je.id = jl.journal_entry_id
  join public.accounts a on a.id = jl.account_id
  where jl.organization_id = p_organization_id
    and a.account_type = 'expense'
    and je.entry_date between p_from and p_to
  group by a.id, a.code, a.name
  having sum(jl.debit - jl.credit) > 0
  order by 4 desc, a.code;
$$;

revoke execute on function
  public.cash_balance(uuid, date),
  public.dashboard_monthly(uuid, date, date),
  public.expenses_by_account(uuid, date, date)
from public, anon;
grant execute on function
  public.cash_balance(uuid, date),
  public.dashboard_monthly(uuid, date, date),
  public.expenses_by_account(uuid, date, date)
to authenticated;
