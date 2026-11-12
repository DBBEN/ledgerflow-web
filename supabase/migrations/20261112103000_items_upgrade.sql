-- Phase 7, part 1: the Items upgrade and processes (ROADMAP Phase 7).
--   * Items say what they are for: sell, purchase, make (any combination); purchase details
--     (description, preferred vendor); an image; "show in POS"; inventory tracking
--     (item_type 'inventory'; stock movements arrive in the next migration).
--   * Units of measure: a global standard list plus units each organization adds.
--   * Processes (3D printing, CNC cutting, ...) priced per hour, per unit of material, or a
--     fixed cost per run; "make" items list the processes they use.
--   * Inventory accounts for every organization: Inventory (1200), Inventory Adjustments (5100)
--     and Applied Production Costs (5200).

-- ---------------------------------------------------------------------------
-- Permissions
-- ---------------------------------------------------------------------------
insert into public.permissions (key, module, description) values
  ('inventory.stock.manage', 'inventory', 'Manage warehouses, adjust and transfer stock'),
  ('inventory.production.manage', 'inventory', 'Manage processes, BOMs and production orders'),
  ('inventory.fleet.manage', 'inventory', 'Manage delivery vehicles and machines')
on conflict (key) do nothing;
insert into public.system_role_permissions (system_key, permission_key) values
  ('admin', 'inventory.stock.manage'), ('admin', 'inventory.production.manage'), ('admin', 'inventory.fleet.manage'),
  ('accountant', 'inventory.stock.manage'), ('accountant', 'inventory.production.manage'), ('accountant', 'inventory.fleet.manage'),
  ('staff', 'inventory.stock.manage'), ('staff', 'inventory.production.manage')
on conflict do nothing;
select private.sync_system_role_permissions(id) from public.organizations;

-- ---------------------------------------------------------------------------
-- Inventory accounts: in every chart from now on, and added to existing ones.
-- ---------------------------------------------------------------------------
update public.coa_template_accounts set requires_feature = null where system_key = 'inventory_asset';
insert into public.coa_template_accounts
  (coa_template_id, code, name, account_type, account_subtype, system_key, allow_manual_posting, requires_feature)
select t.id, a.code, a.name, 'expense', 'cost_of_goods_sold', a.system_key, a.manual, null
from public.coa_templates t,
     (values ('5100', 'Inventory Adjustments', 'inventory_adjustment', true),
             ('5200', 'Applied Production Costs', 'applied_production_cost', false)) as a (code, name, system_key, manual)
where t.key = 'ph_standard_sme'
on conflict do nothing;

do $$
declare
  r record;
  v_code text;
begin
  for r in
    select o.id as organization_id, t.code, t.name, t.account_type, t.account_subtype, t.system_key, t.allow_manual_posting
    from public.organizations o
    join public.coa_templates ct on ct.country_code = o.country_code and ct.is_default
    join public.coa_template_accounts t on t.coa_template_id = ct.id
    where t.system_key in ('inventory_asset', 'inventory_adjustment', 'applied_production_cost')
      and not exists (select 1 from public.accounts a where a.organization_id = o.id and a.system_key = t.system_key)
  loop
    v_code := r.code;
    if exists (select 1 from public.accounts where organization_id = r.organization_id and code = v_code) then
      v_code := private.next_account_code(r.organization_id, r.code::integer);
    end if;
    insert into public.accounts (organization_id, code, name, account_type, account_subtype, system_key, allow_manual_posting)
    values (r.organization_id, v_code, r.name, r.account_type, r.account_subtype, r.system_key, r.allow_manual_posting);
  end loop;
end;
$$;

-- ---------------------------------------------------------------------------
-- Units of measure
-- ---------------------------------------------------------------------------
create table public.standard_units (
  code text primary key,
  name text not null,
  category text not null check (category in ('count', 'weight', 'length', 'area', 'volume', 'time')),
  sort_order smallint not null
);
insert into public.standard_units (code, name, category, sort_order) values
  ('pc', 'Piece', 'count', 1), ('box', 'Box', 'count', 2), ('pack', 'Pack', 'count', 3), ('set', 'Set', 'count', 4),
  ('dozen', 'Dozen', 'count', 5), ('roll', 'Roll', 'count', 6), ('sheet', 'Sheet', 'count', 7), ('pair', 'Pair', 'count', 8),
  ('kg', 'Kilogram', 'weight', 10), ('g', 'Gram', 'weight', 11), ('mg', 'Milligram', 'weight', 12),
  ('m', 'Meter', 'length', 20), ('cm', 'Centimeter', 'length', 21), ('mm', 'Millimeter', 'length', 22), ('ft', 'Foot', 'length', 23),
  ('in', 'Inch', 'length', 24), ('sqm', 'Square meter', 'area', 30), ('sqft', 'Square foot', 'area', 31),
  ('L', 'Liter', 'volume', 40), ('mL', 'Milliliter', 'volume', 41), ('gal', 'Gallon', 'volume', 42),
  ('hr', 'Hour', 'time', 50), ('day', 'Day', 'time', 51), ('mo', 'Month', 'time', 52);
alter table public.standard_units enable row level security;
create policy standard_units_select on public.standard_units for select to authenticated using (true);
revoke insert, update, delete, truncate on public.standard_units from authenticated;

create table public.units_of_measure (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations (id) on delete cascade,
  code text not null check (length(trim(code)) between 1 and 20),
  name text not null check (length(trim(name)) > 0),
  created_at timestamptz not null default now(),
  created_by uuid default auth.uid(),
  unique (id, organization_id)
);
create unique index units_of_measure_code_idx on public.units_of_measure (organization_id, lower(code));
alter table public.units_of_measure enable row level security;
create policy units_of_measure_select on public.units_of_measure for select to authenticated
  using (organization_id in (select private.user_org_ids()));
revoke insert, update, delete, truncate on public.units_of_measure from authenticated;

-- Adds a unit (unless it is standard or already added) and returns its code.
create function public.add_unit_of_measure(p_organization_id uuid, p_code text, p_name text)
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_code text := trim(p_code);
  v_existing text;
begin
  perform private.require_permission(p_organization_id, 'items.records.manage');
  if v_code = '' or length(v_code) > 20 then
    raise exception 'Enter a unit of up to 20 characters' using errcode = 'LF005';
  end if;
  select code into v_existing from public.standard_units where lower(code) = lower(v_code);
  if v_existing is null then
    select code into v_existing from public.units_of_measure where organization_id = p_organization_id and lower(code) = lower(v_code);
  end if;
  if v_existing is not null then
    return v_existing;
  end if;
  insert into public.units_of_measure (organization_id, code, name)
  values (p_organization_id, v_code, coalesce(nullif(trim(p_name), ''), v_code));
  return v_code;
end;
$$;

-- ---------------------------------------------------------------------------
-- Processes
-- ---------------------------------------------------------------------------
create type public.process_cost_basis as enum ('per_hour', 'per_unit', 'fixed');

create table public.processes (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations (id) on delete cascade,
  name text not null check (length(trim(name)) > 0),
  description text,
  -- per_hour: rate × machine/labor hours; per_unit: rate × units of material processed (unit
  -- below, e.g. g of filament); fixed: rate once per production run.
  cost_basis public.process_cost_basis not null default 'per_hour',
  rate numeric(19, 4) not null default 0 check (rate >= 0),
  unit text,
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  created_by uuid default auth.uid(),
  updated_at timestamptz not null default now(),
  updated_by uuid,
  unique (id, organization_id),
  check (cost_basis <> 'per_unit' or nullif(trim(unit), '') is not null)
);
create unique index processes_name_idx on public.processes (organization_id, lower(name));
create trigger processes_set_updated before update on public.processes
  for each row execute function private.set_updated();
alter table public.processes enable row level security;
create policy processes_select on public.processes for select to authenticated
  using (organization_id in (select private.user_org_ids()));
revoke insert, update, delete, truncate on public.processes from authenticated;
select private.enable_audit('public.processes');

--   p_process: { name, description, cost_basis, rate, unit, is_active }
create function public.save_process(p_organization_id uuid, p_process_id uuid, p_process jsonb)
returns public.processes
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_process public.processes;
  v_basis public.process_cost_basis := coalesce(p_process ->> 'cost_basis', 'per_hour')::public.process_cost_basis;
begin
  perform private.require_permission(p_organization_id, 'inventory.production.manage');
  if nullif(trim(p_process ->> 'name'), '') is null then
    raise exception 'Enter a name' using errcode = 'LF005';
  end if;
  if exists (select 1 from public.processes where organization_id = p_organization_id and lower(name) = lower(trim(p_process ->> 'name'))
             and id is distinct from p_process_id) then
    raise exception 'There is already a process named %', trim(p_process ->> 'name') using errcode = 'LF005';
  end if;
  if p_process_id is null then
    insert into public.processes (organization_id, name, description, cost_basis, rate, unit, is_active)
    values (p_organization_id, trim(p_process ->> 'name'), nullif(trim(p_process ->> 'description'), ''), v_basis,
            coalesce(nullif(p_process ->> 'rate', '')::numeric, 0),
            case when v_basis = 'per_unit' then nullif(trim(p_process ->> 'unit'), '') end,
            coalesce((p_process ->> 'is_active')::boolean, true))
    returning * into v_process;
  else
    update public.processes set
      name = trim(p_process ->> 'name'),
      description = nullif(trim(p_process ->> 'description'), ''),
      cost_basis = v_basis,
      rate = coalesce(nullif(p_process ->> 'rate', '')::numeric, 0),
      unit = case when v_basis = 'per_unit' then nullif(trim(p_process ->> 'unit'), '') end,
      is_active = coalesce((p_process ->> 'is_active')::boolean, true)
    where id = p_process_id and organization_id = p_organization_id
    returning * into v_process;
    if not found then
      raise exception 'Process not found' using errcode = 'LF005';
    end if;
  end if;
  return v_process;
end;
$$;

-- ---------------------------------------------------------------------------
-- Items
-- ---------------------------------------------------------------------------
alter table public.items
  drop constraint items_type_available_chk,
  add constraint items_type_available_chk check (item_type in ('service', 'non_inventory', 'inventory')),
  add column can_sell boolean not null default true,
  add column can_purchase boolean not null default false,
  add column can_make boolean not null default false,
  add column purchase_description text,
  add column preferred_vendor_id uuid,
  add column image_path text,
  add column show_in_pos boolean not null default false,
  add constraint items_preferred_vendor_fk foreign key (preferred_vendor_id, organization_id) references public.contacts (id, organization_id),
  add constraint items_purpose_chk check (can_sell or can_purchase or can_make),
  add constraint items_pos_chk check (not show_in_pos or can_sell),
  add constraint items_image_path_chk check (image_path is null or image_path like organization_id::text || '/items/%');

-- Items bought before this migration were described by their purchase price only.
update public.items set can_purchase = true where purchase_price is not null or purchase_account_id is not null;

create table public.item_processes (
  organization_id uuid not null,
  item_id uuid not null,
  process_id uuid not null,
  primary key (item_id, process_id),
  foreign key (item_id, organization_id) references public.items (id, organization_id) on delete cascade,
  foreign key (process_id, organization_id) references public.processes (id, organization_id)
);
create index item_processes_process_idx on public.item_processes (process_id, organization_id);
alter table public.item_processes enable row level security;
create policy item_processes_select on public.item_processes for select to authenticated
  using (organization_id in (select private.user_org_ids()));
revoke insert, update, delete, truncate on public.item_processes from authenticated;

-- An account the item may post to: active, of the given types, in the organization.
create function private.require_item_account(p_organization_id uuid, p_account_id uuid, p_types public.account_type[], p_label text)
returns void
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if p_account_id is not null and not exists (
    select 1 from public.accounts where id = p_account_id and organization_id = p_organization_id and is_active
      and account_type = any (p_types)
  ) then
    raise exception 'Choose an active % account', p_label using errcode = 'LF005';
  end if;
end;
$$;

-- The item and its processes in one call.
--   p_item: { name, sku, item_type (service | non_inventory | inventory), unit, image_path,
--     can_sell, can_purchase, can_make, show_in_pos,
--     description, sales_price, sales_account_id, sales_tax_code_id,
--     purchase_description, purchase_price, purchase_account_id, purchase_tax_code_id, preferred_vendor_id }
--   p_process_ids: [uuid] (make items only)
-- Tracked items post purchases to Inventory and sales cost to Cost of Goods Sold.
create function public.save_item(p_organization_id uuid, p_item_id uuid, p_item jsonb, p_process_ids jsonb default '[]')
returns public.items
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_item public.items;
  v_type public.item_type := coalesce(p_item ->> 'item_type', 'service')::public.item_type;
  v_sell boolean := coalesce((p_item ->> 'can_sell')::boolean, true);
  v_purchase boolean := coalesce((p_item ->> 'can_purchase')::boolean, false);
  v_make boolean := coalesce((p_item ->> 'can_make')::boolean, false);
  v_sales_account uuid := case when v_sell then nullif(p_item ->> 'sales_account_id', '')::uuid end;
  v_purchase_account uuid := case when v_purchase then nullif(p_item ->> 'purchase_account_id', '')::uuid end;
  v_vendor uuid := case when v_purchase then nullif(p_item ->> 'preferred_vendor_id', '')::uuid end;
begin
  perform private.require_permission(p_organization_id, 'items.records.manage');
  if not (v_sell or v_purchase or v_make) then
    raise exception 'Choose what the item is for: sell, purchase or make' using errcode = 'LF005';
  end if;
  if v_type = 'service' and v_make then
    v_type := 'non_inventory';
  end if;
  perform private.require_item_account(p_organization_id, v_sales_account, array['income']::public.account_type[], 'income');
  if v_type <> 'inventory' then
    perform private.require_item_account(p_organization_id, v_purchase_account, array['expense', 'asset']::public.account_type[], 'expense or asset');
  end if;
  if v_vendor is not null and not exists (select 1 from public.contacts where id = v_vendor and organization_id = p_organization_id and is_vendor) then
    raise exception 'The preferred vendor must be a vendor' using errcode = 'LF005';
  end if;
  if p_item_id is not null then
    select * into v_item from public.items where id = p_item_id and organization_id = p_organization_id for update;
    if not found then
      raise exception 'Item not found' using errcode = 'LF005';
    end if;
    if v_item.item_type = 'inventory' and v_type <> 'inventory' and to_regclass('public.stock_movements') is not null
       and private.item_has_stock_movements(p_item_id) then
      raise exception 'This item already has stock movements; it stays tracked' using errcode = 'LF005';
    end if;
  else
    insert into public.items (organization_id, name, can_sell, can_purchase, can_make)
    values (p_organization_id, coalesce(nullif(trim(p_item ->> 'name'), ''), '?'), v_sell, v_purchase, v_make)
    returning * into v_item;
  end if;

  update public.items set
    name = trim(p_item ->> 'name'),
    sku = nullif(trim(p_item ->> 'sku'), ''),
    item_type = v_type,
    unit = nullif(trim(p_item ->> 'unit'), ''),
    image_path = nullif(p_item ->> 'image_path', ''),
    can_sell = v_sell,
    can_purchase = v_purchase,
    can_make = v_make,
    show_in_pos = v_sell and coalesce((p_item ->> 'show_in_pos')::boolean, false),
    description = case when v_sell then nullif(trim(p_item ->> 'description'), '') end,
    sales_price = case when v_sell then nullif(p_item ->> 'sales_price', '')::numeric end,
    sales_account_id = v_sales_account,
    sales_tax_code_id = case when v_sell then nullif(p_item ->> 'sales_tax_code_id', '')::uuid end,
    purchase_description = case when v_purchase then nullif(trim(p_item ->> 'purchase_description'), '') end,
    purchase_price = case when v_purchase then nullif(p_item ->> 'purchase_price', '')::numeric end,
    purchase_account_id = case when v_type = 'inventory' then null else v_purchase_account end,
    purchase_tax_code_id = case when v_purchase then nullif(p_item ->> 'purchase_tax_code_id', '')::uuid end,
    preferred_vendor_id = v_vendor,
    inventory_account_id = case when v_type = 'inventory' then coalesce(inventory_account_id, private.system_account(p_organization_id, 'inventory_asset')) end,
    cogs_account_id = case when v_type = 'inventory' then coalesce(cogs_account_id, private.system_account(p_organization_id, 'cogs')) end
  where id = v_item.id
  returning * into v_item;

  delete from public.item_processes where item_id = v_item.id;
  if v_make then
    insert into public.item_processes (organization_id, item_id, process_id)
    select p_organization_id, v_item.id, p.id
    from public.processes p
    where p.organization_id = p_organization_id
      and p.id in (select (jsonb_array_elements_text(coalesce(p_process_ids, '[]')))::uuid);
  end if;
  return v_item;
end;
$$;

-- Replaced in the stock migration once stock_movements exists.
create function private.item_has_stock_movements(p_item_id uuid)
returns boolean
language sql
stable
set search_path = ''
as $$ select false $$;

-- "Create new" next to the income account on the item form: a sales category under an income
-- account (e.g. 4000 Sales › Printed parts) or an account just for the item.
create function public.create_income_account(p_organization_id uuid, p_name text, p_parent_id uuid)
returns public.accounts
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_account public.accounts;
begin
  perform private.require_permission(p_organization_id, 'items.records.manage');
  if nullif(trim(p_name), '') is null then
    raise exception 'Enter a name for the account' using errcode = 'LF005';
  end if;
  if exists (select 1 from public.accounts where organization_id = p_organization_id and lower(name) = lower(trim(p_name))) then
    raise exception 'You already have an account named %', trim(p_name) using errcode = 'LF005';
  end if;
  perform private.require_item_account(p_organization_id, p_parent_id, array['income']::public.account_type[], 'income');
  insert into public.accounts (organization_id, code, name, account_type, account_subtype, parent_id, allow_manual_posting)
  values (p_organization_id, private.next_account_code(p_organization_id, 4020), trim(p_name), 'income', 'income', p_parent_id, true)
  returning * into v_account;
  return v_account;
end;
$$;

revoke execute on function public.add_unit_of_measure(uuid, text, text), public.save_process(uuid, uuid, jsonb),
  public.save_item(uuid, uuid, jsonb, jsonb), public.create_income_account(uuid, text, uuid) from public, anon;
grant execute on function public.add_unit_of_measure(uuid, text, text), public.save_process(uuid, uuid, jsonb),
  public.save_item(uuid, uuid, jsonb, jsonb), public.create_income_account(uuid, text, uuid) to authenticated;
