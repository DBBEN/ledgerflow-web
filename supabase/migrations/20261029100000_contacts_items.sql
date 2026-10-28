-- Contacts (customers and vendors in one table, Q12) and items (Phase 2: service and
-- non_inventory only; inventory and assembly are reserved for Phase 7+, ADR-0010).

create table public.contacts (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations (id) on delete cascade,
  is_customer boolean not null default true,
  is_vendor boolean not null default false,
  entity_type text not null default 'corporation' check (entity_type in ('individual', 'corporation')),
  display_name text not null check (length(trim(display_name)) > 0),
  company_name text,
  tin text check (tin is null or tin ~ '^\d{3}-?\d{3}-?\d{3}$'),
  tin_branch_code text check (tin_branch_code is null or tin_branch_code ~ '^\d{3,5}$'),
  vat_status text not null default 'unknown' check (vat_status in ('vat_registered', 'non_vat', 'exempt', 'unknown')),
  email text check (email is null or email like '%@%'),
  phone text,
  website text,
  currency_code text not null references public.currencies (code),
  payment_terms_id uuid,
  credit_limit numeric(19, 4) check (credit_limit is null or credit_limit >= 0),
  is_withholding_agent boolean not null default false,
  default_sales_withholding_code_id uuid,
  notes text,
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  created_by uuid default auth.uid(),
  updated_at timestamptz not null default now(),
  updated_by uuid,
  unique (id, organization_id),
  foreign key (payment_terms_id, organization_id) references public.payment_terms (id, organization_id),
  foreign key (default_sales_withholding_code_id, organization_id) references public.tax_codes (id, organization_id),
  check (is_customer or is_vendor)
);
create index contacts_org_name_idx on public.contacts (organization_id, display_name);
create index contacts_name_trgm_idx on public.contacts using gin (display_name extensions.gin_trgm_ops);

create table public.contact_persons (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null,
  contact_id uuid not null,
  name text not null check (length(trim(name)) > 0),
  email text check (email is null or email like '%@%'),
  phone text,
  position text,
  is_primary boolean not null default false,
  unique (id, organization_id),
  foreign key (contact_id, organization_id) references public.contacts (id, organization_id) on delete cascade
);
create index contact_persons_contact_idx on public.contact_persons (contact_id, organization_id);

create table public.contact_addresses (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null,
  contact_id uuid not null,
  kind text not null check (kind in ('billing', 'shipping')),
  line1 text not null default '',
  city text not null default '',
  province text not null default '',
  postal_code text not null default '',
  country_code text not null default 'PH',
  is_default boolean not null default false,
  unique (id, organization_id),
  foreign key (contact_id, organization_id) references public.contacts (id, organization_id) on delete cascade
);
create index contact_addresses_contact_idx on public.contact_addresses (contact_id, organization_id);
create unique index contact_addresses_one_default_idx on public.contact_addresses (contact_id, kind) where is_default;

create table public.items (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations (id) on delete cascade,
  item_type public.item_type not null default 'service',
  sku text,
  name text not null check (length(trim(name)) > 0),
  description text,
  unit text,
  sales_price numeric(19, 4) check (sales_price is null or sales_price >= 0),
  sales_account_id uuid,
  sales_tax_code_id uuid,
  purchase_price numeric(19, 4) check (purchase_price is null or purchase_price >= 0),
  purchase_account_id uuid,
  purchase_tax_code_id uuid,
  inventory_account_id uuid,
  cogs_account_id uuid,
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  created_by uuid default auth.uid(),
  updated_at timestamptz not null default now(),
  updated_by uuid,
  unique (id, organization_id),
  foreign key (sales_account_id, organization_id) references public.accounts (id, organization_id),
  foreign key (sales_tax_code_id, organization_id) references public.tax_codes (id, organization_id),
  foreign key (purchase_account_id, organization_id) references public.accounts (id, organization_id),
  foreign key (purchase_tax_code_id, organization_id) references public.tax_codes (id, organization_id),
  foreign key (inventory_account_id, organization_id) references public.accounts (id, organization_id),
  foreign key (cogs_account_id, organization_id) references public.accounts (id, organization_id),
  -- Dropped when inventory ships (Phase 7+).
  constraint items_type_available_chk check (item_type in ('service', 'non_inventory'))
);
create unique index items_org_sku_idx on public.items (organization_id, lower(sku)) where sku is not null;
create index items_name_trgm_idx on public.items using gin (name extensions.gin_trgm_ops);

create trigger contacts_set_updated before update on public.contacts
  for each row execute function private.set_updated();
create trigger items_set_updated before update on public.items
  for each row execute function private.set_updated();

-- Tax codes on items must fit their purpose (VAT codes only; sales/purchase direction).
create function private.items_guard()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if new.sales_tax_code_id is not null and not exists (
    select 1 from public.tax_codes where id = new.sales_tax_code_id and kind = 'vat' and direction in ('sales', 'both')
  ) then
    raise exception 'The sales tax must be a VAT code' using errcode = 'LF005';
  end if;
  if new.purchase_tax_code_id is not null and not exists (
    select 1 from public.tax_codes where id = new.purchase_tax_code_id and kind = 'vat' and direction in ('purchase', 'both')
  ) then
    raise exception 'The purchase tax must be a VAT code' using errcode = 'LF005';
  end if;
  return new;
end;
$$;

create trigger items_guard before insert or update on public.items
  for each row execute function private.items_guard();

-- ---------------------------------------------------------------------------
-- save_contact: contact + persons + addresses in one transaction.
--   p_contact: { display_name, company_name, entity_type, is_customer, is_vendor, tin,
--     tin_branch_code, vat_status, email, phone, website, payment_terms_id, credit_limit,
--     is_withholding_agent, default_sales_withholding_code_id, notes, is_active }
--   p_persons: [{ name, email, phone, position, is_primary }]
--   p_addresses: [{ kind, line1, city, province, postal_code, is_default }]
-- ---------------------------------------------------------------------------

create function public.save_contact(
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
begin
  perform private.require_permission(p_organization_id, 'contacts.records.manage');
  select base_currency into v_base from public.organizations where id = p_organization_id;

  if p_contact_id is null then
    insert into public.contacts (organization_id, display_name, currency_code)
    values (p_organization_id, coalesce(nullif(trim(p_contact ->> 'display_name'), ''), '?'), v_base)
    returning * into v_contact;
  else
    select * into v_contact from public.contacts where id = p_contact_id and organization_id = p_organization_id for update;
    if not found then
      raise exception 'Contact not found' using errcode = 'LF005';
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
    email = nullif(lower(trim(p_contact ->> 'email')), ''),
    phone = nullif(trim(p_contact ->> 'phone'), ''),
    website = nullif(trim(p_contact ->> 'website'), ''),
    payment_terms_id = nullif(p_contact ->> 'payment_terms_id', '')::uuid,
    credit_limit = nullif(p_contact ->> 'credit_limit', '')::numeric,
    is_withholding_agent = coalesce((p_contact ->> 'is_withholding_agent')::boolean, false),
    default_sales_withholding_code_id = nullif(p_contact ->> 'default_sales_withholding_code_id', '')::uuid,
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
-- RLS
-- ---------------------------------------------------------------------------

alter table public.contacts enable row level security;
alter table public.contact_persons enable row level security;
alter table public.contact_addresses enable row level security;
alter table public.items enable row level security;

create policy contacts_select on public.contacts for select to authenticated
  using (organization_id in (select private.user_org_ids()));
create policy contacts_update on public.contacts for update to authenticated
  using (organization_id in (select private.user_org_ids_with('contacts.records.manage')))
  with check (organization_id in (select private.user_org_ids_with('contacts.records.manage')));
create policy contacts_insert on public.contacts for insert to authenticated
  with check (organization_id in (select private.user_org_ids_with('contacts.records.manage')));

create policy contact_persons_select on public.contact_persons for select to authenticated
  using (organization_id in (select private.user_org_ids()));
create policy contact_addresses_select on public.contact_addresses for select to authenticated
  using (organization_id in (select private.user_org_ids()));

create policy items_select on public.items for select to authenticated
  using (organization_id in (select private.user_org_ids()));
create policy items_insert on public.items for insert to authenticated
  with check (organization_id in (select private.user_org_ids_with('items.records.manage')));
create policy items_update on public.items for update to authenticated
  using (organization_id in (select private.user_org_ids_with('items.records.manage')))
  with check (organization_id in (select private.user_org_ids_with('items.records.manage')));

-- Contacts and items are archived, never deleted by clients.
revoke delete, truncate on public.contacts, public.items from authenticated;
revoke insert, update, delete, truncate on public.contact_persons, public.contact_addresses from authenticated;

select private.enable_audit('public.contacts');
select private.enable_audit('public.items');

revoke execute on function public.save_contact(uuid, uuid, jsonb, jsonb, jsonb) from public, anon;
grant execute on function public.save_contact(uuid, uuid, jsonb, jsonb, jsonb) to authenticated;
