-- Ledger core: chart of accounts, payment terms, tax profiles and codes, numbering,
-- documents (supertype), journal entries/lines, and the invariants that protect them:
-- balance (ADR-0001), immutability (ADR-0006), lock date, tenant-consistent FKs (ADR-0002).
--
-- Error codes raised by this schema (the app maps them to messages):
--   LF001 lock date   LF002 unbalanced entry   LF003 immutable record
--   LF004 invalid state transition   LF005 validation

-- ---------------------------------------------------------------------------
-- Chart of accounts
-- ---------------------------------------------------------------------------

create function private.subtype_account_type(p_subtype public.account_subtype)
returns public.account_type
language sql
immutable
set search_path = ''
as $$
  select case
    when p_subtype in ('cash', 'bank', 'e_wallet', 'accounts_receivable', 'other_current_asset', 'input_tax',
                       'withholding_receivable', 'inventory', 'fixed_asset', 'accumulated_depreciation', 'other_asset')
      then 'asset'
    when p_subtype in ('accounts_payable', 'credit_card', 'other_current_liability', 'output_tax', 'tax_payable',
                       'long_term_liability')
      then 'liability'
    when p_subtype in ('equity', 'retained_earnings', 'opening_balance_equity') then 'equity'
    when p_subtype in ('income', 'other_income') then 'income'
    else 'expense'
  end::public.account_type;
$$;

create table public.accounts (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations (id) on delete cascade,
  code text not null check (code ~ '^[A-Za-z0-9.-]{1,20}$'),
  name text not null check (length(trim(name)) > 0),
  account_type public.account_type not null,
  account_subtype public.account_subtype not null,
  parent_id uuid,
  system_key text,
  description text,
  currency_code text references public.currencies (code),
  is_active boolean not null default true,
  allow_manual_posting boolean not null default true,
  created_at timestamptz not null default now(),
  created_by uuid default auth.uid(),
  updated_at timestamptz not null default now(),
  updated_by uuid,
  unique (id, organization_id),
  unique (organization_id, code),
  unique (organization_id, system_key),
  foreign key (parent_id, organization_id) references public.accounts (id, organization_id),
  check (account_type = private.subtype_account_type(account_subtype)),
  check (parent_id is null or parent_id <> id)
);
create index accounts_parent_idx on public.accounts (parent_id, organization_id);

create table public.payment_terms (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations (id) on delete cascade,
  name text not null,
  kind text not null check (kind in ('due_on_receipt', 'net_days', 'end_of_month')),
  days integer not null default 0 check (days >= 0),
  is_default boolean not null default false,
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  unique (id, organization_id),
  unique (organization_id, name)
);
create unique index payment_terms_one_default_idx on public.payment_terms (organization_id) where is_default;

-- ---------------------------------------------------------------------------
-- Tax profile history (ADR-0004) and tax codes
-- ---------------------------------------------------------------------------

create table public.tax_profiles (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations (id) on delete cascade,
  branch_id uuid,
  effective_during daterange not null,
  country_code text not null references public.tax_jurisdictions (country_code),
  tin text check (tin is null or tin ~ '^\d{3}-?\d{3}-?\d{3}$'),
  branch_code text not null default '000' check (branch_code ~ '^\d{3,5}$'),
  registered_name text not null,
  business_style text,
  registered_address jsonb not null default '{}',
  registration_type public.registration_type not null,
  vat_rate numeric(9, 6) check (vat_rate is null or (vat_rate > 0 and vat_rate < 1)),
  percentage_tax_enabled boolean not null default false,
  percentage_tax_rate numeric(9, 6) check (percentage_tax_rate is null or (percentage_tax_rate > 0 and percentage_tax_rate < 1)),
  percentage_tax_basis text not null default 'accrual' check (percentage_tax_basis in ('accrual', 'collection')),
  cas_permit_no text,
  invoice_wording_overrides jsonb not null default '{}',
  created_at timestamptz not null default now(),
  created_by uuid default auth.uid(),
  updated_at timestamptz not null default now(),
  updated_by uuid,
  unique (id, organization_id),
  foreign key (branch_id, organization_id) references public.branches (id, organization_id),
  check (lower(effective_during) is not null and not isempty(effective_during)),
  check (registration_type <> 'vat_registered' or vat_rate is not null),
  check (registration_type <> 'vat_registered' or not percentage_tax_enabled),
  check (not percentage_tax_enabled or percentage_tax_rate is not null),
  exclude using gist (
    organization_id with =,
    (coalesce(branch_id, '00000000-0000-0000-0000-000000000000'::uuid)) with =,
    effective_during with &&
  )
);

create table public.tax_codes (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations (id) on delete cascade,
  template_id uuid references public.tax_code_templates (id),
  kind public.tax_kind not null,
  code text not null,
  atc_code text,
  description text not null,
  rate numeric(9, 6) not null check (rate >= 0 and rate < 1),
  direction text not null check (direction in ('sales', 'purchase', 'both')),
  vat_treatment public.vat_treatment,
  payee_type text check (payee_type in ('individual', 'corporation')),
  sales_account_id uuid,
  purchase_account_id uuid,
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  updated_by uuid,
  unique (id, organization_id),
  unique (organization_id, code),
  foreign key (sales_account_id, organization_id) references public.accounts (id, organization_id),
  foreign key (purchase_account_id, organization_id) references public.accounts (id, organization_id)
);

-- ---------------------------------------------------------------------------
-- Numbering (ADR-0007)
-- ---------------------------------------------------------------------------

create table public.document_sequences (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations (id) on delete cascade,
  branch_id uuid,
  document_type public.document_type not null,
  prefix text not null check (length(prefix) <= 20),
  padding smallint not null default 5 check (padding between 1 and 12),
  next_value bigint not null default 1 check (next_value >= 1),
  updated_at timestamptz not null default now(),
  updated_by uuid,
  unique (id, organization_id),
  unique nulls not distinct (organization_id, branch_id, document_type),
  foreign key (branch_id, organization_id) references public.branches (id, organization_id)
);

-- ---------------------------------------------------------------------------
-- Documents (ADR-0003). Phase 1 columns; sales/purchase columns arrive in Phase 2.
-- ---------------------------------------------------------------------------

create table public.documents (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations (id) on delete cascade,
  document_type public.document_type not null,
  status public.document_status not null default 'draft',
  number text,
  reference text,
  document_date date not null,
  branch_id uuid,
  tax_profile_id uuid,
  currency_code text not null references public.currencies (code),
  exchange_rate numeric(19, 10) not null default 1 check (exchange_rate > 0),
  total numeric(19, 4) not null default 0,
  notes text,
  is_opening boolean not null default false,
  current_entry_id uuid,
  posted_at timestamptz,
  posted_by uuid,
  voided_at timestamptz,
  voided_by uuid,
  void_reason text,
  created_at timestamptz not null default now(),
  created_by uuid default auth.uid(),
  updated_at timestamptz not null default now(),
  updated_by uuid,
  unique (id, organization_id),
  unique (organization_id, document_type, number),
  foreign key (branch_id, organization_id) references public.branches (id, organization_id),
  foreign key (tax_profile_id, organization_id) references public.tax_profiles (id, organization_id),
  check (status = 'draft' or number is not null),
  check ((status = 'void') = (voided_at is not null))
);
create index documents_list_idx on public.documents (organization_id, document_type, document_date desc);
create index documents_number_trgm_idx on public.documents using gin (number extensions.gin_trgm_ops);

create table public.document_lines (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null,
  document_id uuid not null,
  line_no smallint not null check (line_no > 0),
  account_id uuid,
  description text,
  debit numeric(19, 4) not null default 0 check (debit >= 0),
  credit numeric(19, 4) not null default 0 check (credit >= 0),
  tax_code_id uuid,
  branch_id uuid,
  unique (id, organization_id),
  unique (document_id, line_no),
  foreign key (document_id, organization_id) references public.documents (id, organization_id) on delete cascade,
  foreign key (account_id, organization_id) references public.accounts (id, organization_id),
  foreign key (tax_code_id, organization_id) references public.tax_codes (id, organization_id),
  foreign key (branch_id, organization_id) references public.branches (id, organization_id)
);
create index document_lines_account_idx on public.document_lines (account_id, organization_id);

-- ---------------------------------------------------------------------------
-- Journal (ADR-0001, ADR-0006, ADR-0008)
-- ---------------------------------------------------------------------------

create table public.journal_entries (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations (id),
  document_id uuid not null,
  entry_kind public.entry_kind not null default 'original',
  entry_date date not null,
  currency_code text not null references public.currencies (code),
  exchange_rate numeric(19, 10) not null default 1 check (exchange_rate > 0),
  reverses_entry_id uuid unique,
  reversed_by_entry_id uuid unique,
  memo text,
  posted_at timestamptz not null default now(),
  posted_by uuid default auth.uid(),
  unique (id, organization_id),
  foreign key (document_id, organization_id) references public.documents (id, organization_id),
  foreign key (reverses_entry_id, organization_id) references public.journal_entries (id, organization_id),
  foreign key (reversed_by_entry_id, organization_id) references public.journal_entries (id, organization_id),
  check ((entry_kind = 'reversal') = (reverses_entry_id is not null))
);
create index journal_entries_document_idx on public.journal_entries (document_id, organization_id);
create index journal_entries_date_idx on public.journal_entries (organization_id, entry_date);

create table public.journal_lines (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null,
  journal_entry_id uuid not null,
  line_no smallint not null check (line_no > 0),
  account_id uuid not null,
  debit numeric(19, 4) not null default 0 check (debit >= 0),
  credit numeric(19, 4) not null default 0 check (credit >= 0),
  fc_debit numeric(19, 4) not null default 0 check (fc_debit >= 0),
  fc_credit numeric(19, 4) not null default 0 check (fc_credit >= 0),
  description text,
  tax_code_id uuid,
  document_line_id uuid,
  branch_id uuid,
  unique (id, organization_id),
  unique (journal_entry_id, line_no),
  foreign key (journal_entry_id, organization_id) references public.journal_entries (id, organization_id),
  foreign key (account_id, organization_id) references public.accounts (id, organization_id),
  foreign key (tax_code_id, organization_id) references public.tax_codes (id, organization_id),
  foreign key (document_line_id, organization_id) references public.document_lines (id, organization_id) on delete set null (document_line_id),
  foreign key (branch_id, organization_id) references public.branches (id, organization_id),
  check ((debit = 0) <> (credit = 0)),
  check (fc_debit = 0 or fc_credit = 0)
);
create index journal_lines_entry_idx on public.journal_lines (journal_entry_id, organization_id);
create index journal_lines_account_idx on public.journal_lines (organization_id, account_id);

alter table public.documents
  add constraint documents_current_entry_fk
  foreign key (current_entry_id, organization_id) references public.journal_entries (id, organization_id);

-- ---------------------------------------------------------------------------
-- Invariant triggers
-- ---------------------------------------------------------------------------

-- Balance: checked at commit (deferred) so an RPC can insert lines one by one.
create function private.assert_entry_balanced(p_entry_id uuid)
returns void
language plpgsql
set search_path = ''
as $$
declare
  v_count integer;
  v_debit numeric;
  v_credit numeric;
  v_fc_debit numeric;
  v_fc_credit numeric;
begin
  if not exists (select 1 from public.journal_entries where id = p_entry_id) then
    return;
  end if;
  select count(*), coalesce(sum(debit), 0), coalesce(sum(credit), 0),
         coalesce(sum(fc_debit), 0), coalesce(sum(fc_credit), 0)
    into v_count, v_debit, v_credit, v_fc_debit, v_fc_credit
  from public.journal_lines where journal_entry_id = p_entry_id;

  if v_count < 2 then
    raise exception 'Journal entry % needs at least two lines', p_entry_id using errcode = 'LF002';
  end if;
  if v_debit <> v_credit then
    raise exception 'Journal entry % is not balanced: debits %, credits %', p_entry_id, v_debit, v_credit
      using errcode = 'LF002';
  end if;
  if v_fc_debit <> v_fc_credit then
    raise exception 'Journal entry % is not balanced in document currency: debits %, credits %',
      p_entry_id, v_fc_debit, v_fc_credit using errcode = 'LF002';
  end if;
end;
$$;

create function private.journal_lines_balanced()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  perform private.assert_entry_balanced(coalesce(new.journal_entry_id, old.journal_entry_id));
  return null;
end;
$$;

create function private.journal_entries_balanced()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  perform private.assert_entry_balanced(new.id);
  return null;
end;
$$;

create constraint trigger journal_lines_balanced
  after insert or update or delete on public.journal_lines
  deferrable initially deferred
  for each row execute function private.journal_lines_balanced();

-- Catches entries inserted without any lines.
create constraint trigger journal_entries_balanced
  after insert on public.journal_entries
  deferrable initially deferred
  for each row execute function private.journal_entries_balanced();

-- Immutability: posted entries never change, except linking the reversal once.
create function private.journal_entries_immutable()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if tg_op = 'DELETE' then
    raise exception 'Posted journal entries cannot be deleted; void the document instead' using errcode = 'LF003';
  end if;
  if old.reversed_by_entry_id is null and new.reversed_by_entry_id is not null
     and (to_jsonb(new) - 'reversed_by_entry_id') = (to_jsonb(old) - 'reversed_by_entry_id') then
    return new;
  end if;
  raise exception 'Posted journal entries cannot be changed' using errcode = 'LF003';
end;
$$;

create trigger journal_entries_immutable
  before update or delete on public.journal_entries
  for each row execute function private.journal_entries_immutable();

create function private.journal_lines_immutable()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  -- The only allowed change: the FK action clearing the soft link when the source
  -- document line is replaced by an edit.
  if tg_op = 'UPDATE' and old.document_line_id is not null and new.document_line_id is null
     and (to_jsonb(new) - 'document_line_id') = (to_jsonb(old) - 'document_line_id') then
    return new;
  end if;
  raise exception 'Posted journal lines cannot be changed or deleted' using errcode = 'LF003';
end;
$$;

create trigger journal_lines_immutable
  before update or delete on public.journal_lines
  for each row execute function private.journal_lines_immutable();

-- Lines must use an active account.
create function private.journal_lines_account_active()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if not exists (select 1 from public.accounts a where a.id = new.account_id and a.is_active) then
    raise exception 'Account % is archived and cannot be posted to', new.account_id using errcode = 'LF005';
  end if;
  return new;
end;
$$;

create trigger journal_lines_account_active
  before insert on public.journal_lines
  for each row execute function private.journal_lines_account_active();

-- Lock date on journal entries.
create function private.enforce_lock_date_entry()
returns trigger
language plpgsql
set search_path = ''
as $$
declare
  v_lock date;
begin
  select lock_date into v_lock from public.organizations where id = new.organization_id;
  if v_lock is not null and new.entry_date <= v_lock then
    raise exception 'Transactions dated on or before the lock date (%) cannot be created or changed', v_lock
      using errcode = 'LF001';
  end if;
  return new;
end;
$$;

create trigger journal_entries_lock_date
  before insert on public.journal_entries
  for each row execute function private.enforce_lock_date_entry();

-- Lock date on documents. A locked document may still have its settlement cache
-- (status between open/partially_paid/paid) updated by a payment dated after the lock date.
create function private.enforce_lock_date_document()
returns trigger
language plpgsql
set search_path = ''
as $$
declare
  v_lock date;
  v_org uuid := coalesce(new.organization_id, old.organization_id);
  v_changed text[];
begin
  select lock_date into v_lock from public.organizations where id = v_org;
  if v_lock is null then
    return coalesce(new, old);
  end if;

  if tg_op = 'INSERT' and new.document_date <= v_lock then
    raise exception 'Transactions dated on or before the lock date (%) cannot be created or changed', v_lock
      using errcode = 'LF001';
  end if;

  -- Drafts have no ledger effect: an old draft can still be edited to a date after the
  -- lock date, or deleted.
  if tg_op = 'UPDATE' and old.status = 'draft' and new.status = 'draft' and new.document_date > v_lock then
    return new;
  end if;
  if tg_op = 'DELETE' and old.status = 'draft' then
    return old;
  end if;

  if tg_op = 'UPDATE' and (old.document_date <= v_lock or new.document_date <= v_lock) then
    v_changed := private.changed_columns(to_jsonb(old), to_jsonb(new));
    if not (v_changed <@ array['status', 'updated_at', 'updated_by']
            and new.status in ('open', 'partially_paid', 'paid')) then
      raise exception 'Transactions dated on or before the lock date (%) cannot be created or changed', v_lock
        using errcode = 'LF001';
    end if;
  end if;

  if tg_op = 'DELETE' and old.document_date <= v_lock then
    raise exception 'Transactions dated on or before the lock date (%) cannot be created or changed', v_lock
      using errcode = 'LF001';
  end if;

  return coalesce(new, old);
end;
$$;

create trigger documents_lock_date
  before insert or update or delete on public.documents
  for each row execute function private.enforce_lock_date_document();

-- Posted documents can't be deleted (drafts can).
create function private.documents_no_delete_posted()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if old.status <> 'draft' then
    raise exception 'Only draft documents can be deleted; void it instead' using errcode = 'LF003';
  end if;
  return old;
end;
$$;

create trigger documents_no_delete_posted
  before delete on public.documents
  for each row execute function private.documents_no_delete_posted();

-- Organization guards: lock date needs its own permission; base currency, country and
-- books start date are fixed once anything is posted.
create function private.organizations_guard()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if new.lock_date is distinct from old.lock_date and (select auth.uid()) is not null
     and not private.has_permission(old.id, 'settings.lock_date.manage') then
    raise exception 'Missing permission settings.lock_date.manage' using errcode = '42501';
  end if;
  if (new.base_currency <> old.base_currency or new.country_code <> old.country_code
      or new.books_start_date <> old.books_start_date)
     and exists (select 1 from public.journal_entries je where je.organization_id = old.id) then
    raise exception 'Base currency, country and books start date cannot change after transactions are posted'
      using errcode = 'LF005';
  end if;
  return new;
end;
$$;

create trigger organizations_guard before update on public.organizations
  for each row execute function private.organizations_guard();

-- Account guards: system accounts stay active and keep their type; parents share the type;
-- type can't change once the account has postings.
create function private.accounts_guard()
returns trigger
language plpgsql
set search_path = ''
as $$
declare
  v_parent_type public.account_type;
begin
  if tg_op = 'DELETE' then
    if old.system_key is not null then
      raise exception 'System account % cannot be deleted', old.code using errcode = 'LF005';
    end if;
    return old;
  end if;

  if new.parent_id is not null then
    select account_type into v_parent_type from public.accounts where id = new.parent_id;
    if v_parent_type <> new.account_type then
      raise exception 'A sub-account must have the same type as its parent' using errcode = 'LF005';
    end if;
  end if;

  if tg_op = 'UPDATE' then
    if old.system_key is not null and (
      new.system_key is distinct from old.system_key or not new.is_active
      or new.account_subtype <> old.account_subtype
    ) then
      raise exception 'System account % must stay active and keep its type', old.code using errcode = 'LF005';
    end if;
    if new.account_subtype <> old.account_subtype
       and private.subtype_account_type(new.account_subtype) <> old.account_type
       and exists (select 1 from public.journal_lines jl where jl.account_id = old.id) then
      raise exception 'Account type cannot change after the account has transactions' using errcode = 'LF005';
    end if;
  end if;
  return new;
end;
$$;

create trigger accounts_guard before insert or update or delete on public.accounts
  for each row execute function private.accounts_guard();

create trigger accounts_set_updated before update on public.accounts
  for each row execute function private.set_updated();
create trigger tax_profiles_set_updated before update on public.tax_profiles
  for each row execute function private.set_updated();
create trigger tax_codes_set_updated before update on public.tax_codes
  for each row execute function private.set_updated();
create trigger document_sequences_set_updated before update on public.document_sequences
  for each row execute function private.set_updated();
create trigger documents_set_updated before update on public.documents
  for each row execute function private.set_updated();

-- Tax codes keep their identity; only description, rate, accounts and active flag change.
create function private.tax_codes_guard()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if new.kind <> old.kind or new.code <> old.code or new.organization_id <> old.organization_id then
    raise exception 'Tax code kind and code cannot change' using errcode = 'LF005';
  end if;
  return new;
end;
$$;

create trigger tax_codes_guard before update on public.tax_codes
  for each row execute function private.tax_codes_guard();

-- ---------------------------------------------------------------------------
-- Balances (ledger-derived). security_invoker so RLS of the caller applies.
-- ---------------------------------------------------------------------------

create view public.account_balances
with (security_invoker = true)
as
select
  a.organization_id,
  a.id as account_id,
  coalesce(sum(jl.debit), 0)::numeric(19, 4) as total_debit,
  coalesce(sum(jl.credit), 0)::numeric(19, 4) as total_credit,
  (coalesce(sum(jl.debit), 0) - coalesce(sum(jl.credit), 0))::numeric(19, 4) as balance
from public.accounts a
left join public.journal_lines jl on jl.account_id = a.id and jl.organization_id = a.organization_id
group by a.organization_id, a.id;

-- ---------------------------------------------------------------------------
-- RLS
-- ---------------------------------------------------------------------------

alter table public.accounts enable row level security;
alter table public.payment_terms enable row level security;
alter table public.tax_profiles enable row level security;
alter table public.tax_codes enable row level security;
alter table public.document_sequences enable row level security;
alter table public.documents enable row level security;
alter table public.document_lines enable row level security;
alter table public.journal_entries enable row level security;
alter table public.journal_lines enable row level security;

create policy accounts_select on public.accounts for select to authenticated
  using (organization_id in (select private.user_org_ids()));
create policy accounts_insert on public.accounts for insert to authenticated
  with check (organization_id in (select private.user_org_ids_with('accountant.accounts.manage')));
create policy accounts_update on public.accounts for update to authenticated
  using (organization_id in (select private.user_org_ids_with('accountant.accounts.manage')))
  with check (organization_id in (select private.user_org_ids_with('accountant.accounts.manage')));
create policy accounts_delete on public.accounts for delete to authenticated
  using (organization_id in (select private.user_org_ids_with('accountant.accounts.manage')));

create policy payment_terms_select on public.payment_terms for select to authenticated
  using (organization_id in (select private.user_org_ids()));
create policy payment_terms_insert on public.payment_terms for insert to authenticated
  with check (organization_id in (select private.user_org_ids_with('settings.organization.manage')));
create policy payment_terms_update on public.payment_terms for update to authenticated
  using (organization_id in (select private.user_org_ids_with('settings.organization.manage')))
  with check (organization_id in (select private.user_org_ids_with('settings.organization.manage')));

-- Tax profiles change only through update_tax_profile() / change_tax_registration().
create policy tax_profiles_select on public.tax_profiles for select to authenticated
  using (organization_id in (select private.user_org_ids()));

create policy tax_codes_select on public.tax_codes for select to authenticated
  using (organization_id in (select private.user_org_ids()));
create policy tax_codes_insert on public.tax_codes for insert to authenticated
  with check (organization_id in (select private.user_org_ids_with('settings.tax.manage')));
create policy tax_codes_update on public.tax_codes for update to authenticated
  using (organization_id in (select private.user_org_ids_with('settings.tax.manage')))
  with check (organization_id in (select private.user_org_ids_with('settings.tax.manage')));

create policy document_sequences_select on public.document_sequences for select to authenticated
  using (organization_id in (select private.user_org_ids()));
create policy document_sequences_update on public.document_sequences for update to authenticated
  using (organization_id in (select private.user_org_ids_with('settings.numbering.manage')))
  with check (organization_id in (select private.user_org_ids_with('settings.numbering.manage')));

-- Documents and the ledger are read-only to clients: all writes go through RPCs.
create policy documents_select on public.documents for select to authenticated
  using (organization_id in (select private.user_org_ids()));
create policy document_lines_select on public.document_lines for select to authenticated
  using (organization_id in (select private.user_org_ids()));
create policy journal_entries_select on public.journal_entries for select to authenticated
  using (organization_id in (select private.user_org_ids()));
create policy journal_lines_select on public.journal_lines for select to authenticated
  using (organization_id in (select private.user_org_ids()));

revoke insert, update, delete, truncate on public.documents, public.document_lines,
  public.journal_entries, public.journal_lines, public.tax_profiles from authenticated;

select private.enable_audit('public.accounts');
select private.enable_audit('public.payment_terms');
select private.enable_audit('public.tax_profiles');
select private.enable_audit('public.tax_codes');
-- Sequences: audit manual changes, not the +1 increment of every posted document.
create trigger audit_row after insert or delete on public.document_sequences
  for each row execute function private.audit_row('id');
create trigger audit_row_manual_update after update on public.document_sequences
  for each row
  when (old.prefix is distinct from new.prefix or old.padding is distinct from new.padding
        or new.next_value <> old.next_value + 1)
  execute function private.audit_row('id');
select private.enable_audit('public.documents');
select private.enable_audit('public.document_lines');
select private.enable_audit('public.journal_entries');
