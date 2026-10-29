-- Budgets (Phase 6): an amount per income or expense account and month of a fiscal year,
-- compared with the books in the Budget vs actual report. Budgets are plans, not ledger data:
-- they never post. Saved whole through save_budget (one call, one transaction).

insert into public.permissions (key, module, description) values
  ('accountant.budgets.manage', 'accountant', 'Create and edit budgets')
on conflict (key) do nothing;
insert into public.system_role_permissions (system_key, permission_key) values
  ('admin', 'accountant.budgets.manage'), ('accountant', 'accountant.budgets.manage')
on conflict do nothing;
select private.sync_system_role_permissions(id) from public.organizations;

create table public.budgets (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations (id) on delete cascade,
  name text not null check (length(trim(name)) between 1 and 120),
  -- First day of the fiscal year the budget covers (12 months from it).
  fiscal_year_start date not null check (extract(day from fiscal_year_start) = 1),
  notes text,
  created_at timestamptz not null default now(),
  created_by uuid default auth.uid(),
  updated_at timestamptz not null default now(),
  updated_by uuid,
  unique (id, organization_id),
  unique (organization_id, name)
);

create table public.budget_lines (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null,
  budget_id uuid not null,
  account_id uuid not null,
  period_start date not null check (extract(day from period_start) = 1),
  amount numeric(19, 4) not null,
  unique (id, organization_id),
  unique (budget_id, account_id, period_start),
  foreign key (budget_id, organization_id) references public.budgets (id, organization_id) on delete cascade,
  foreign key (account_id, organization_id) references public.accounts (id, organization_id)
);
create index budget_lines_budget_idx on public.budget_lines (budget_id, period_start);

create trigger budgets_set_updated before update on public.budgets
  for each row execute function private.set_updated();

alter table public.budgets enable row level security;
alter table public.budget_lines enable row level security;
create policy budgets_select on public.budgets for select to authenticated
  using (organization_id in (select private.user_org_ids()));
create policy budget_lines_select on public.budget_lines for select to authenticated
  using (organization_id in (select private.user_org_ids()));
revoke insert, update, delete, truncate on public.budgets, public.budget_lines from authenticated, anon;
select private.enable_audit('public.budgets');

-- ---------------------------------------------------------------------------
-- save_budget: creates or replaces a budget and all its lines.
--   p_budget: { name, fiscal_year_start, notes }
--   p_lines:  [{ account_id, period_start, amount }] — income and expense accounts, months of
--             the fiscal year; zero amounts are dropped.
-- ---------------------------------------------------------------------------

create function public.save_budget(p_organization_id uuid, p_budget_id uuid, p_budget jsonb, p_lines jsonb)
returns public.budgets
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_budget public.budgets;
  v_start date := nullif(p_budget ->> 'fiscal_year_start', '')::date;
  v_bad record;
begin
  perform private.require_permission(p_organization_id, 'accountant.budgets.manage');
  if v_start is null or extract(day from v_start) <> 1 then
    raise exception 'Choose the fiscal year' using errcode = 'LF005';
  end if;
  if nullif(trim(p_budget ->> 'name'), '') is null then
    raise exception 'Enter a name' using errcode = 'LF005';
  end if;
  if jsonb_typeof(coalesce(p_lines, '[]')) <> 'array' then
    raise exception 'Lines must be an array' using errcode = 'LF005';
  end if;

  select x.account_id, x.period_start, a.id as found, a.account_type
  into v_bad
  from jsonb_to_recordset(coalesce(p_lines, '[]')) as x (account_id uuid, period_start date, amount numeric)
  left join public.accounts a on a.id = x.account_id and a.organization_id = p_organization_id
  where a.id is null or a.account_type not in ('income', 'expense')
     or x.period_start is null or extract(day from x.period_start) <> 1
     or x.period_start < v_start or x.period_start >= (v_start + interval '12 months')::date
     or x.amount is null or x.amount <> round(x.amount, 2)
  limit 1;
  if found then
    raise exception 'Budget lines must be income or expense accounts, in months of the fiscal year, with amounts of at most 2 decimals'
      using errcode = 'LF005';
  end if;

  if p_budget_id is null then
    insert into public.budgets (organization_id, name, fiscal_year_start, notes)
    values (p_organization_id, trim(p_budget ->> 'name'), v_start, nullif(trim(p_budget ->> 'notes'), ''))
    returning * into v_budget;
  else
    update public.budgets set name = trim(p_budget ->> 'name'), fiscal_year_start = v_start,
                              notes = nullif(trim(p_budget ->> 'notes'), '')
    where id = p_budget_id and organization_id = p_organization_id
    returning * into v_budget;
    if not found then
      raise exception 'Budget not found' using errcode = 'LF005';
    end if;
    delete from public.budget_lines where budget_id = v_budget.id;
  end if;

  insert into public.budget_lines (organization_id, budget_id, account_id, period_start, amount)
  select p_organization_id, v_budget.id, x.account_id, x.period_start, sum(x.amount)
  from jsonb_to_recordset(coalesce(p_lines, '[]')) as x (account_id uuid, period_start date, amount numeric)
  group by x.account_id, x.period_start
  having sum(x.amount) <> 0;

  return v_budget;
end;
$$;

create function public.delete_budget(p_budget_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_budget public.budgets;
begin
  select * into v_budget from public.budgets where id = p_budget_id;
  if not found or not private.is_member(v_budget.organization_id) then
    raise exception 'Budget not found' using errcode = 'LF005';
  end if;
  perform private.require_permission(v_budget.organization_id, 'accountant.budgets.manage');
  delete from public.budgets where id = p_budget_id;
end;
$$;

-- ---------------------------------------------------------------------------
-- Reads (security invoker: RLS applies)
-- ---------------------------------------------------------------------------

-- Income and expense per account and month from the ledger (accrual), with the sign of a
-- budget: income = credits − debits, expenses = debits − credits.
create function public.account_monthly_actuals(p_organization_id uuid, p_from date, p_to date)
returns table (account_id uuid, period_start date, amount numeric)
language sql
stable
security invoker
set search_path = ''
as $$
  select jl.account_id, date_trunc('month', je.entry_date)::date,
         sum(case when a.account_type = 'income' then jl.credit - jl.debit else jl.debit - jl.credit end)::numeric(19, 4)
  from public.journal_lines jl
  join public.journal_entries je on je.id = jl.journal_entry_id
  join public.accounts a on a.id = jl.account_id
  where jl.organization_id = p_organization_id and a.account_type in ('income', 'expense')
    and je.entry_date between p_from and p_to
  group by jl.account_id, date_trunc('month', je.entry_date)
  having sum(jl.debit - jl.credit) <> 0;
$$;

-- Budget and actual per account for the months a period touches (budgets are monthly, so a
-- month counts whole when the period starts or ends inside it; actuals are for the exact dates).
create function public.budget_vs_actual(p_organization_id uuid, p_budget_id uuid, p_from date, p_to date)
returns table (account_id uuid, code text, name text, account_type public.account_type,
               account_subtype public.account_subtype, budget numeric, actual numeric)
language sql
stable
security invoker
set search_path = ''
as $$
  with b as (
    select bl.account_id, sum(bl.amount) as amount
    from public.budget_lines bl
    where bl.budget_id = p_budget_id and bl.organization_id = p_organization_id
      and bl.period_start between date_trunc('month', p_from)::date and p_to
    group by bl.account_id
  ),
  act as (
    select m.account_id, sum(m.amount) as amount
    from public.account_monthly_actuals(p_organization_id, p_from, p_to) m
    group by m.account_id
  )
  select a.id, a.code, a.name, a.account_type, a.account_subtype,
         coalesce(b.amount, 0)::numeric(19, 4), coalesce(act.amount, 0)::numeric(19, 4)
  from public.accounts a
  left join b on b.account_id = a.id
  left join act on act.account_id = a.id
  where a.organization_id = p_organization_id and a.account_type in ('income', 'expense')
    and (b.amount is not null or act.amount is not null)
  order by a.account_type, a.code;
$$;

revoke execute on function
  public.save_budget(uuid, uuid, jsonb, jsonb),
  public.delete_budget(uuid),
  public.account_monthly_actuals(uuid, date, date),
  public.budget_vs_actual(uuid, uuid, date, date)
from public, anon;
grant execute on function
  public.save_budget(uuid, uuid, jsonb, jsonb),
  public.delete_budget(uuid),
  public.account_monthly_actuals(uuid, date, date),
  public.budget_vs_actual(uuid, uuid, date, date)
to authenticated;
