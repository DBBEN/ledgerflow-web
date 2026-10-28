-- Onboarding and settings RPCs: create_organization (atomic org setup), tax setup per
-- feature, tax registration history, invitations, lock date.

-- ---------------------------------------------------------------------------
-- Chart of accounts and feature-dependent tax setup
-- ---------------------------------------------------------------------------

create function private.install_chart_of_accounts(p_organization_id uuid, p_template_key text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_template uuid;
begin
  select id into v_template from public.coa_templates where key = p_template_key;
  if v_template is null then
    raise exception 'Unknown chart of accounts template %', p_template_key using errcode = 'LF005';
  end if;

  insert into public.accounts
    (organization_id, code, name, account_type, account_subtype, system_key, allow_manual_posting)
  select p_organization_id, t.code, t.name, t.account_type, t.account_subtype, t.system_key, t.allow_manual_posting
  from public.coa_template_accounts t
  where t.coa_template_id = v_template and t.requires_feature is null;
end;
$$;

-- Adds the accounts and tax codes required by the org's tax profiles and settings. Safe to
-- call repeatedly; never removes anything (turning a feature off only hides it).
create function private.ensure_tax_setup(p_organization_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_country text;
  v_features text[] := '{}';
  v_template uuid;
  r record;
begin
  select country_code into v_country from public.organizations where id = p_organization_id;
  select id into v_template from public.coa_templates where country_code = v_country and is_default;

  if exists (select 1 from public.tax_profiles where organization_id = p_organization_id
             and registration_type = 'vat_registered') then
    v_features := array_append(v_features, 'vat');
  end if;
  if exists (select 1 from public.tax_profiles where organization_id = p_organization_id
             and percentage_tax_enabled) then
    v_features := array_append(v_features, 'percentage_tax');
  end if;
  if exists (select 1 from public.organization_settings where organization_id = p_organization_id
             and withholding_enabled) then
    v_features := array_append(v_features, 'withholding');
  end if;

  for r in
    select t.* from public.coa_template_accounts t
    where t.coa_template_id = v_template and t.requires_feature = any (v_features)
      and not exists (select 1 from public.accounts a
                      where a.organization_id = p_organization_id and a.system_key = t.system_key)
  loop
    if exists (select 1 from public.accounts a where a.organization_id = p_organization_id and a.code = r.code) then
      raise exception 'Account code % is already used; free it so the system account "%" can be created', r.code, r.name
        using errcode = 'LF005';
    end if;
    insert into public.accounts
      (organization_id, code, name, account_type, account_subtype, system_key, allow_manual_posting)
    values (p_organization_id, r.code, r.name, r.account_type, r.account_subtype, r.system_key, r.allow_manual_posting);
  end loop;

  insert into public.tax_codes
    (organization_id, template_id, kind, code, atc_code, description, rate, direction, vat_treatment,
     payee_type, sales_account_id, purchase_account_id)
  select p_organization_id, t.id, t.kind, t.code, t.atc_code, t.description, t.rate, t.direction, t.vat_treatment,
         t.payee_type, sa.id, pa.id
  from public.tax_code_templates t
  left join public.accounts sa on sa.organization_id = p_organization_id and sa.system_key = t.sales_account_key
  left join public.accounts pa on pa.organization_id = p_organization_id and pa.system_key = t.purchase_account_key
  where t.country_code = v_country
    and ((t.kind = 'vat' and 'vat' = any (v_features))
      or (t.kind = 'percentage' and 'percentage_tax' = any (v_features))
      or (t.kind = 'withholding' and 'withholding' = any (v_features)))
  on conflict (organization_id, code) do nothing;
end;
$$;

-- Turning withholding on in settings installs its accounts and codes in the same transaction.
create function private.organization_settings_ensure_tax()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.withholding_enabled and not old.withholding_enabled then
    perform private.ensure_tax_setup(new.organization_id);
  end if;
  return new;
end;
$$;

create trigger organization_settings_ensure_tax
  after update of withholding_enabled on public.organization_settings
  for each row execute function private.organization_settings_ensure_tax();

-- ---------------------------------------------------------------------------
-- create_organization: org, settings, head office, roles, admin membership, tax profile,
-- chart of accounts, tax codes and payment terms, all in one transaction.
-- ---------------------------------------------------------------------------

create function public.create_organization(
  p_name text,
  p_slug text,
  p_books_start_date date,
  p_registered_name text,
  p_registration_type public.registration_type,
  p_country_code text default 'PH',
  p_base_currency text default null,
  p_fiscal_year_start_month integer default 1,
  p_timezone text default null,
  p_tin text default null,
  p_branch_code text default '000',
  p_business_style text default null,
  p_registered_address jsonb default '{}',
  p_vat_rate numeric default null,
  p_percentage_tax_enabled boolean default false,
  p_percentage_tax_rate numeric default null,
  p_percentage_tax_basis text default 'accrual',
  p_withholding_enabled boolean default false,
  p_prices_include_tax boolean default false
)
returns public.organizations
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user uuid := (select auth.uid());
  v_jurisdiction public.tax_jurisdictions;
  v_org public.organizations;
  v_admin_role uuid;
  v_is_vat boolean := p_registration_type = 'vat_registered';
begin
  if v_user is null then
    raise exception 'Not signed in' using errcode = '42501';
  end if;

  select * into v_jurisdiction from public.tax_jurisdictions where country_code = p_country_code;
  if not found then
    raise exception 'Country % is not supported', p_country_code using errcode = 'LF005';
  end if;

  insert into public.organizations
    (slug, name, country_code, base_currency, fiscal_year_start_month, timezone, books_start_date, created_by)
  values (lower(trim(p_slug)), trim(p_name), p_country_code,
          coalesce(p_base_currency, v_jurisdiction.default_currency), p_fiscal_year_start_month,
          coalesce(p_timezone, v_jurisdiction.default_timezone), p_books_start_date, v_user)
  returning * into v_org;

  insert into public.organization_settings (organization_id, withholding_enabled, prices_include_tax_default)
  values (v_org.id, p_withholding_enabled, p_prices_include_tax and v_is_vat);

  insert into public.branches (organization_id, branch_code, name, registered_address, is_head_office)
  values (v_org.id, coalesce(p_branch_code, '000'), 'Head Office', coalesce(p_registered_address, '{}'), true);

  insert into public.roles (organization_id, name, system_key, description) values
    (v_org.id, 'Admin', 'admin', 'Full access, including users and organization settings'),
    (v_org.id, 'Accountant', 'accountant', 'All accounting work, settings except users and organization profile'),
    (v_org.id, 'Staff', 'staff', 'Day-to-day sales and purchases'),
    (v_org.id, 'Read-only', 'read_only', 'View documents and reports');
  perform private.sync_system_role_permissions(v_org.id);

  select id into v_admin_role from public.roles where organization_id = v_org.id and system_key = 'admin';
  insert into public.organization_members (organization_id, user_id, role_id)
  values (v_org.id, v_user, v_admin_role);

  insert into public.tax_profiles
    (organization_id, effective_during, country_code, tin, branch_code, registered_name, business_style,
     registered_address, registration_type, vat_rate, percentage_tax_enabled, percentage_tax_rate,
     percentage_tax_basis)
  values (
    v_org.id, daterange(p_books_start_date, null), p_country_code, nullif(trim(p_tin), ''),
    coalesce(p_branch_code, '000'), trim(p_registered_name), p_business_style, coalesce(p_registered_address, '{}'),
    p_registration_type,
    case when v_is_vat then coalesce(p_vat_rate, (v_jurisdiction.rules ->> 'default_vat_rate')::numeric) end,
    p_percentage_tax_enabled and not v_is_vat,
    case when p_percentage_tax_enabled and not v_is_vat
         then coalesce(p_percentage_tax_rate, (v_jurisdiction.rules ->> 'default_percentage_tax_rate')::numeric) end,
    coalesce(p_percentage_tax_basis, 'accrual')
  );

  perform private.install_chart_of_accounts(
    v_org.id, (select key from public.coa_templates where country_code = p_country_code and is_default)
  );
  perform private.ensure_tax_setup(v_org.id);

  -- One sequence per document type so prefixes can be set before first use.
  insert into public.document_sequences (organization_id, branch_id, document_type, prefix, padding)
  select v_org.id, null, d.document_type, d.prefix, d.padding from public.document_type_defaults d;

  insert into public.payment_terms (organization_id, name, kind, days, is_default) values
    (v_org.id, 'Due on receipt', 'due_on_receipt', 0, false),
    (v_org.id, 'Net 15', 'net_days', 15, false),
    (v_org.id, 'Net 30', 'net_days', 30, true),
    (v_org.id, 'Net 60', 'net_days', 60, false),
    (v_org.id, 'Due end of month', 'end_of_month', 0, false);

  update public.profiles set last_organization_id = v_org.id where id = v_user;

  return v_org;
end;
$$;

-- ---------------------------------------------------------------------------
-- Tax profile maintenance
-- ---------------------------------------------------------------------------

-- Corrects identity details of a profile (TIN typo, address). Rates and registration type
-- are history and change only through change_tax_registration().
create function public.update_tax_profile(
  p_tax_profile_id uuid,
  p_registered_name text,
  p_tin text,
  p_branch_code text,
  p_business_style text,
  p_registered_address jsonb,
  p_cas_permit_no text,
  p_percentage_tax_basis text default null
)
returns public.tax_profiles
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_profile public.tax_profiles;
begin
  select * into v_profile from public.tax_profiles where id = p_tax_profile_id;
  if not found then
    raise exception 'Tax profile not found' using errcode = 'LF005';
  end if;
  perform private.require_permission(v_profile.organization_id, 'settings.tax.manage');

  update public.tax_profiles set
    registered_name = trim(p_registered_name),
    tin = nullif(trim(p_tin), ''),
    branch_code = coalesce(nullif(trim(p_branch_code), ''), '000'),
    business_style = nullif(trim(p_business_style), ''),
    registered_address = coalesce(p_registered_address, '{}'),
    cas_permit_no = nullif(trim(p_cas_permit_no), ''),
    percentage_tax_basis = coalesce(p_percentage_tax_basis, percentage_tax_basis)
  where id = p_tax_profile_id
  returning * into v_profile;
  return v_profile;
end;
$$;

-- Starts a new registration period (e.g. becoming VAT-registered). Closes the current
-- profile the day before and copies its identity details forward (ADR-0004).
create function public.change_tax_registration(
  p_organization_id uuid,
  p_effective_from date,
  p_registration_type public.registration_type,
  p_vat_rate numeric default null,
  p_percentage_tax_enabled boolean default false,
  p_percentage_tax_rate numeric default null,
  p_percentage_tax_basis text default 'accrual'
)
returns public.tax_profiles
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_org public.organizations;
  v_current public.tax_profiles;
  v_new public.tax_profiles;
  v_rules jsonb;
  v_is_vat boolean := p_registration_type = 'vat_registered';
begin
  perform private.require_permission(p_organization_id, 'settings.tax.manage');
  select * into v_org from public.organizations where id = p_organization_id;
  select rules into v_rules from public.tax_jurisdictions where country_code = v_org.country_code;

  if v_org.lock_date is not null and p_effective_from <= v_org.lock_date then
    raise exception 'A new registration period cannot start on or before the lock date (%)', v_org.lock_date
      using errcode = 'LF001';
  end if;

  select * into v_current from public.tax_profiles
  where organization_id = p_organization_id and branch_id is null and upper_inf(effective_during)
  for update;

  if p_effective_from <= lower(v_current.effective_during) then
    raise exception 'The new period must start after % (start of the current period)', lower(v_current.effective_during)
      using errcode = 'LF005';
  end if;

  update public.tax_profiles
  set effective_during = daterange(lower(effective_during), p_effective_from)
  where id = v_current.id;

  insert into public.tax_profiles
    (organization_id, branch_id, effective_during, country_code, tin, branch_code, registered_name, business_style,
     registered_address, registration_type, vat_rate, percentage_tax_enabled, percentage_tax_rate,
     percentage_tax_basis, cas_permit_no, invoice_wording_overrides)
  values (
    p_organization_id, null, daterange(p_effective_from, null), v_current.country_code, v_current.tin,
    v_current.branch_code, v_current.registered_name, v_current.business_style, v_current.registered_address,
    p_registration_type,
    case when v_is_vat then coalesce(p_vat_rate, (v_rules ->> 'default_vat_rate')::numeric) end,
    p_percentage_tax_enabled and not v_is_vat,
    case when p_percentage_tax_enabled and not v_is_vat
         then coalesce(p_percentage_tax_rate, (v_rules ->> 'default_percentage_tax_rate')::numeric) end,
    coalesce(p_percentage_tax_basis, 'accrual'), v_current.cas_permit_no, v_current.invoice_wording_overrides
  )
  returning * into v_new;

  perform private.ensure_tax_setup(p_organization_id);
  return v_new;
end;
$$;

-- The profile in effect on a date (branch-specific first, then organization-wide).
create function public.tax_profile_on(p_organization_id uuid, p_date date, p_branch_id uuid default null)
returns public.tax_profiles
language sql
stable
security invoker
set search_path = ''
as $$
  select * from public.tax_profiles
  where organization_id = p_organization_id
    and effective_during @> p_date
    and (branch_id = p_branch_id or branch_id is null)
  order by branch_id nulls last
  limit 1;
$$;

-- ---------------------------------------------------------------------------
-- Lock date
-- ---------------------------------------------------------------------------

create function public.set_lock_date(p_organization_id uuid, p_lock_date date)
returns public.organizations
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_org public.organizations;
begin
  perform private.require_permission(p_organization_id, 'settings.lock_date.manage');
  update public.organizations set lock_date = p_lock_date where id = p_organization_id returning * into v_org;
  return v_org;
end;
$$;

-- ---------------------------------------------------------------------------
-- Invitations. The raw token is returned once; only its SHA-256 is stored.
-- ---------------------------------------------------------------------------

create function private.hash_token(p_token text)
returns text
language sql
immutable
set search_path = ''
as $$
  select encode(sha256(convert_to(p_token, 'UTF8')), 'hex');
$$;

create function public.create_invitation(p_organization_id uuid, p_email text, p_role_id uuid)
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_email text := lower(trim(p_email));
  v_token text := replace(gen_random_uuid()::text || gen_random_uuid()::text, '-', '');
begin
  perform private.require_permission(p_organization_id, 'settings.users.manage');

  if exists (
    select 1 from public.organization_members m
    join public.profiles p on p.id = m.user_id
    where m.organization_id = p_organization_id and lower(p.email) = v_email
  ) then
    raise exception '% is already a member of this organization', v_email using errcode = 'LF005';
  end if;

  update public.organization_invitations set revoked_at = now()
  where organization_id = p_organization_id and email = v_email and accepted_at is null and revoked_at is null;

  insert into public.organization_invitations (organization_id, email, role_id, token_hash)
  values (p_organization_id, v_email, p_role_id, private.hash_token(v_token));

  return v_token;
end;
$$;

-- What an invitation link points to, shown before accepting. Doesn't reveal anything
-- unless the caller holds a valid token.
create function public.get_invitation(p_token text)
returns table (organization_name text, role_name text, email text, expires_at timestamptz)
language sql
stable
security definer
set search_path = ''
as $$
  select o.name, r.name, i.email, i.expires_at
  from public.organization_invitations i
  join public.organizations o on o.id = i.organization_id
  join public.roles r on r.id = i.role_id
  where i.token_hash = private.hash_token(p_token)
    and i.accepted_at is null and i.revoked_at is null and i.expires_at > now();
$$;

create function public.accept_invitation(p_token text)
returns public.organizations
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user uuid := (select auth.uid());
  v_email text;
  v_invitation public.organization_invitations;
  v_org public.organizations;
begin
  if v_user is null then
    raise exception 'Not signed in' using errcode = '42501';
  end if;

  select * into v_invitation from public.organization_invitations
  where token_hash = private.hash_token(p_token)
    and accepted_at is null and revoked_at is null and expires_at > now()
  for update;
  if not found then
    raise exception 'This invitation is invalid or has expired' using errcode = 'LF005';
  end if;

  select lower(email) into v_email from auth.users where id = v_user;
  if v_email is distinct from v_invitation.email then
    raise exception 'This invitation was sent to a different email address' using errcode = '42501';
  end if;

  if exists (select 1 from public.organization_members
             where organization_id = v_invitation.organization_id and user_id = v_user) then
    raise exception 'You are already a member of this organization' using errcode = 'LF005';
  end if;

  insert into public.organization_members (organization_id, user_id, role_id)
  values (v_invitation.organization_id, v_user, v_invitation.role_id);

  update public.organization_invitations set accepted_at = now(), accepted_by = v_user
  where id = v_invitation.id;

  update public.profiles set last_organization_id = v_invitation.organization_id where id = v_user;

  select * into v_org from public.organizations where id = v_invitation.organization_id;
  return v_org;
end;
$$;

revoke execute on function
  public.create_organization(text, text, date, text, public.registration_type, text, text, integer, text, text,
    text, text, jsonb, numeric, boolean, numeric, text, boolean, boolean),
  public.update_tax_profile(uuid, text, text, text, text, jsonb, text, text),
  public.change_tax_registration(uuid, date, public.registration_type, numeric, boolean, numeric, text),
  public.tax_profile_on(uuid, date, uuid),
  public.set_lock_date(uuid, date),
  public.create_invitation(uuid, text, uuid),
  public.get_invitation(text),
  public.accept_invitation(text)
from public, anon;

grant execute on function
  public.create_organization(text, text, date, text, public.registration_type, text, text, integer, text, text,
    text, text, jsonb, numeric, boolean, numeric, text, boolean, boolean),
  public.update_tax_profile(uuid, text, text, text, text, jsonb, text, text),
  public.change_tax_registration(uuid, date, public.registration_type, numeric, boolean, numeric, text),
  public.tax_profile_on(uuid, date, uuid),
  public.set_lock_date(uuid, date),
  public.create_invitation(uuid, text, uuid),
  public.get_invitation(text),
  public.accept_invitation(text)
to authenticated;
