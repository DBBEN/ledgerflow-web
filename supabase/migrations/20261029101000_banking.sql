-- Phase 5 banking: details of money accounts, transfers, statement import with dedupe, bank
-- rules, matching and categorizing statement lines, and bank reconciliation.
--
-- Banking tables are keyed by the ledger account (accounts.id) of a cash, bank, e-wallet or
-- credit-card account. They are written only by the security definer RPCs below; members read
-- them through RLS. Nothing here changes how the ledger posts: transfers, expenses and journals
-- created from statement lines go through the existing document functions.

-- ---------------------------------------------------------------------------
-- Money accounts
-- ---------------------------------------------------------------------------

-- Accounts banking works with: cash, bank, e-wallet, credit card, and Undeposited Funds.
create function private.is_money_account(p_subtype public.account_subtype, p_system_key text)
returns boolean
language sql
immutable
set search_path = ''
as $$
  select p_subtype in ('cash', 'bank', 'e_wallet', 'credit_card') or coalesce(p_system_key = 'undeposited_funds', false);
$$;

create function private.require_money_account(p_organization_id uuid, p_account_id uuid)
returns public.accounts
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_account public.accounts;
begin
  select * into v_account from public.accounts where id = p_account_id and organization_id = p_organization_id;
  if not found or not private.is_money_account(v_account.account_subtype, v_account.system_key) then
    raise exception 'Choose a cash, bank, e-wallet or credit card account' using errcode = 'LF005';
  end if;
  if not v_account.is_active then
    raise exception 'The account % is archived', v_account.name using errcode = 'LF005';
  end if;
  return v_account;
end;
$$;

grant execute on function private.is_money_account(public.account_subtype, text) to authenticated;

create table public.bank_accounts (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations (id) on delete cascade,
  account_id uuid not null unique,
  institution text check (institution is null or length(institution) <= 80),
  account_number_last4 text check (account_number_last4 is null or account_number_last4 ~ '^\d{4}$'),
  created_at timestamptz not null default now(),
  created_by uuid default auth.uid(),
  updated_at timestamptz not null default now(),
  updated_by uuid,
  unique (id, organization_id),
  foreign key (account_id, organization_id) references public.accounts (id, organization_id) on delete cascade
);

-- ---------------------------------------------------------------------------
-- Transfers: documents.transfer_account_id is the destination; cash_account_id the source.
-- ---------------------------------------------------------------------------

alter table public.documents
  add column transfer_account_id uuid,
  add constraint documents_transfer_account_fk foreign key (transfer_account_id, organization_id)
    references public.accounts (id, organization_id),
  add constraint documents_transfer_chk check (
    document_type <> 'transfer' or (cash_account_id is not null and transfer_account_id is not null and cash_account_id <> transfer_account_id)
  );

create or replace function private.document_permission(p_document_type public.document_type, p_action text)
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
    when p_document_type in ('transfer', 'bank_deposit') then 'banking.transactions.manage'
    else 'accountant.journals.' || p_action
  end;
$$;

-- ---------------------------------------------------------------------------
-- Statement lines, imports, rules, matches
-- ---------------------------------------------------------------------------

create table public.bank_statement_imports (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations (id) on delete cascade,
  account_id uuid not null,
  file_name text not null check (length(file_name) between 1 and 200),
  format text not null check (format in ('csv', 'ofx')),
  rows_imported integer not null default 0,
  rows_skipped_duplicate integer not null default 0,
  created_at timestamptz not null default now(),
  created_by uuid default auth.uid(),
  unique (id, organization_id),
  foreign key (account_id, organization_id) references public.accounts (id, organization_id)
);

create table public.bank_rules (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations (id) on delete cascade,
  account_id uuid,
  name text not null check (length(trim(name)) between 1 and 80),
  priority integer not null default 100,
  match_text text not null check (length(trim(match_text)) between 2 and 100),
  direction text not null default 'any' check (direction in ('in', 'out', 'any')),
  amount_min numeric(19, 4) check (amount_min is null or amount_min >= 0),
  amount_max numeric(19, 4) check (amount_max is null or amount_max >= 0),
  category_account_id uuid not null,
  contact_id uuid,
  tax_code_id uuid,
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  created_by uuid default auth.uid(),
  updated_at timestamptz not null default now(),
  updated_by uuid,
  unique (id, organization_id),
  check (amount_min is null or amount_max is null or amount_min <= amount_max),
  foreign key (account_id, organization_id) references public.accounts (id, organization_id),
  foreign key (category_account_id, organization_id) references public.accounts (id, organization_id),
  foreign key (contact_id, organization_id) references public.contacts (id, organization_id),
  foreign key (tax_code_id, organization_id) references public.tax_codes (id, organization_id)
);

create table public.bank_transactions (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations (id) on delete cascade,
  account_id uuid not null,
  import_id uuid,
  txn_date date not null,
  description text not null,
  reference text,
  amount numeric(19, 4) not null check (amount <> 0),
  dedupe_hash text not null,
  status text not null default 'unreviewed' check (status in ('unreviewed', 'matched', 'categorized', 'excluded')),
  document_id uuid,
  rule_id uuid,
  reviewed_at timestamptz,
  reviewed_by uuid,
  created_at timestamptz not null default now(),
  unique (id, organization_id),
  unique (account_id, dedupe_hash),
  check ((status = 'categorized') = (document_id is not null)),
  foreign key (account_id, organization_id) references public.accounts (id, organization_id),
  foreign key (import_id, organization_id) references public.bank_statement_imports (id, organization_id),
  foreign key (document_id, organization_id) references public.documents (id, organization_id),
  foreign key (rule_id, organization_id) references public.bank_rules (id, organization_id) on delete set null (rule_id)
);
create index bank_transactions_review_idx on public.bank_transactions (account_id, status, txn_date);
create index bank_transactions_document_idx on public.bank_transactions (document_id) where document_id is not null;

create table public.bank_transaction_matches (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null,
  bank_transaction_id uuid not null,
  journal_line_id uuid not null unique,
  created_at timestamptz not null default now(),
  created_by uuid default auth.uid(),
  unique (id, organization_id),
  foreign key (bank_transaction_id, organization_id) references public.bank_transactions (id, organization_id) on delete cascade,
  foreign key (journal_line_id, organization_id) references public.journal_lines (id, organization_id)
);
create index bank_transaction_matches_txn_idx on public.bank_transaction_matches (bank_transaction_id);

-- ---------------------------------------------------------------------------
-- Reconciliation
-- ---------------------------------------------------------------------------

create table public.bank_reconciliations (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations (id) on delete cascade,
  account_id uuid not null,
  statement_end_date date not null,
  opening_balance numeric(19, 4) not null,
  statement_ending_balance numeric(19, 4) not null,
  cleared_balance numeric(19, 4),
  status text not null default 'in_progress' check (status in ('in_progress', 'completed', 'undone')),
  completed_at timestamptz,
  completed_by uuid,
  created_at timestamptz not null default now(),
  created_by uuid default auth.uid(),
  updated_at timestamptz not null default now(),
  updated_by uuid,
  unique (id, organization_id),
  check ((status = 'completed') = (completed_at is not null)),
  foreign key (account_id, organization_id) references public.accounts (id, organization_id)
);
create unique index bank_reconciliations_open_idx on public.bank_reconciliations (account_id) where status = 'in_progress';

create table public.bank_reconciliation_lines (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null,
  reconciliation_id uuid not null,
  journal_line_id uuid not null unique,
  unique (id, organization_id),
  foreign key (reconciliation_id, organization_id) references public.bank_reconciliations (id, organization_id) on delete cascade,
  foreign key (journal_line_id, organization_id) references public.journal_lines (id, organization_id)
);
create index bank_reconciliation_lines_recon_idx on public.bank_reconciliation_lines (reconciliation_id);

-- ---------------------------------------------------------------------------
-- RLS: members read; all writes go through the RPCs below.
-- ---------------------------------------------------------------------------

alter table public.bank_accounts enable row level security;
alter table public.bank_statement_imports enable row level security;
alter table public.bank_rules enable row level security;
alter table public.bank_transactions enable row level security;
alter table public.bank_transaction_matches enable row level security;
alter table public.bank_reconciliations enable row level security;
alter table public.bank_reconciliation_lines enable row level security;

create policy bank_accounts_select on public.bank_accounts for select to authenticated
  using (organization_id in (select private.user_org_ids()));
create policy bank_statement_imports_select on public.bank_statement_imports for select to authenticated
  using (organization_id in (select private.user_org_ids()));
create policy bank_rules_select on public.bank_rules for select to authenticated
  using (organization_id in (select private.user_org_ids()));
create policy bank_transactions_select on public.bank_transactions for select to authenticated
  using (organization_id in (select private.user_org_ids()));
create policy bank_transaction_matches_select on public.bank_transaction_matches for select to authenticated
  using (organization_id in (select private.user_org_ids()));
create policy bank_reconciliations_select on public.bank_reconciliations for select to authenticated
  using (organization_id in (select private.user_org_ids()));
create policy bank_reconciliation_lines_select on public.bank_reconciliation_lines for select to authenticated
  using (organization_id in (select private.user_org_ids()));

select private.enable_audit('public.bank_accounts');
select private.enable_audit('public.bank_rules');
select private.enable_audit('public.bank_reconciliations');

-- ---------------------------------------------------------------------------
-- save_bank_account: creates a money account in the chart of accounts with its bank details,
-- or updates the name, code, description and details of an existing one.
--   p_details: { code, name, kind (bank | e_wallet | credit_card | cash), institution,
--                account_number_last4, description }
-- ---------------------------------------------------------------------------

create function public.save_bank_account(p_organization_id uuid, p_account_id uuid, p_details jsonb)
returns public.accounts
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_account public.accounts;
  v_kind text := p_details ->> 'kind';
  v_code text := nullif(trim(p_details ->> 'code'), '');
  v_name text := nullif(trim(p_details ->> 'name'), '');
  v_last4 text := nullif(trim(p_details ->> 'account_number_last4'), '');
begin
  perform private.require_permission(p_organization_id, 'banking.accounts.manage');
  if v_code is null or v_name is null then
    raise exception 'Enter a code and a name' using errcode = 'LF005';
  end if;

  if p_account_id is null then
    if v_kind is null or v_kind not in ('bank', 'e_wallet', 'credit_card', 'cash') then
      raise exception 'Choose bank, e-wallet, credit card or cash' using errcode = 'LF005';
    end if;
    if exists (select 1 from public.accounts where organization_id = p_organization_id and code = v_code) then
      raise exception 'Account code % is already used', v_code using errcode = 'LF005';
    end if;
    insert into public.accounts (organization_id, code, name, account_type, account_subtype, description, currency_code)
    select p_organization_id, v_code, v_name,
           case when v_kind = 'credit_card' then 'liability' else 'asset' end::public.account_type,
           v_kind::public.account_subtype, nullif(trim(p_details ->> 'description'), ''), o.base_currency
    from public.organizations o where o.id = p_organization_id
    returning * into v_account;
  else
    v_account := private.require_money_account(p_organization_id, p_account_id);
    if exists (select 1 from public.accounts where organization_id = p_organization_id and code = v_code and id <> p_account_id) then
      raise exception 'Account code % is already used', v_code using errcode = 'LF005';
    end if;
    update public.accounts
    set code = v_code, name = v_name, description = nullif(trim(p_details ->> 'description'), ''), updated_at = now(),
        updated_by = (select auth.uid())
    where id = p_account_id
    returning * into v_account;
  end if;

  insert into public.bank_accounts (organization_id, account_id, institution, account_number_last4)
  values (p_organization_id, v_account.id, nullif(trim(p_details ->> 'institution'), ''), v_last4)
  on conflict (account_id) do update
    set institution = excluded.institution, account_number_last4 = excluded.account_number_last4,
        updated_at = now(), updated_by = (select auth.uid());
  return v_account;
end;
$$;

-- ---------------------------------------------------------------------------
-- Transfers between money accounts (cash to bank, bank to e-wallet, paying a credit card,
-- depositing Undeposited Funds). Posted when saved; saving a posted transfer re-posts it.
--   p_header: { document_date, from_account_id, to_account_id, amount, reference, notes }
--   Entry: Dr destination / Cr source.
-- ---------------------------------------------------------------------------

create function public.save_transfer(p_organization_id uuid, p_document_id uuid, p_header jsonb)
returns public.documents
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_org public.organizations;
  v_doc public.documents;
  v_from public.accounts;
  v_to public.accounts;
  v_date date := nullif(p_header ->> 'document_date', '')::date;
  v_amount numeric := nullif(p_header ->> 'amount', '')::numeric;
  v_entry uuid;
  v_n integer := 0;
begin
  perform private.require_permission(p_organization_id, 'banking.transactions.manage');
  select * into v_org from public.organizations where id = p_organization_id;
  v_from := private.require_money_account(p_organization_id, nullif(p_header ->> 'from_account_id', '')::uuid);
  v_to := private.require_money_account(p_organization_id, nullif(p_header ->> 'to_account_id', '')::uuid);
  if v_from.id = v_to.id then
    raise exception 'Choose two different accounts' using errcode = 'LF005';
  end if;
  if v_date is null or v_date < v_org.books_start_date then
    raise exception 'The date must be on or after the books start date (%)', v_org.books_start_date using errcode = 'LF005';
  end if;
  if v_amount is null or v_amount <= 0 or v_amount <> round(v_amount, 2) then
    raise exception 'Enter an amount of more than zero, with at most two decimals' using errcode = 'LF005';
  end if;

  if p_document_id is null then
    insert into public.documents (organization_id, document_type, status, document_date, currency_code, branch_id,
                                  cash_account_id, transfer_account_id, total)
    select p_organization_id, 'transfer', 'draft', v_date, v_org.base_currency, b.id, v_from.id, v_to.id, v_amount
    from (select 1) x left join public.branches b on b.organization_id = p_organization_id and b.is_head_office
    returning * into v_doc;
  else
    select * into v_doc from public.documents where id = p_document_id for update;
    if not found or v_doc.organization_id <> p_organization_id or v_doc.document_type <> 'transfer' then
      raise exception 'Transfer not found' using errcode = 'LF005';
    end if;
    if v_doc.status = 'void' then
      raise exception 'A void transfer cannot be edited' using errcode = 'LF004';
    end if;
    if v_doc.current_entry_id is not null then
      perform private.reverse_entry(v_doc.current_entry_id);
    end if;
  end if;

  update public.documents
  set document_date = v_date, cash_account_id = v_from.id, transfer_account_id = v_to.id, total = v_amount,
      reference = nullif(trim(p_header ->> 'reference'), ''), notes = nullif(trim(p_header ->> 'notes'), ''),
      number = coalesce(number, private.next_document_number(organization_id, 'transfer')),
      status = 'posted', posted_at = coalesce(posted_at, now()), posted_by = coalesce(posted_by, (select auth.uid())),
      updated_at = now(), updated_by = (select auth.uid())
  where id = v_doc.id
  returning * into v_doc;

  v_entry := private.new_entry(v_doc, 'original', v_date, coalesce(v_doc.reference, 'Transfer'));
  v_n := private.add_line(v_entry, p_organization_id, v_n, v_to.id, v_amount, coalesce(v_doc.notes, 'Transfer from ' || v_from.name));
  v_n := private.add_line(v_entry, p_organization_id, v_n, v_from.id, -v_amount, coalesce(v_doc.notes, 'Transfer to ' || v_to.name));

  update public.documents set current_entry_id = v_entry where id = v_doc.id returning * into v_doc;
  return v_doc;
end;
$$;

-- ---------------------------------------------------------------------------
-- Rules: the first active rule (lowest priority number, then oldest) whose text appears in the
-- description (case-insensitive) and whose direction and amount range fit.
-- ---------------------------------------------------------------------------

create function private.matching_rule(p_organization_id uuid, p_account_id uuid, p_description text, p_amount numeric)
returns uuid
language sql
stable
security definer
set search_path = ''
as $$
  select r.id
  from public.bank_rules r
  where r.organization_id = p_organization_id and r.is_active
    and (r.account_id is null or r.account_id = p_account_id)
    and strpos(lower(p_description), lower(trim(r.match_text))) > 0
    and (r.direction = 'any' or (r.direction = 'in') = (p_amount > 0))
    and (r.amount_min is null or abs(p_amount) >= r.amount_min)
    and (r.amount_max is null or abs(p_amount) <= r.amount_max)
  order by r.priority, r.created_at
  limit 1;
$$;

-- Creates or updates a rule. p_rule: { account_id, name, priority, match_text, direction,
-- amount_min, amount_max, category_account_id, contact_id, tax_code_id, is_active }.
-- Unreviewed statement lines get their suggestions refreshed.
create function public.save_bank_rule(p_organization_id uuid, p_rule_id uuid, p_rule jsonb)
returns public.bank_rules
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_rule public.bank_rules;
  v_category public.accounts;
  v_account uuid := nullif(p_rule ->> 'account_id', '')::uuid;
  v_contact uuid := nullif(p_rule ->> 'contact_id', '')::uuid;
  v_tax uuid := nullif(p_rule ->> 'tax_code_id', '')::uuid;
begin
  perform private.require_permission(p_organization_id, 'banking.transactions.manage');
  if v_account is not null then
    perform private.require_money_account(p_organization_id, v_account);
  end if;
  select * into v_category from public.accounts
  where id = nullif(p_rule ->> 'category_account_id', '')::uuid and organization_id = p_organization_id and is_active;
  if not found or private.is_money_account(v_category.account_subtype, v_category.system_key) then
    raise exception 'Choose the account to categorize to (not a money account)' using errcode = 'LF005';
  end if;
  if v_contact is not null and not exists (select 1 from public.contacts where id = v_contact and organization_id = p_organization_id) then
    raise exception 'Contact not found' using errcode = 'LF005';
  end if;
  if v_tax is not null and not exists (select 1 from public.tax_codes where id = v_tax and organization_id = p_organization_id and kind = 'vat') then
    raise exception 'Choose a VAT code' using errcode = 'LF005';
  end if;

  if p_rule_id is null then
    insert into public.bank_rules (organization_id, account_id, name, priority, match_text, direction, amount_min, amount_max,
                                   category_account_id, contact_id, tax_code_id, is_active)
    values (p_organization_id, v_account, trim(p_rule ->> 'name'), coalesce((p_rule ->> 'priority')::integer, 100),
            trim(p_rule ->> 'match_text'), coalesce(nullif(p_rule ->> 'direction', ''), 'any'),
            nullif(p_rule ->> 'amount_min', '')::numeric, nullif(p_rule ->> 'amount_max', '')::numeric,
            v_category.id, v_contact, v_tax, coalesce((p_rule ->> 'is_active')::boolean, true))
    returning * into v_rule;
  else
    update public.bank_rules
    set account_id = v_account, name = trim(p_rule ->> 'name'), priority = coalesce((p_rule ->> 'priority')::integer, 100),
        match_text = trim(p_rule ->> 'match_text'), direction = coalesce(nullif(p_rule ->> 'direction', ''), 'any'),
        amount_min = nullif(p_rule ->> 'amount_min', '')::numeric, amount_max = nullif(p_rule ->> 'amount_max', '')::numeric,
        category_account_id = v_category.id, contact_id = v_contact, tax_code_id = v_tax,
        is_active = coalesce((p_rule ->> 'is_active')::boolean, true), updated_at = now(), updated_by = (select auth.uid())
    where id = p_rule_id and organization_id = p_organization_id
    returning * into v_rule;
    if not found then
      raise exception 'Rule not found' using errcode = 'LF005';
    end if;
  end if;

  perform private.refresh_rule_suggestions(p_organization_id);
  return v_rule;
end;
$$;

create function private.refresh_rule_suggestions(p_organization_id uuid)
returns void
language sql
security definer
set search_path = ''
as $$
  update public.bank_transactions t
  set rule_id = private.matching_rule(t.organization_id, t.account_id, t.description, t.amount)
  where t.organization_id = p_organization_id and t.status = 'unreviewed';
$$;

create function public.delete_bank_rule(p_rule_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_org uuid;
begin
  select organization_id into v_org from public.bank_rules where id = p_rule_id;
  if v_org is null or not private.is_member(v_org) then
    raise exception 'Rule not found' using errcode = 'LF005';
  end if;
  perform private.require_permission(v_org, 'banking.transactions.manage');
  delete from public.bank_rules where id = p_rule_id;
  perform private.refresh_rule_suggestions(v_org);
end;
$$;

-- ---------------------------------------------------------------------------
-- import_bank_transactions: statement lines parsed by the app (CSV with a column mapping, or
-- OFX). p_rows: [{ txn_date, description, reference, amount }], amount signed (+ money in).
-- A line already imported for the account is skipped: the dedupe key is date, amount,
-- description and reference, plus the line's occurrence among identical lines of the file,
-- so two identical coffees on the same day both import, and re-importing the file adds none.
-- ---------------------------------------------------------------------------

create function public.import_bank_transactions(
  p_organization_id uuid, p_account_id uuid, p_file_name text, p_format text, p_rows jsonb
)
returns public.bank_statement_imports
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_import public.bank_statement_imports;
  v_total integer;
  v_inserted integer;
  r record;
begin
  perform private.require_permission(p_organization_id, 'banking.transactions.manage');
  perform private.require_money_account(p_organization_id, p_account_id);
  if jsonb_typeof(coalesce(p_rows, 'null')) <> 'array' or jsonb_array_length(p_rows) = 0 then
    raise exception 'The file has no transactions' using errcode = 'LF005';
  end if;
  v_total := jsonb_array_length(p_rows);
  if v_total > 5000 then
    raise exception 'Import at most 5,000 lines at a time' using errcode = 'LF005';
  end if;

  for r in
    select e.ord, x.*
    from jsonb_array_elements(p_rows) with ordinality as e (value, ord)
    cross join lateral jsonb_to_record(e.value) as x (txn_date date, description text, reference text, amount numeric)
  loop
    if r.txn_date is null then
      raise exception 'Line %: the date is missing or not a date', r.ord using errcode = 'LF005';
    end if;
    if r.amount is null or r.amount = 0 or r.amount <> round(r.amount, 2) then
      raise exception 'Line %: the amount must be a non-zero number with at most two decimals', r.ord using errcode = 'LF005';
    end if;
    if nullif(trim(r.description), '') is null and nullif(trim(r.reference), '') is null then
      raise exception 'Line %: a description or reference is needed', r.ord using errcode = 'LF005';
    end if;
  end loop;

  insert into public.bank_statement_imports (organization_id, account_id, file_name, format)
  values (p_organization_id, p_account_id, left(coalesce(nullif(trim(p_file_name), ''), 'statement'), 200),
          case when p_format = 'ofx' then 'ofx' else 'csv' end)
  returning * into v_import;

  with rows as (
    select x.txn_date, regexp_replace(coalesce(nullif(trim(x.description), ''), trim(x.reference)), '\s+', ' ', 'g') as description,
           nullif(trim(x.reference), '') as reference, round(x.amount, 2) as amount, e.ord
    from jsonb_array_elements(p_rows) with ordinality as e (value, ord)
    cross join lateral jsonb_to_record(e.value) as x (txn_date date, description text, reference text, amount numeric)
  ),
  keyed as (
    select s.*,
           md5(concat_ws('|', s.txn_date, s.amount::text, lower(regexp_replace(s.description, '\s+', ' ', 'g')), coalesce(s.reference, ''),
                         row_number() over (partition by s.txn_date, s.amount, lower(regexp_replace(s.description, '\s+', ' ', 'g')), s.reference order by s.ord))) as hash
    from rows s
  ),
  inserted as (
    insert into public.bank_transactions (organization_id, account_id, import_id, txn_date, description, reference, amount, dedupe_hash, rule_id)
    select p_organization_id, p_account_id, v_import.id, k.txn_date, left(k.description, 500), left(k.reference, 100), k.amount, k.hash,
           private.matching_rule(p_organization_id, p_account_id, k.description, k.amount)
    from keyed k
    order by k.ord
    on conflict (account_id, dedupe_hash) do nothing
    returning 1
  )
  select count(*) into v_inserted from inserted;

  update public.bank_statement_imports
  set rows_imported = v_inserted, rows_skipped_duplicate = v_total - v_inserted
  where id = v_import.id
  returning * into v_import;
  return v_import;
end;
$$;

-- ---------------------------------------------------------------------------
-- Reviewing statement lines
-- ---------------------------------------------------------------------------

create function private.lock_bank_transaction(p_bank_transaction_id uuid)
returns public.bank_transactions
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_txn public.bank_transactions;
begin
  select * into v_txn from public.bank_transactions where id = p_bank_transaction_id for update;
  if not found or not private.is_member(v_txn.organization_id) then
    raise exception 'Bank transaction not found' using errcode = 'LF005';
  end if;
  perform private.require_permission(v_txn.organization_id, 'banking.transactions.manage');
  return v_txn;
end;
$$;

-- Journal lines a statement line can be matched to: on the same account, not matched yet, not
-- part of a reversed or reversing entry, within 45 days. exact = same amount.
create function public.bank_match_candidates(p_bank_transaction_id uuid)
returns table (journal_line_id uuid, entry_date date, document_id uuid, document_type public.document_type, number text,
               contact_name text, description text, amount numeric, days_apart integer, exact boolean)
language sql
stable
security invoker
set search_path = ''
as $$
  select jl.id, je.entry_date, d.id, d.document_type, d.number, c.display_name, coalesce(jl.description, je.memo),
         (jl.debit - jl.credit)::numeric(19, 4), abs(je.entry_date - t.txn_date), (jl.debit - jl.credit) = t.amount
  from public.bank_transactions t
  join public.journal_lines jl on jl.account_id = t.account_id and jl.organization_id = t.organization_id
  join public.journal_entries je on je.id = jl.journal_entry_id
  join public.documents d on d.id = je.document_id
  left join public.contacts c on c.id = coalesce(jl.contact_id, d.contact_id)
  where t.id = p_bank_transaction_id
    and je.entry_kind = 'original' and je.reversed_by_entry_id is null
    and abs(je.entry_date - t.txn_date) <= 45
    and sign(jl.debit - jl.credit) = sign(t.amount)
    and not exists (select 1 from public.bank_transaction_matches m where m.journal_line_id = jl.id)
  order by ((jl.debit - jl.credit) = t.amount) desc, abs(je.entry_date - t.txn_date), je.entry_date
  limit 50;
$$;

-- Matches a statement line to one or more journal lines whose amounts add up to it (several
-- payments deposited together, say).
create function public.match_bank_transaction(p_bank_transaction_id uuid, p_journal_line_ids uuid[])
returns public.bank_transactions
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_txn public.bank_transactions;
  v_count integer;
  v_sum numeric;
begin
  v_txn := private.lock_bank_transaction(p_bank_transaction_id);
  if v_txn.status <> 'unreviewed' then
    raise exception 'This line is already %', v_txn.status using errcode = 'LF004';
  end if;
  if coalesce(cardinality(p_journal_line_ids), 0) = 0 then
    raise exception 'Choose the transactions to match' using errcode = 'LF005';
  end if;
  select count(*), sum(jl.debit - jl.credit) into v_count, v_sum
  from public.journal_lines jl
  join public.journal_entries je on je.id = jl.journal_entry_id
  where jl.id = any (p_journal_line_ids) and jl.account_id = v_txn.account_id
    and je.entry_kind = 'original' and je.reversed_by_entry_id is null
    and not exists (select 1 from public.bank_transaction_matches m where m.journal_line_id = jl.id);
  if v_count <> cardinality(p_journal_line_ids) then
    raise exception 'Some transactions are on another account, voided or already matched' using errcode = 'LF005';
  end if;
  if v_sum <> v_txn.amount then
    raise exception 'The transactions add up to %, not %', v_sum::numeric(19, 2), v_txn.amount::numeric(19, 2) using errcode = 'LF005';
  end if;

  insert into public.bank_transaction_matches (organization_id, bank_transaction_id, journal_line_id)
  select v_txn.organization_id, v_txn.id, unnest(p_journal_line_ids);
  update public.bank_transactions
  set status = 'matched', reviewed_at = now(), reviewed_by = (select auth.uid())
  where id = v_txn.id
  returning * into v_txn;
  return v_txn;
end;
$$;

-- Records a statement line that isn't in the books yet:
--   'expense'  (money out): an expense paid from this account. p_details: { account_id,
--              contact_id, tax_code_id, description }; the amount includes any VAT.
--   'transfer' (in or out): a transfer with another money account. p_details: { account_id, description }
--   'journal'  (in or out): a journal against any other account (owner's capital, loan,
--              interest income, bank charges). p_details: { account_id, description }
-- The new document's line on this account is matched to the statement line.
create function public.categorize_bank_transaction(p_bank_transaction_id uuid, p_kind text, p_details jsonb)
returns public.bank_transactions
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_txn public.bank_transactions;
  v_doc public.documents;
  v_other uuid := nullif(p_details ->> 'account_id', '')::uuid;
  v_description text := coalesce(nullif(trim(p_details ->> 'description'), ''), null);
  v_line uuid;
begin
  v_txn := private.lock_bank_transaction(p_bank_transaction_id);
  if v_txn.status <> 'unreviewed' then
    raise exception 'This line is already %', v_txn.status using errcode = 'LF004';
  end if;
  v_description := coalesce(v_description, v_txn.description);

  if p_kind = 'expense' then
    if v_txn.amount > 0 then
      raise exception 'Money in cannot be an expense; use a journal or a transfer' using errcode = 'LF005';
    end if;
    v_doc := public.save_purchase_document(v_txn.organization_id, null, 'expense',
      jsonb_build_object('contact_id', p_details ->> 'contact_id', 'document_date', v_txn.txn_date,
                         'cash_account_id', v_txn.account_id, 'reference', left(coalesce(v_txn.reference, v_txn.description), 100),
                         'prices_include_tax', true),
      jsonb_build_array(jsonb_build_object('description', v_description, 'quantity', 1, 'unit_price', -v_txn.amount,
                                           'discount_rate', 0, 'account_id', v_other, 'tax_code_id', p_details ->> 'tax_code_id')),
      true);
    if v_doc.total <> -v_txn.amount then
      raise exception 'The expense total (%) differs from the bank amount', v_doc.total using errcode = 'LF005';
    end if;
  elsif p_kind = 'transfer' then
    v_doc := public.save_transfer(v_txn.organization_id, null, jsonb_build_object(
      'document_date', v_txn.txn_date, 'amount', abs(v_txn.amount), 'reference', left(v_txn.reference, 100), 'notes', v_description,
      'from_account_id', case when v_txn.amount < 0 then v_txn.account_id else v_other end,
      'to_account_id', case when v_txn.amount < 0 then v_other else v_txn.account_id end));
  elsif p_kind = 'journal' then
    if v_other is not null and exists (select 1 from public.accounts a where a.id = v_other
                                       and private.is_money_account(a.account_subtype, a.system_key)) then
      raise exception 'For another money account, record a transfer' using errcode = 'LF005';
    end if;
    v_doc := public.save_journal_document(v_txn.organization_id, null, 'journal', v_txn.txn_date,
      left(coalesce(v_txn.reference, v_txn.description), 100), v_description,
      jsonb_build_array(
        jsonb_build_object('account_id', v_txn.account_id, 'debit', greatest(v_txn.amount, 0), 'credit', greatest(-v_txn.amount, 0), 'description', v_description),
        jsonb_build_object('account_id', v_other, 'debit', greatest(-v_txn.amount, 0), 'credit', greatest(v_txn.amount, 0), 'description', v_description)),
      true);
  else
    raise exception 'Choose expense, transfer or journal' using errcode = 'LF005';
  end if;

  select jl.id into v_line from public.journal_lines jl
  where jl.journal_entry_id = v_doc.current_entry_id and jl.account_id = v_txn.account_id
    and (jl.debit - jl.credit) = v_txn.amount
  limit 1;
  if v_line is not null then
    insert into public.bank_transaction_matches (organization_id, bank_transaction_id, journal_line_id)
    values (v_txn.organization_id, v_txn.id, v_line);
  end if;
  update public.bank_transactions
  set status = 'categorized', document_id = v_doc.id, reviewed_at = now(), reviewed_by = (select auth.uid())
  where id = v_txn.id
  returning * into v_txn;
  return v_txn;
end;
$$;

-- Excludes a line (a duplicate or something not for the books) or puts it back for review.
create function public.exclude_bank_transaction(p_bank_transaction_id uuid, p_excluded boolean default true)
returns public.bank_transactions
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_txn public.bank_transactions;
  v_from text := case when p_excluded then 'unreviewed' else 'excluded' end;
begin
  v_txn := private.lock_bank_transaction(p_bank_transaction_id);
  if v_txn.status <> v_from then
    raise exception 'This line is %', v_txn.status using errcode = 'LF004';
  end if;
  update public.bank_transactions
  set status = case when p_excluded then 'excluded' else 'unreviewed' end,
      reviewed_at = case when p_excluded then now() end, reviewed_by = case when p_excluded then (select auth.uid()) end
  where id = v_txn.id
  returning * into v_txn;
  return v_txn;
end;
$$;

-- Undoes a match (the books stay as they are) or a categorization (the document it created is
-- voided). The line goes back to review.
create function public.undo_bank_transaction(p_bank_transaction_id uuid)
returns public.bank_transactions
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_txn public.bank_transactions;
begin
  v_txn := private.lock_bank_transaction(p_bank_transaction_id);
  if v_txn.status = 'categorized' then
    perform public.void_document(v_txn.document_id, 'Bank line uncategorized');
  elsif v_txn.status <> 'matched' then
    raise exception 'Only matched or categorized lines can be undone' using errcode = 'LF004';
  end if;
  delete from public.bank_transaction_matches where bank_transaction_id = v_txn.id;
  update public.bank_transactions
  set status = 'unreviewed', document_id = null, reviewed_at = null, reviewed_by = null,
      rule_id = private.matching_rule(organization_id, account_id, description, amount)
  where id = v_txn.id
  returning * into v_txn;
  return v_txn;
end;
$$;

-- ---------------------------------------------------------------------------
-- Reversals and banking: a journal line in a completed reconciliation can't be reversed
-- (undo the reconciliation first); reversing an entry drops its lines from matches and from
-- in-progress reconciliations, and sends the statement lines back to review.
-- ---------------------------------------------------------------------------

create function private.guard_reconciled_reversal()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.reverses_entry_id is not null and exists (
    select 1 from public.journal_lines jl
    join public.bank_reconciliation_lines rl on rl.journal_line_id = jl.id
    join public.bank_reconciliations r on r.id = rl.reconciliation_id and r.status = 'completed'
    where jl.journal_entry_id = new.reverses_entry_id
  ) then
    raise exception 'This transaction is in a completed bank reconciliation. Undo the reconciliation first.' using errcode = 'LF004';
  end if;
  return new;
end;
$$;

create trigger journal_entries_reconciled_guard
  before insert on public.journal_entries
  for each row when (new.reverses_entry_id is not null)
  execute function private.guard_reconciled_reversal();

create function private.release_reversed_bank_lines()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_txns uuid[];
begin
  delete from public.bank_reconciliation_lines rl
  using public.journal_lines jl
  where rl.journal_line_id = jl.id and jl.journal_entry_id = new.reverses_entry_id;

  with dropped as (
    delete from public.bank_transaction_matches m
    using public.journal_lines jl
    where m.journal_line_id = jl.id and jl.journal_entry_id = new.reverses_entry_id
    returning m.bank_transaction_id
  )
  select array_agg(distinct bank_transaction_id) into v_txns from dropped;

  -- Matched lines with nothing left go back to review. Categorized lines keep their document
  -- when it was edited (it has a new entry); a void sends them back in the documents trigger.
  update public.bank_transactions t
  set status = 'unreviewed', reviewed_at = null, reviewed_by = null
  where t.id = any (coalesce(v_txns, '{}')) and t.status = 'matched'
    and not exists (select 1 from public.bank_transaction_matches m where m.bank_transaction_id = t.id);
  return null;
end;
$$;

create trigger journal_entries_release_bank_lines
  after insert on public.journal_entries
  for each row when (new.reverses_entry_id is not null)
  execute function private.release_reversed_bank_lines();

create function private.release_voided_bank_documents()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  update public.bank_transactions
  set status = 'unreviewed', document_id = null, reviewed_at = null, reviewed_by = null
  where document_id = new.id and status = 'categorized';
  return null;
end;
$$;

create trigger documents_release_bank_lines
  after update of status on public.documents
  for each row when (new.status = 'void' and old.status is distinct from 'void')
  execute function private.release_voided_bank_documents();

-- A categorized expense that is edited gets a new entry: match its new line on the account.
create function private.rematch_categorized_document()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public.bank_transaction_matches (organization_id, bank_transaction_id, journal_line_id)
  select t.organization_id, t.id, jl.id
  from public.bank_transactions t
  join public.journal_lines jl on jl.journal_entry_id = new.current_entry_id and jl.account_id = t.account_id
                               and (jl.debit - jl.credit) = t.amount
  where t.document_id = new.id and t.status = 'categorized'
    and not exists (select 1 from public.bank_transaction_matches m where m.bank_transaction_id = t.id)
  limit 1;
  return null;
end;
$$;

create trigger documents_rematch_bank_lines
  after update of current_entry_id on public.documents
  for each row when (new.current_entry_id is not null and new.current_entry_id is distinct from old.current_entry_id)
  execute function private.rematch_categorized_document();

-- ---------------------------------------------------------------------------
-- Reconciliation RPCs. Balances are debit − credit (a credit card owing money is negative).
-- ---------------------------------------------------------------------------

create function private.lock_reconciliation(p_reconciliation_id uuid)
returns public.bank_reconciliations
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_rec public.bank_reconciliations;
begin
  select * into v_rec from public.bank_reconciliations where id = p_reconciliation_id for update;
  if not found or not private.is_member(v_rec.organization_id) then
    raise exception 'Reconciliation not found' using errcode = 'LF005';
  end if;
  perform private.require_permission(v_rec.organization_id, 'banking.reconciliations.manage');
  return v_rec;
end;
$$;

-- Starts reconciling an account to a statement. Opening balance = the last completed
-- statement's ending balance (0 for the first). Lines matched to statement lines dated up to
-- the end date are ticked to start with.
create function public.start_reconciliation(p_organization_id uuid, p_account_id uuid, p_statement_end_date date,
                                            p_statement_ending_balance numeric)
returns public.bank_reconciliations
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_rec public.bank_reconciliations;
  v_last public.bank_reconciliations;
begin
  perform private.require_permission(p_organization_id, 'banking.reconciliations.manage');
  perform private.require_money_account(p_organization_id, p_account_id);
  if p_statement_end_date is null or p_statement_ending_balance is null then
    raise exception 'Enter the statement end date and ending balance' using errcode = 'LF005';
  end if;
  if exists (select 1 from public.bank_reconciliations where account_id = p_account_id and status = 'in_progress') then
    raise exception 'Finish or cancel the reconciliation in progress first' using errcode = 'LF004';
  end if;
  select * into v_last from public.bank_reconciliations
  where account_id = p_account_id and status = 'completed'
  order by statement_end_date desc limit 1;
  if v_last.id is not null and p_statement_end_date <= v_last.statement_end_date then
    raise exception 'The statement must end after the last reconciled one (%)', v_last.statement_end_date using errcode = 'LF005';
  end if;

  insert into public.bank_reconciliations (organization_id, account_id, statement_end_date, opening_balance, statement_ending_balance)
  values (p_organization_id, p_account_id, p_statement_end_date, coalesce(v_last.statement_ending_balance, 0),
          round(p_statement_ending_balance, 2))
  returning * into v_rec;

  insert into public.bank_reconciliation_lines (organization_id, reconciliation_id, journal_line_id)
  select p_organization_id, v_rec.id, m.journal_line_id
  from public.bank_transaction_matches m
  join public.bank_transactions t on t.id = m.bank_transaction_id
  join public.journal_lines jl on jl.id = m.journal_line_id
  join public.journal_entries je on je.id = jl.journal_entry_id
  where t.account_id = p_account_id and t.txn_date <= p_statement_end_date and je.entry_date <= p_statement_end_date
    and not exists (select 1 from public.bank_reconciliation_lines rl where rl.journal_line_id = m.journal_line_id);
  return v_rec;
end;
$$;

-- Ticks or unticks lines of the account dated up to the statement end date.
create function public.set_reconciliation_lines(p_reconciliation_id uuid, p_journal_line_ids uuid[], p_cleared boolean)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_rec public.bank_reconciliations;
begin
  v_rec := private.lock_reconciliation(p_reconciliation_id);
  if v_rec.status <> 'in_progress' then
    raise exception 'This reconciliation is %', v_rec.status using errcode = 'LF004';
  end if;
  if p_cleared then
    if exists (
      select 1 from unnest(p_journal_line_ids) x (id)
      left join public.journal_lines jl on jl.id = x.id and jl.account_id = v_rec.account_id
      left join public.journal_entries je on je.id = jl.journal_entry_id
      where jl.id is null or je.entry_date > v_rec.statement_end_date
    ) then
      raise exception 'Only transactions of this account up to the statement date can be ticked' using errcode = 'LF005';
    end if;
    insert into public.bank_reconciliation_lines (organization_id, reconciliation_id, journal_line_id)
    select v_rec.organization_id, v_rec.id, x.id from unnest(p_journal_line_ids) x (id)
    on conflict (journal_line_id) do nothing;
  else
    delete from public.bank_reconciliation_lines
    where reconciliation_id = v_rec.id and journal_line_id = any (p_journal_line_ids);
  end if;
end;
$$;

create function private.reconciliation_cleared(p_reconciliation_id uuid)
returns numeric
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce(sum(jl.debit - jl.credit), 0)
  from public.bank_reconciliation_lines rl
  join public.journal_lines jl on jl.id = rl.journal_line_id
  where rl.reconciliation_id = p_reconciliation_id;
$$;

-- Completes when opening balance + ticked lines = statement ending balance.
create function public.complete_reconciliation(p_reconciliation_id uuid)
returns public.bank_reconciliations
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_rec public.bank_reconciliations;
  v_cleared numeric;
begin
  v_rec := private.lock_reconciliation(p_reconciliation_id);
  if v_rec.status <> 'in_progress' then
    raise exception 'This reconciliation is %', v_rec.status using errcode = 'LF004';
  end if;
  v_cleared := v_rec.opening_balance + private.reconciliation_cleared(v_rec.id);
  if v_cleared <> v_rec.statement_ending_balance then
    raise exception 'The ticked transactions leave a difference of %', (v_rec.statement_ending_balance - v_cleared)::numeric(19, 2)
      using errcode = 'LF005';
  end if;
  update public.bank_reconciliations
  set status = 'completed', cleared_balance = v_cleared, completed_at = now(), completed_by = (select auth.uid()),
      updated_at = now(), updated_by = (select auth.uid())
  where id = v_rec.id
  returning * into v_rec;
  return v_rec;
end;
$$;

-- Cancels a reconciliation in progress, or undoes the account's latest completed one. Its
-- lines become unticked; the record stays as 'undone' for the audit trail.
create function public.undo_reconciliation(p_reconciliation_id uuid)
returns public.bank_reconciliations
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_rec public.bank_reconciliations;
begin
  v_rec := private.lock_reconciliation(p_reconciliation_id);
  if v_rec.status = 'undone' then
    raise exception 'This reconciliation was already undone' using errcode = 'LF004';
  end if;
  if v_rec.status = 'completed' and exists (
    select 1 from public.bank_reconciliations
    where account_id = v_rec.account_id and status in ('completed', 'in_progress') and statement_end_date > v_rec.statement_end_date
  ) then
    raise exception 'Undo the later reconciliations of this account first' using errcode = 'LF004';
  end if;
  delete from public.bank_reconciliation_lines where reconciliation_id = v_rec.id;
  update public.bank_reconciliations
  set status = 'undone', completed_at = null, updated_at = now(), updated_by = (select auth.uid())
  where id = v_rec.id
  returning * into v_rec;
  return v_rec;
end;
$$;

-- ---------------------------------------------------------------------------
-- Read functions (security invoker)
-- ---------------------------------------------------------------------------

-- Money accounts with their book balance, statement lines to review and last reconciliation.
create function public.bank_accounts_overview(p_organization_id uuid)
returns table (account_id uuid, code text, name text, account_subtype public.account_subtype, is_active boolean,
               institution text, account_number_last4 text, book_balance numeric, to_review bigint,
               last_statement_date date, last_reconciled_date date, last_reconciled_balance numeric)
language sql
stable
security invoker
set search_path = ''
as $$
  select a.id, a.code, a.name, a.account_subtype, a.is_active, b.institution, b.account_number_last4,
         coalesce((select sum(jl.debit - jl.credit) from public.journal_lines jl where jl.account_id = a.id), 0)::numeric(19, 4),
         (select count(*) from public.bank_transactions t where t.account_id = a.id and t.status = 'unreviewed'),
         (select max(t.txn_date) from public.bank_transactions t where t.account_id = a.id),
         r.statement_end_date, r.statement_ending_balance
  from public.accounts a
  left join public.bank_accounts b on b.account_id = a.id
  left join lateral (
    select statement_end_date, statement_ending_balance from public.bank_reconciliations
    where account_id = a.id and status = 'completed' order by statement_end_date desc limit 1
  ) r on true
  where a.organization_id = p_organization_id and private.is_money_account(a.account_subtype, a.system_key)
  order by a.is_active desc, a.code;
$$;

-- Lines of a money account with their banking state, for the register.
create function public.bank_register(p_organization_id uuid, p_account_id uuid, p_from date, p_to date)
returns table (journal_line_id uuid, entry_kind public.entry_kind, entry_date date, posted_at timestamptz, document_id uuid,
               document_type public.document_type, number text, contact_name text, description text, debit numeric,
               credit numeric, is_matched boolean, is_reconciled boolean)
language sql
stable
security invoker
set search_path = ''
as $$
  select l.journal_line_id, l.entry_kind, l.entry_date, l.posted_at, l.document_id, l.document_type, l.number, l.contact_name,
         l.description, l.debit, l.credit,
         exists (select 1 from public.bank_transaction_matches m where m.journal_line_id = l.journal_line_id),
         exists (select 1 from public.bank_reconciliation_lines rl
                 join public.bank_reconciliations r on r.id = rl.reconciliation_id and r.status = 'completed'
                 where rl.journal_line_id = l.journal_line_id)
  from public.ledger_lines(p_organization_id, p_from, p_to, p_account_id) l;
$$;

-- Lines to tick for a reconciliation: every line of the account up to the statement date that
-- no other reconciliation has cleared, with whether this one has it ticked.
create function public.reconciliation_lines(p_reconciliation_id uuid)
returns table (journal_line_id uuid, entry_date date, document_id uuid, document_type public.document_type, number text,
               contact_name text, description text, amount numeric, cleared boolean, statement_matched boolean)
language sql
stable
security invoker
set search_path = ''
as $$
  select jl.id, je.entry_date, d.id, d.document_type, d.number, c.display_name, coalesce(jl.description, je.memo),
         (jl.debit - jl.credit)::numeric(19, 4), rl.reconciliation_id is not null,
         exists (select 1 from public.bank_transaction_matches m where m.journal_line_id = jl.id)
  from public.bank_reconciliations r
  join public.journal_lines jl on jl.account_id = r.account_id
  join public.journal_entries je on je.id = jl.journal_entry_id
  join public.documents d on d.id = je.document_id
  left join public.contacts c on c.id = coalesce(jl.contact_id, d.contact_id)
  left join public.bank_reconciliation_lines rl on rl.journal_line_id = jl.id
  where r.id = p_reconciliation_id
    and je.entry_date <= r.statement_end_date
    and (rl.reconciliation_id is null or rl.reconciliation_id = r.id)
  order by je.entry_date, je.posted_at, jl.line_no;
$$;

revoke execute on function
  public.save_bank_account(uuid, uuid, jsonb),
  public.save_transfer(uuid, uuid, jsonb),
  public.save_bank_rule(uuid, uuid, jsonb),
  public.delete_bank_rule(uuid),
  public.import_bank_transactions(uuid, uuid, text, text, jsonb),
  public.bank_match_candidates(uuid),
  public.match_bank_transaction(uuid, uuid[]),
  public.categorize_bank_transaction(uuid, text, jsonb),
  public.exclude_bank_transaction(uuid, boolean),
  public.undo_bank_transaction(uuid),
  public.start_reconciliation(uuid, uuid, date, numeric),
  public.set_reconciliation_lines(uuid, uuid[], boolean),
  public.complete_reconciliation(uuid),
  public.undo_reconciliation(uuid),
  public.bank_accounts_overview(uuid),
  public.bank_register(uuid, uuid, date, date),
  public.reconciliation_lines(uuid)
from public, anon;
grant execute on function
  public.save_bank_account(uuid, uuid, jsonb),
  public.save_transfer(uuid, uuid, jsonb),
  public.save_bank_rule(uuid, uuid, jsonb),
  public.delete_bank_rule(uuid),
  public.import_bank_transactions(uuid, uuid, text, text, jsonb),
  public.bank_match_candidates(uuid),
  public.match_bank_transaction(uuid, uuid[]),
  public.categorize_bank_transaction(uuid, text, jsonb),
  public.exclude_bank_transaction(uuid, boolean),
  public.undo_bank_transaction(uuid),
  public.start_reconciliation(uuid, uuid, date, numeric),
  public.set_reconciliation_lines(uuid, uuid[], boolean),
  public.complete_reconciliation(uuid),
  public.undo_reconciliation(uuid),
  public.bank_accounts_overview(uuid),
  public.bank_register(uuid, uuid, date, date),
  public.reconciliation_lines(uuid)
to authenticated;
