-- Phase 7, part 2: Fleet. Delivery vehicles (plate, driver, capacity), used on stock transfers,
-- and machines / equipment (the process they run and an hourly rate that production uses
-- instead of the process rate).

create type public.fleet_kind as enum ('vehicle', 'machine');
create type public.fleet_status as enum ('active', 'maintenance', 'retired');

create table public.fleet_assets (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations (id) on delete cascade,
  kind public.fleet_kind not null,
  name text not null check (length(trim(name)) > 0),
  status public.fleet_status not null default 'active',
  -- Vehicles
  plate_number text,
  driver_name text,
  capacity text,
  -- Machines
  process_id uuid,
  hourly_rate numeric(19, 4) check (hourly_rate is null or hourly_rate >= 0),
  notes text,
  created_at timestamptz not null default now(),
  created_by uuid default auth.uid(),
  updated_at timestamptz not null default now(),
  updated_by uuid,
  unique (id, organization_id),
  foreign key (process_id, organization_id) references public.processes (id, organization_id),
  check (kind = 'machine' or (process_id is null and hourly_rate is null)),
  check (kind = 'vehicle' or (plate_number is null and driver_name is null and capacity is null))
);
create unique index fleet_assets_name_idx on public.fleet_assets (organization_id, kind, lower(name));
create index fleet_assets_process_idx on public.fleet_assets (process_id, organization_id);
create trigger fleet_assets_set_updated before update on public.fleet_assets
  for each row execute function private.set_updated();
alter table public.fleet_assets enable row level security;
create policy fleet_assets_select on public.fleet_assets for select to authenticated
  using (organization_id in (select private.user_org_ids()));
revoke insert, update, delete, truncate on public.fleet_assets from authenticated;
select private.enable_audit('public.fleet_assets');

--   p_asset: { kind, name, status, plate_number, driver_name, capacity, process_id, hourly_rate, notes }
create function public.save_fleet_asset(p_organization_id uuid, p_asset_id uuid, p_asset jsonb)
returns public.fleet_assets
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_asset public.fleet_assets;
  v_kind public.fleet_kind := coalesce(p_asset ->> 'kind', 'vehicle')::public.fleet_kind;
  v_vehicle boolean := v_kind = 'vehicle';
begin
  perform private.require_permission(p_organization_id, 'inventory.fleet.manage');
  if nullif(trim(p_asset ->> 'name'), '') is null then
    raise exception 'Enter a name' using errcode = 'LF005';
  end if;
  if exists (select 1 from public.fleet_assets where organization_id = p_organization_id and kind = v_kind
             and lower(name) = lower(trim(p_asset ->> 'name')) and id is distinct from p_asset_id) then
    raise exception 'There is already a % named %', case when v_vehicle then 'vehicle' else 'machine' end, trim(p_asset ->> 'name')
      using errcode = 'LF005';
  end if;
  if p_asset_id is null then
    insert into public.fleet_assets (organization_id, kind, name) values (p_organization_id, v_kind, trim(p_asset ->> 'name'))
    returning * into v_asset;
  else
    select * into v_asset from public.fleet_assets where id = p_asset_id and organization_id = p_organization_id for update;
    if not found then
      raise exception 'Not found' using errcode = 'LF005';
    end if;
    if v_asset.kind <> v_kind then
      raise exception 'A vehicle stays a vehicle and a machine a machine' using errcode = 'LF005';
    end if;
  end if;
  update public.fleet_assets set
    name = trim(p_asset ->> 'name'),
    status = coalesce(p_asset ->> 'status', 'active')::public.fleet_status,
    plate_number = case when v_vehicle then nullif(upper(trim(p_asset ->> 'plate_number')), '') end,
    driver_name = case when v_vehicle then nullif(trim(p_asset ->> 'driver_name'), '') end,
    capacity = case when v_vehicle then nullif(trim(p_asset ->> 'capacity'), '') end,
    process_id = case when not v_vehicle then nullif(p_asset ->> 'process_id', '')::uuid end,
    hourly_rate = case when not v_vehicle then nullif(p_asset ->> 'hourly_rate', '')::numeric end,
    notes = nullif(trim(p_asset ->> 'notes'), '')
  where id = v_asset.id
  returning * into v_asset;
  return v_asset;
end;
$$;

revoke execute on function public.save_fleet_asset(uuid, uuid, jsonb) from public, anon;
grant execute on function public.save_fleet_asset(uuid, uuid, jsonb) to authenticated;
