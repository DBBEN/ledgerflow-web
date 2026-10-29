-- Payables reports from the ledger (ADR-0008): open AP items with aging buckets, and the
-- vendor statement. security invoker, so the caller's RLS applies.

-- Every open AP item (bills with a balance, vendor credits and prepayments) as of a date.
-- Balances are what is owed to the vendor: positive for bills, negative for credits
-- (bucket 'credit').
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
  bucket text
)
language sql
stable
security invoker
set search_path = ''
as $$
  with items as (
    select jl.open_item_document_id as document_id, sum(jl.credit - jl.debit) as balance
    from public.journal_lines jl
    join public.journal_entries je on je.id = jl.journal_entry_id
    where jl.organization_id = p_organization_id
      and jl.open_item_document_id is not null
      and je.entry_date <= p_as_of
      and jl.account_id = (select id from public.accounts where organization_id = p_organization_id and system_key = 'accounts_payable')
    group by jl.open_item_document_id
    having sum(jl.credit - jl.debit) <> 0
  )
  select d.id, d.document_type, d.number, d.reference, d.contact_id, c.display_name, d.document_date, d.due_date, d.total,
         i.balance::numeric(19, 4),
         greatest(p_as_of - coalesce(d.due_date, d.document_date), 0),
         case
           when i.balance < 0 then 'credit'
           when p_as_of <= coalesce(d.due_date, d.document_date) then 'current'
           when p_as_of - coalesce(d.due_date, d.document_date) <= 30 then '1_30'
           when p_as_of - coalesce(d.due_date, d.document_date) <= 60 then '31_60'
           when p_as_of - coalesce(d.due_date, d.document_date) <= 90 then '61_90'
           else 'over_90'
         end
  from items i
  join public.documents d on d.id = i.document_id
  join public.contacts c on c.id = d.contact_id
  order by c.display_name, coalesce(d.due_date, d.document_date), d.number;
$$;

-- AP activity with one vendor: the balance owed before p_from, then one row per journal
-- entry in the period (credits raise what we owe, debits lower it).
create function public.vendor_statement(p_organization_id uuid, p_contact_id uuid, p_from date, p_to date)
returns table (
  entry_date date,
  document_id uuid,
  document_type public.document_type,
  number text,
  description text,
  debit numeric,
  credit numeric,
  is_opening boolean
)
language sql
stable
security invoker
set search_path = ''
as $$
  with ap as (
    select id from public.accounts where organization_id = p_organization_id and system_key = 'accounts_payable'
  ),
  lines as (
    select je.entry_date, je.document_id, je.entry_kind, je.memo, jl.debit, jl.credit
    from public.journal_lines jl
    join public.journal_entries je on je.id = jl.journal_entry_id
    where jl.organization_id = p_organization_id and jl.contact_id = p_contact_id and jl.account_id = (select id from ap)
  )
  select (p_from - 1), null::uuid, null::public.document_type, null::text, 'Balance brought forward',
         coalesce(sum(debit), 0)::numeric(19, 4), coalesce(sum(credit), 0)::numeric(19, 4), true
  from lines where entry_date < p_from
  union all
  select l.entry_date, l.document_id, d.document_type, d.number,
         case l.entry_kind when 'reversal' then 'Reversal' when 'application' then coalesce(l.memo, 'Credit applied') else coalesce(l.memo, '') end,
         sum(l.debit)::numeric(19, 4), sum(l.credit)::numeric(19, 4), false
  from lines l join public.documents d on d.id = l.document_id
  where l.entry_date between p_from and p_to
  group by l.entry_date, l.document_id, d.document_type, d.number, l.entry_kind, l.memo
  having sum(l.debit) <> 0 or sum(l.credit) <> 0
  order by 1, 8 desc, 4;
$$;

revoke execute on function public.ap_aging(uuid, date), public.vendor_statement(uuid, uuid, date, date) from public, anon;
grant execute on function public.ap_aging(uuid, date), public.vendor_statement(uuid, uuid, date, date) to authenticated;
