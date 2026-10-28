-- Tenancy: profiles, organizations, settings, branches, roles, members, invitations, and the
-- RLS helper functions every other table's policies use (ADR-0002, ADR-0012).

-- ---------------------------------------------------------------------------
-- Profiles (1:1 with auth.users)
-- ---------------------------------------------------------------------------

create table public.profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  email text not null,
  full_name text,
  avatar_path text,
  last_organization_id uuid,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  updated_by uuid
);

create function private.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public.profiles (id, email, full_name)
  values (new.id, coalesce(new.email, ''), nullif(new.raw_user_meta_data ->> 'full_name', ''))
  on conflict (id) do nothing;
  return new;
end;
$$;

create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function private.handle_new_user();

create trigger profiles_set_updated before update on public.profiles
  for each row execute function private.set_updated();

-- ---------------------------------------------------------------------------
-- Organizations
-- ---------------------------------------------------------------------------

create table public.organizations (
  id uuid primary key default gen_random_uuid(),
  slug text not null unique check (slug ~ '^[a-z0-9](-?[a-z0-9])*$' and length(slug) between 3 and 48),
  name text not null check (length(trim(name)) > 0),
  country_code text not null default 'PH' references public.tax_jurisdictions (country_code),
  base_currency text not null default 'PHP' references public.currencies (code),
  fiscal_year_start_month smallint not null default 1 check (fiscal_year_start_month between 1 and 12),
  timezone text not null default 'Asia/Manila',
  books_start_date date not null,
  lock_date date,
  logo_path text,
  created_at timestamptz not null default now(),
  created_by uuid default auth.uid(),
  updated_at timestamptz not null default now(),
  updated_by uuid
);

alter table public.profiles
  add constraint profiles_last_organization_fk
  foreign key (last_organization_id) references public.organizations (id) on delete set null;

create table public.organization_settings (
  organization_id uuid primary key references public.organizations (id) on delete cascade,
  prices_include_tax_default boolean not null default false,
  withholding_enabled boolean not null default false,
  ewt_recognition text not null default 'on_bill' check (ewt_recognition in ('on_bill', 'on_payment')),
  rounding_mode text not null default 'per_line' check (rounding_mode in ('per_line', 'per_document')),
  invoice_template jsonb not null default '{}',
  updated_at timestamptz not null default now(),
  updated_by uuid
);

create table public.branches (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations (id) on delete cascade,
  branch_code text not null check (branch_code ~ '^\d{3,5}$'),
  name text not null,
  registered_address jsonb not null default '{}',
  is_head_office boolean not null default false,
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  created_by uuid default auth.uid(),
  updated_at timestamptz not null default now(),
  updated_by uuid,
  unique (id, organization_id),
  unique (organization_id, branch_code)
);
create unique index branches_one_head_office_idx on public.branches (organization_id) where is_head_office;

-- ---------------------------------------------------------------------------
-- Roles and membership
-- ---------------------------------------------------------------------------

create table public.roles (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations (id) on delete cascade,
  name text not null,
  system_key text check (system_key in ('admin', 'accountant', 'staff', 'read_only')),
  description text,
  created_at timestamptz not null default now(),
  unique (id, organization_id),
  unique (organization_id, name),
  unique (organization_id, system_key)
);

create table public.role_permissions (
  role_id uuid not null,
  organization_id uuid not null,
  permission_key text not null references public.permissions (key) on delete cascade,
  primary key (role_id, permission_key),
  foreign key (role_id, organization_id) references public.roles (id, organization_id) on delete cascade
);
create index role_permissions_org_idx on public.role_permissions (organization_id);

create table public.organization_members (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations (id) on delete cascade,
  user_id uuid not null references auth.users (id) on delete cascade,
  role_id uuid not null,
  status public.member_status not null default 'active',
  joined_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  updated_by uuid,
  unique (id, organization_id),
  unique (organization_id, user_id),
  foreign key (role_id, organization_id) references public.roles (id, organization_id)
);
create index organization_members_user_idx on public.organization_members (user_id, organization_id) where status = 'active';
create index organization_members_role_idx on public.organization_members (role_id, organization_id);

create table public.organization_invitations (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations (id) on delete cascade,
  email text not null check (email = lower(email) and email like '%@%'),
  role_id uuid not null,
  token_hash text not null unique,
  invited_by uuid not null default auth.uid() references auth.users (id),
  created_at timestamptz not null default now(),
  expires_at timestamptz not null default now() + interval '7 days',
  accepted_at timestamptz,
  accepted_by uuid references auth.users (id),
  revoked_at timestamptz,
  unique (id, organization_id),
  foreign key (role_id, organization_id) references public.roles (id, organization_id)
);
create unique index organization_invitations_pending_idx
  on public.organization_invitations (organization_id, email)
  where accepted_at is null and revoked_at is null;

create trigger organizations_set_updated before update on public.organizations
  for each row execute function private.set_updated();
create trigger organization_settings_set_updated before update on public.organization_settings
  for each row execute function private.set_updated();
create trigger branches_set_updated before update on public.branches
  for each row execute function private.set_updated();
create trigger organization_members_set_updated before update on public.organization_members
  for each row execute function private.set_updated();

-- ---------------------------------------------------------------------------
-- RLS helpers. Set-returning so `organization_id in (select ...)` is evaluated once per
-- statement, not once per row.
-- ---------------------------------------------------------------------------

create function private.user_org_ids()
returns setof uuid
language sql
stable
security definer
set search_path = ''
as $$
  select m.organization_id
  from public.organization_members m
  where m.user_id = (select auth.uid()) and m.status = 'active';
$$;

create function private.user_org_ids_with(p_permission text)
returns setof uuid
language sql
stable
security definer
set search_path = ''
as $$
  select m.organization_id
  from public.organization_members m
  join public.role_permissions rp on rp.role_id = m.role_id and rp.organization_id = m.organization_id
  where m.user_id = (select auth.uid()) and m.status = 'active' and rp.permission_key = p_permission;
$$;

create function private.is_member(p_organization_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.organization_members m
    where m.organization_id = p_organization_id and m.user_id = (select auth.uid()) and m.status = 'active'
  );
$$;

create function private.has_permission(p_organization_id uuid, p_permission text)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.organization_members m
    join public.role_permissions rp on rp.role_id = m.role_id and rp.organization_id = m.organization_id
    where m.organization_id = p_organization_id and m.user_id = (select auth.uid())
      and m.status = 'active' and rp.permission_key = p_permission
  );
$$;

-- Raises insufficient_privilege unless the current user holds the permission in the org.
create function private.require_permission(p_organization_id uuid, p_permission text)
returns void
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if (select auth.uid()) is null then
    raise exception 'Not signed in' using errcode = '42501';
  end if;
  if not private.has_permission(p_organization_id, p_permission) then
    raise exception 'Missing permission %', p_permission using errcode = '42501';
  end if;
end;
$$;

grant execute on function private.user_org_ids(), private.user_org_ids_with(text),
  private.is_member(uuid), private.has_permission(uuid, text), private.require_permission(uuid, text)
  to authenticated;

-- Copies the system role permission sets into an organization's roles (used at onboarding and
-- by later migrations that add permissions).
create function private.sync_system_role_permissions(p_organization_id uuid)
returns void
language sql
security definer
set search_path = ''
as $$
  insert into public.role_permissions (role_id, organization_id, permission_key)
  select r.id, r.organization_id, srp.permission_key
  from public.roles r
  join public.system_role_permissions srp on srp.system_key = r.system_key
  where r.organization_id = p_organization_id
  on conflict do nothing;

  delete from public.role_permissions rp
  using public.roles r
  where rp.role_id = r.id and r.organization_id = p_organization_id and r.system_key is not null
    and not exists (
      select 1 from public.system_role_permissions srp
      where srp.system_key = r.system_key and srp.permission_key = rp.permission_key
    );
$$;

-- An organization always keeps at least one active Admin.
create function private.guard_last_admin()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_was_admin boolean;
  v_still_admin boolean;
begin
  select r.system_key = 'admin' into v_was_admin from public.roles r where r.id = old.role_id;
  if not coalesce(v_was_admin, false) or old.status <> 'active' then
    return coalesce(new, old);
  end if;

  if tg_op = 'UPDATE' then
    select r.system_key = 'admin' into v_still_admin from public.roles r where r.id = new.role_id;
    if coalesce(v_still_admin, false) and new.status = 'active' then
      return new;
    end if;
  end if;

  if not exists (
    select 1 from public.organization_members m
    join public.roles r on r.id = m.role_id
    where m.organization_id = old.organization_id and m.id <> old.id
      and m.status = 'active' and r.system_key = 'admin'
  ) and exists (select 1 from public.organizations o where o.id = old.organization_id) then
    raise exception 'An organization must keep at least one active Admin' using errcode = 'P0001';
  end if;
  return coalesce(new, old);
end;
$$;

create trigger organization_members_guard_last_admin
  before update or delete on public.organization_members
  for each row execute function private.guard_last_admin();

-- ---------------------------------------------------------------------------
-- RLS policies
-- ---------------------------------------------------------------------------

alter table public.profiles enable row level security;
alter table public.organizations enable row level security;
alter table public.organization_settings enable row level security;
alter table public.branches enable row level security;
alter table public.roles enable row level security;
alter table public.role_permissions enable row level security;
alter table public.organization_members enable row level security;
alter table public.organization_invitations enable row level security;

-- Own profile, plus profiles of people who share an organization with you.
create policy profiles_select on public.profiles for select to authenticated
  using (
    id = (select auth.uid())
    or id in (
      select m.user_id from public.organization_members m
      where m.organization_id in (select private.user_org_ids())
    )
  );
create policy profiles_update on public.profiles for update to authenticated
  using (id = (select auth.uid())) with check (id = (select auth.uid()));

-- Organizations are created only through create_organization() and never deleted.
create policy organizations_select on public.organizations for select to authenticated
  using (id in (select private.user_org_ids()));
create policy organizations_update on public.organizations for update to authenticated
  using (id in (select private.user_org_ids_with('settings.organization.manage')))
  with check (id in (select private.user_org_ids_with('settings.organization.manage')));

create policy organization_settings_select on public.organization_settings for select to authenticated
  using (organization_id in (select private.user_org_ids()));
create policy organization_settings_update on public.organization_settings for update to authenticated
  using (organization_id in (select private.user_org_ids_with('settings.organization.manage')))
  with check (organization_id in (select private.user_org_ids_with('settings.organization.manage')));

create policy branches_select on public.branches for select to authenticated
  using (organization_id in (select private.user_org_ids()));
create policy branches_insert on public.branches for insert to authenticated
  with check (organization_id in (select private.user_org_ids_with('settings.organization.manage')));
create policy branches_update on public.branches for update to authenticated
  using (organization_id in (select private.user_org_ids_with('settings.organization.manage')))
  with check (organization_id in (select private.user_org_ids_with('settings.organization.manage')));

-- Roles: read-only in Phase 1 (custom roles UI is deferred; ADR-0012).
create policy roles_select on public.roles for select to authenticated
  using (organization_id in (select private.user_org_ids()));
create policy role_permissions_select on public.role_permissions for select to authenticated
  using (organization_id in (select private.user_org_ids()));

-- Members join through create_organization() or accept_invitation().
create policy organization_members_select on public.organization_members for select to authenticated
  using (organization_id in (select private.user_org_ids()));
create policy organization_members_update on public.organization_members for update to authenticated
  using (organization_id in (select private.user_org_ids_with('settings.users.manage')))
  with check (organization_id in (select private.user_org_ids_with('settings.users.manage')));
create policy organization_members_delete on public.organization_members for delete to authenticated
  using (organization_id in (select private.user_org_ids_with('settings.users.manage')));

-- Invitations are created and accepted through RPCs; admins can list and revoke.
create policy organization_invitations_select on public.organization_invitations for select to authenticated
  using (organization_id in (select private.user_org_ids_with('settings.users.manage')));
create policy organization_invitations_update on public.organization_invitations for update to authenticated
  using (organization_id in (select private.user_org_ids_with('settings.users.manage')))
  with check (organization_id in (select private.user_org_ids_with('settings.users.manage')));

-- Membership changes can't move a member to another org or change who the member is.
create function private.organization_members_immutable_keys()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if new.organization_id <> old.organization_id or new.user_id <> old.user_id then
    raise exception 'organization_id and user_id of a membership cannot change' using errcode = 'P0001';
  end if;
  return new;
end;
$$;

create trigger organization_members_immutable_keys before update on public.organization_members
  for each row execute function private.organization_members_immutable_keys();
