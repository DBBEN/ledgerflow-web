-- Phase 7, part 3: warehouses and stock (ADR-0010, ARCHITECTURE §5.7, posting rules §8.4).
--
--   * Warehouses, with locations inside them (parent_id). Every organization has a default
--     warehouse; document lines without one use it.
--   * stock_movements: append-only, signed quantity and cost in the base currency, linked to
--     the document, its line and the journal entry that values it. Reversing an entry
--     (edit or void of the document) reverses its movements, so stock follows the ledger.
--   * Costing per organization: weighted average (default) or FIFO (cost_layers consumed by
--     outbound movements). The method can't change once stock has moved.
--   * Posting: when a document gets a new journal entry, private.apply_document_stock moves
--     the stock of its tracked items and adds the inventory lines:
--       bill / expense       in at the line's cost (the line account is the item's Inventory)
--       vendor credit        out at stock cost; the difference to the credited amount goes to COGS
--       invoice / receipt    out at stock cost: Dr COGS / Cr Inventory
--       credit note          back in at the current average cost: Dr Inventory / Cr COGS
--       adjustment           in or out: Inventory against the adjustment account
--       transfer order       out of one warehouse, into another at the same cost (Inventory to Inventory)
--   * Simplification (ARCHITECTURE §10): costs are taken from the stock as it stands when the
--     document posts; backdated documents don't recost later sales.

-- ---------------------------------------------------------------------------
-- Settings and permissions for the stock documents
-- ---------------------------------------------------------------------------
alter table public.organization_settings
  add column costing_method text not null default 'weighted_average' check (costing_method in ('weighted_average', 'fifo')),
  add column allow_negative_stock boolean not null default false;

-- ---------------------------------------------------------------------------
-- Warehouses
-- ---------------------------------------------------------------------------
create table public.warehouses (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations (id) on delete cascade,
  code text not null check (length(trim(code)) between 1 and 20),
  name text not null check (length(trim(name)) > 0),
  address text,
  parent_id uuid,
  is_default boolean not null default false,
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  created_by uuid default auth.uid(),
  updated_at timestamptz not null default now(),
  updated_by uuid,
  unique (id, organization_id),
  foreign key (parent_id, organization_id) references public.warehouses (id, organization_id),
  check (parent_id is null or parent_id <> id),
  check (not is_default or (is_active and parent_id is null))
);
create unique index warehouses_code_idx on public.warehouses (organization_id, lower(code));
create unique index warehouses_default_idx on public.warehouses (organization_id) where is_default;
create index warehouses_parent_idx on public.warehouses (parent_id, organization_id);
create trigger warehouses_set_updated before update on public.warehouses
  for each row execute function private.set_updated();
alter table public.warehouses enable row level security;
create policy warehouses_select on public.warehouses for select to authenticated
  using (organization_id in (select private.user_org_ids()));
revoke insert, update, delete, truncate on public.warehouses from authenticated;
select private.enable_audit('public.warehouses');

insert into public.warehouses (organization_id, code, name, is_default)
select id, 'MAIN', 'Main warehouse', true from public.organizations;

create function private.create_default_warehouse()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public.warehouses (organization_id, code, name, is_default) values (new.id, 'MAIN', 'Main warehouse', true);
  return new;
end;
$$;
create trigger organizations_default_warehouse after insert on public.organizations
  for each row execute function private.create_default_warehouse();

create function private.default_warehouse(p_organization_id uuid)
returns uuid
language sql
stable
security definer
set search_path = ''
as $$
  select id from public.warehouses where organization_id = p_organization_id and is_default;
$$;

--   p_warehouse: { code, name, address, parent_id, is_default, is_active }
create function public.save_warehouse(p_organization_id uuid, p_warehouse_id uuid, p_warehouse jsonb)
returns public.warehouses
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_wh public.warehouses;
  v_parent uuid := nullif(p_warehouse ->> 'parent_id', '')::uuid;
  v_default boolean := coalesce((p_warehouse ->> 'is_default')::boolean, false);
  v_active boolean := coalesce((p_warehouse ->> 'is_active')::boolean, true);
begin
  perform private.require_permission(p_organization_id, 'inventory.stock.manage');
  if nullif(trim(p_warehouse ->> 'code'), '') is null or nullif(trim(p_warehouse ->> 'name'), '') is null then
    raise exception 'Enter a code and a name' using errcode = 'LF005';
  end if;
  if exists (select 1 from public.warehouses where organization_id = p_organization_id
             and lower(code) = lower(trim(p_warehouse ->> 'code')) and id is distinct from p_warehouse_id) then
    raise exception 'The code % is already used', trim(p_warehouse ->> 'code') using errcode = 'LF005';
  end if;
  if v_parent is not null then
    if not exists (select 1 from public.warehouses where id = v_parent and organization_id = p_organization_id) then
      raise exception 'Choose a warehouse in this organization' using errcode = 'LF005';
    end if;
    -- No cycles: the parent may not sit under this warehouse.
    if p_warehouse_id is not null and exists (
      with recursive up as (
        select id, parent_id from public.warehouses where id = v_parent
        union all
        select w.id, w.parent_id from public.warehouses w join up on w.id = up.parent_id
      ) select 1 from up where id = p_warehouse_id
    ) then
      raise exception 'A location cannot sit inside itself' using errcode = 'LF005';
    end if;
    v_default := false;
  end if;
  if p_warehouse_id is null then
    insert into public.warehouses (organization_id, code, name)
    values (p_organization_id, trim(p_warehouse ->> 'code'), trim(p_warehouse ->> 'name'))
    returning * into v_wh;
  else
    select * into v_wh from public.warehouses where id = p_warehouse_id and organization_id = p_organization_id for update;
    if not found then
      raise exception 'Warehouse not found' using errcode = 'LF005';
    end if;
    if v_wh.is_default and (not v_default or not v_active) then
      raise exception 'Make another warehouse the default first' using errcode = 'LF005';
    end if;
    if not v_active and exists (
      select 1 from public.stock_movements where warehouse_id = v_wh.id group by item_id having sum(quantity) <> 0
    ) then
      raise exception 'Move or adjust the stock out of this warehouse before archiving it' using errcode = 'LF005';
    end if;
  end if;
  if v_default and not v_wh.is_default then
    update public.warehouses set is_default = false where organization_id = p_organization_id and is_default;
  end if;
  update public.warehouses set
    code = trim(p_warehouse ->> 'code'),
    name = trim(p_warehouse ->> 'name'),
    address = nullif(trim(p_warehouse ->> 'address'), ''),
    parent_id = v_parent,
    is_default = v_default,
    is_active = v_active
  where id = v_wh.id
  returning * into v_wh;
  return v_wh;
end;
$$;

-- ---------------------------------------------------------------------------
-- Lines: warehouse (and destination for transfers), direction for adjustments
-- ---------------------------------------------------------------------------
alter table public.document_lines
  add column warehouse_id uuid,
  add column to_warehouse_id uuid,
  add column stock_direction text check (stock_direction in ('in', 'out')),
  add constraint document_lines_warehouse_fk foreign key (warehouse_id, organization_id) references public.warehouses (id, organization_id),
  add constraint document_lines_to_warehouse_fk foreign key (to_warehouse_id, organization_id) references public.warehouses (id, organization_id);

-- Transfers can name the delivery vehicle.
alter table public.documents
  add column vehicle_id uuid,
  add constraint documents_vehicle_fk foreign key (vehicle_id, organization_id) references public.fleet_assets (id, organization_id);

-- ---------------------------------------------------------------------------
-- Stock movements and FIFO cost layers
-- ---------------------------------------------------------------------------
create table public.stock_movements (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null,
  item_id uuid not null,
  warehouse_id uuid not null,
  document_id uuid not null,
  document_line_id uuid,
  journal_entry_id uuid not null,
  movement_date date not null,
  kind text not null check (kind in ('purchase', 'purchase_return', 'sale', 'sale_return', 'adjustment', 'transfer', 'production', 'reversal')),
  quantity numeric(19, 6) not null check (quantity <> 0),
  -- Base currency; same sign as the quantity.
  total_cost numeric(19, 4) not null,
  reverses_movement_id uuid,
  created_at timestamptz not null default now(),
  created_by uuid default auth.uid(),
  unique (id, organization_id),
  foreign key (item_id, organization_id) references public.items (id, organization_id),
  foreign key (warehouse_id, organization_id) references public.warehouses (id, organization_id),
  foreign key (document_id, organization_id) references public.documents (id, organization_id),
  foreign key (document_line_id) references public.document_lines (id) on delete set null,
  foreign key (journal_entry_id, organization_id) references public.journal_entries (id, organization_id),
  foreign key (reverses_movement_id, organization_id) references public.stock_movements (id, organization_id),
  check (total_cost = 0 or sign(total_cost) = sign(quantity))
);
create index stock_movements_item_idx on public.stock_movements (item_id, warehouse_id, organization_id);
create index stock_movements_document_idx on public.stock_movements (document_id, organization_id);
create index stock_movements_entry_idx on public.stock_movements (journal_entry_id);
create unique index stock_movements_reverses_idx on public.stock_movements (reverses_movement_id) where reverses_movement_id is not null;
alter table public.stock_movements enable row level security;
create policy stock_movements_select on public.stock_movements for select to authenticated
  using (organization_id in (select private.user_org_ids()));
revoke insert, update, delete, truncate on public.stock_movements from authenticated;

create function private.stock_movements_append_only()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  -- Only the FK action clearing document_line_id when an edit replaces the line.
  if tg_op = 'UPDATE' and old.document_line_id is not null and new.document_line_id is null
     and (to_jsonb(new) - 'document_line_id') = (to_jsonb(old) - 'document_line_id') then
    return new;
  end if;
  raise exception 'Stock movements cannot be changed; void or edit the document instead' using errcode = 'LF003';
end;
$$;
create trigger stock_movements_append_only before update or delete on public.stock_movements
  for each row execute function private.stock_movements_append_only();

create table public.cost_layers (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null,
  movement_id uuid not null unique,
  item_id uuid not null,
  warehouse_id uuid not null,
  layer_date date not null,
  quantity numeric(19, 6) not null check (quantity > 0),
  remaining numeric(19, 6) not null check (remaining >= 0 and remaining <= quantity),
  unit_cost numeric(19, 6) not null check (unit_cost >= 0),
  created_at timestamptz not null default now(),
  unique (id, organization_id),
  foreign key (movement_id, organization_id) references public.stock_movements (id, organization_id),
  foreign key (item_id, organization_id) references public.items (id, organization_id),
  foreign key (warehouse_id, organization_id) references public.warehouses (id, organization_id)
);
create index cost_layers_open_idx on public.cost_layers (item_id, warehouse_id, layer_date, created_at) where remaining > 0;

create table public.cost_layer_consumptions (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null,
  cost_layer_id uuid not null,
  movement_id uuid not null,
  quantity numeric(19, 6) not null check (quantity > 0),
  cost numeric(19, 4) not null check (cost >= 0),
  foreign key (cost_layer_id, organization_id) references public.cost_layers (id, organization_id),
  foreign key (movement_id, organization_id) references public.stock_movements (id, organization_id)
);
create index cost_layer_consumptions_movement_idx on public.cost_layer_consumptions (movement_id);
alter table public.cost_layers enable row level security;
alter table public.cost_layer_consumptions enable row level security;
create policy cost_layers_select on public.cost_layers for select to authenticated
  using (organization_id in (select private.user_org_ids()));
create policy cost_layer_consumptions_select on public.cost_layer_consumptions for select to authenticated
  using (organization_id in (select private.user_org_ids()));
revoke insert, update, delete, truncate on public.cost_layers, public.cost_layer_consumptions from authenticated;

create or replace function private.item_has_stock_movements(p_item_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$ select exists (select 1 from public.stock_movements where item_id = p_item_id) $$;

-- ---------------------------------------------------------------------------
-- Costing
-- ---------------------------------------------------------------------------
create function private.stock_level(p_item_id uuid, p_warehouse_id uuid, out quantity numeric, out value numeric)
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce(sum(m.quantity), 0), coalesce(sum(m.total_cost), 0)
  from public.stock_movements m where m.item_id = p_item_id and m.warehouse_id = p_warehouse_id;
$$;

-- Unit cost for stock coming back or going out when the warehouse has none: the average on
-- hand, else the last inbound cost anywhere, else the item's cost price.
create function private.current_unit_cost(p_item_id uuid, p_warehouse_id uuid)
returns numeric
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_qty numeric;
  v_value numeric;
  v_cost numeric;
begin
  select quantity, value into v_qty, v_value from private.stock_level(p_item_id, p_warehouse_id);
  if v_qty > 0 then
    return v_value / v_qty;
  end if;
  select m.total_cost / m.quantity into v_cost from public.stock_movements m
  where m.item_id = p_item_id and m.quantity > 0 and m.reverses_movement_id is null
  order by m.created_at desc limit 1;
  if v_cost is not null then
    return v_cost;
  end if;
  return coalesce((select purchase_price from public.items where id = p_item_id), 0);
end;
$$;

create function private.record_inbound(
  p_organization_id uuid, p_item_id uuid, p_warehouse_id uuid, p_quantity numeric, p_cost numeric,
  p_date date, p_document_id uuid, p_line_id uuid, p_entry_id uuid, p_kind text
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_movement uuid;
begin
  insert into public.stock_movements
    (organization_id, item_id, warehouse_id, document_id, document_line_id, journal_entry_id, movement_date, kind, quantity, total_cost)
  values (p_organization_id, p_item_id, p_warehouse_id, p_document_id, p_line_id, p_entry_id, p_date, p_kind, p_quantity, round(p_cost, 4))
  returning id into v_movement;
  if (select costing_method from public.organization_settings where organization_id = p_organization_id) = 'fifo' then
    insert into public.cost_layers (organization_id, movement_id, item_id, warehouse_id, layer_date, quantity, remaining, unit_cost)
    values (p_organization_id, v_movement, p_item_id, p_warehouse_id, p_date, p_quantity, p_quantity, round(p_cost, 4) / p_quantity);
  end if;
end;
$$;

-- Takes p_quantity out of the warehouse at stock cost and returns that cost (positive).
create function private.record_outbound(
  p_organization_id uuid, p_item_id uuid, p_warehouse_id uuid, p_quantity numeric,
  p_date date, p_document_id uuid, p_line_id uuid, p_entry_id uuid, p_kind text
)
returns numeric
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_settings public.organization_settings;
  v_qty numeric;
  v_value numeric;
  v_cost numeric := 0;
  v_left numeric := p_quantity;
  v_take numeric;
  v_movement uuid;
  v_layers jsonb := '[]';
  r record;
begin
  select * into v_settings from public.organization_settings where organization_id = p_organization_id;
  select quantity, value into v_qty, v_value from private.stock_level(p_item_id, p_warehouse_id);
  if v_qty < p_quantity and not v_settings.allow_negative_stock then
    raise exception 'Not enough % in % (on hand %, needed %)',
      (select name from public.items where id = p_item_id), (select name from public.warehouses where id = p_warehouse_id),
      trim(trailing '.' from trim(trailing '0' from v_qty::text)), trim(trailing '.' from trim(trailing '0' from p_quantity::text))
      using errcode = 'LF005';
  end if;

  if v_settings.costing_method = 'fifo' then
    for r in
      select id, remaining, unit_cost from public.cost_layers
      where item_id = p_item_id and warehouse_id = p_warehouse_id and remaining > 0
      order by layer_date, created_at
      for update
    loop
      exit when v_left <= 0;
      v_take := least(v_left, r.remaining);
      update public.cost_layers set remaining = remaining - v_take where id = r.id;
      v_layers := v_layers || jsonb_build_object('layer', r.id, 'quantity', v_take, 'cost', round(v_take * r.unit_cost, 4));
      v_cost := v_cost + round(v_take * r.unit_cost, 4);
      v_left := v_left - v_take;
    end loop;
    if v_left > 0 then
      v_cost := v_cost + round(v_left * private.current_unit_cost(p_item_id, p_warehouse_id), 4);
    end if;
  elsif v_qty > 0 and p_quantity >= v_qty then
    -- Everything left goes: take the whole value so no cents stay behind.
    v_cost := v_value + round((p_quantity - v_qty) * (v_value / v_qty), 4);
  elsif v_qty > 0 then
    v_cost := round(p_quantity * v_value / v_qty, 4);
  else
    v_cost := round(p_quantity * private.current_unit_cost(p_item_id, p_warehouse_id), 4);
  end if;
  v_cost := greatest(v_cost, 0);

  insert into public.stock_movements
    (organization_id, item_id, warehouse_id, document_id, document_line_id, journal_entry_id, movement_date, kind, quantity, total_cost)
  values (p_organization_id, p_item_id, p_warehouse_id, p_document_id, p_line_id, p_entry_id, p_date, p_kind, -p_quantity, -v_cost)
  returning id into v_movement;
  insert into public.cost_layer_consumptions (organization_id, cost_layer_id, movement_id, quantity, cost)
  select p_organization_id, (x ->> 'layer')::uuid, v_movement, (x ->> 'quantity')::numeric, (x ->> 'cost')::numeric
  from jsonb_array_elements(v_layers) x;
  return v_cost;
end;
$$;

-- Reverses the movements valued in p_entry_id (called by reverse_entry). FIFO: stock taken
-- from layers goes back to them; stock that came in must still be there to go back out.
create function private.reverse_entry_stock(p_entry_id uuid, p_reversal_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  m record;
  v_layer public.cost_layers;
begin
  for m in
    select * from public.stock_movements s
    where s.journal_entry_id = p_entry_id
      and not exists (select 1 from public.stock_movements r where r.reverses_movement_id = s.id)
    order by s.created_at desc
  loop
    if m.quantity > 0 then
      select * into v_layer from public.cost_layers where movement_id = m.id for update;
      if found then
        if v_layer.remaining < m.quantity then
          raise exception 'Some of % from this document has already been used; void or edit the later documents first',
            (select name from public.items where id = m.item_id) using errcode = 'LF004';
        end if;
        update public.cost_layers set remaining = remaining - m.quantity where id = v_layer.id;
      end if;
    else
      update public.cost_layers l set remaining = l.remaining + c.quantity
      from public.cost_layer_consumptions c where c.movement_id = m.id and l.id = c.cost_layer_id;
    end if;
    insert into public.stock_movements
      (organization_id, item_id, warehouse_id, document_id, document_line_id, journal_entry_id, movement_date, kind,
       quantity, total_cost, reverses_movement_id)
    values (m.organization_id, m.item_id, m.warehouse_id, m.document_id, m.document_line_id, p_reversal_id, m.movement_date,
            'reversal', -m.quantity, -m.total_cost, m.id);
  end loop;
end;
$$;

-- ---------------------------------------------------------------------------
-- Posting: stock and inventory lines for a document's new entry
-- ---------------------------------------------------------------------------
create function private.apply_document_stock(p_document public.documents)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_org uuid := p_document.organization_id;
  v_entry uuid := p_document.current_entry_id;
  v_rate numeric := coalesce(p_document.exchange_rate, 1);
  v_n integer;
  v_cost numeric;
  v_net numeric;
  v_adjust uuid;
  r record;
begin
  if p_document.is_opening or v_entry is null
     or p_document.document_type not in ('invoice', 'sales_receipt', 'credit_note', 'bill', 'expense', 'vendor_credit',
                                         'inventory_adjustment', 'transfer_order') then
    return;
  end if;
  select coalesce(max(line_no), 0) into v_n from public.journal_lines where journal_entry_id = v_entry;

  for r in
    select l.id, l.quantity, l.net_amount, l.unit_price, l.stock_direction, l.account_id,
           coalesce(l.warehouse_id, private.default_warehouse(v_org)) as warehouse_id, l.to_warehouse_id,
           i.id as item_id, i.name as item_name, i.inventory_account_id, i.cogs_account_id
    from public.document_lines l join public.items i on i.id = l.item_id
    where l.document_id = p_document.id and i.item_type = 'inventory'
    order by l.line_no
  loop
    if r.quantity is null then
      raise exception 'Enter a quantity for %', r.item_name using errcode = 'LF005';
    end if;
    case p_document.document_type
      when 'bill', 'expense' then
        perform private.record_inbound(v_org, r.item_id, r.warehouse_id, r.quantity, private.to_base(r.net_amount, v_rate),
                                       p_document.document_date, p_document.id, r.id, v_entry, 'purchase');
      when 'vendor_credit' then
        v_net := private.to_base(r.net_amount, v_rate);
        v_cost := private.record_outbound(v_org, r.item_id, r.warehouse_id, r.quantity, p_document.document_date,
                                          p_document.id, r.id, v_entry, 'purchase_return');
        -- The line already credits Inventory with the amount credited; bring it to stock cost.
        if v_net <> v_cost then
          v_n := private.add_line_fc(v_entry, v_org, v_n, r.inventory_account_id, v_net - v_cost, round((v_net - v_cost) / v_rate, 2), 'Returned at stock cost');
          v_n := private.add_line_fc(v_entry, v_org, v_n, r.cogs_account_id, v_cost - v_net, round((v_cost - v_net) / v_rate, 2), 'Returned at stock cost');
        end if;
      when 'invoice', 'sales_receipt' then
        v_cost := private.record_outbound(v_org, r.item_id, r.warehouse_id, r.quantity, p_document.document_date,
                                          p_document.id, r.id, v_entry, 'sale');
        if v_cost <> 0 then
          v_n := private.add_line_fc(v_entry, v_org, v_n, r.cogs_account_id, v_cost, round(v_cost / v_rate, 2), r.item_name);
          v_n := private.add_line_fc(v_entry, v_org, v_n, r.inventory_account_id, -v_cost, -round(v_cost / v_rate, 2), r.item_name);
        end if;
      when 'credit_note' then
        v_cost := round(r.quantity * private.current_unit_cost(r.item_id, r.warehouse_id), 4);
        perform private.record_inbound(v_org, r.item_id, r.warehouse_id, r.quantity, v_cost, p_document.document_date,
                                       p_document.id, r.id, v_entry, 'sale_return');
        if v_cost <> 0 then
          v_n := private.add_line_fc(v_entry, v_org, v_n, r.inventory_account_id, v_cost, round(v_cost / v_rate, 2), r.item_name);
          v_n := private.add_line_fc(v_entry, v_org, v_n, r.cogs_account_id, -v_cost, -round(v_cost / v_rate, 2), r.item_name);
        end if;
      when 'inventory_adjustment' then
        v_adjust := coalesce(r.account_id, private.system_account(v_org, 'inventory_adjustment'));
        if r.stock_direction = 'in' then
          v_cost := round(r.quantity * coalesce(r.unit_price, private.current_unit_cost(r.item_id, r.warehouse_id)), 4);
          perform private.record_inbound(v_org, r.item_id, r.warehouse_id, r.quantity, v_cost, p_document.document_date,
                                         p_document.id, r.id, v_entry, 'adjustment');
          v_n := private.add_line_fc(v_entry, v_org, v_n, r.inventory_account_id, v_cost, v_cost, r.item_name);
          v_n := private.add_line_fc(v_entry, v_org, v_n, v_adjust, -v_cost, -v_cost, r.item_name);
        else
          v_cost := private.record_outbound(v_org, r.item_id, r.warehouse_id, r.quantity, p_document.document_date,
                                            p_document.id, r.id, v_entry, 'adjustment');
          v_n := private.add_line_fc(v_entry, v_org, v_n, v_adjust, v_cost, v_cost, r.item_name);
          v_n := private.add_line_fc(v_entry, v_org, v_n, r.inventory_account_id, -v_cost, -v_cost, r.item_name);
        end if;
      when 'transfer_order' then
        v_cost := private.record_outbound(v_org, r.item_id, r.warehouse_id, r.quantity, p_document.document_date,
                                          p_document.id, r.id, v_entry, 'transfer');
        perform private.record_inbound(v_org, r.item_id, r.to_warehouse_id, r.quantity, v_cost, p_document.document_date,
                                       p_document.id, r.id, v_entry, 'transfer');
        -- Same account on both sides: the entry records the move without changing balances.
        v_n := private.add_line_fc(v_entry, v_org, v_n, r.inventory_account_id, greatest(v_cost, 0.0001), greatest(v_cost, 0.0001), r.item_name);
        v_n := private.add_line_fc(v_entry, v_org, v_n, r.inventory_account_id, -greatest(v_cost, 0.0001), -greatest(v_cost, 0.0001), r.item_name);
    end case;
  end loop;
end;
$$;

create function private.documents_apply_stock()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform private.apply_document_stock(new);
  return null;
end;
$$;
create trigger documents_apply_stock
  after update of current_entry_id on public.documents
  for each row
  when (new.current_entry_id is not null and new.current_entry_id is distinct from old.current_entry_id)
  execute function private.documents_apply_stock();

-- Lines of tracked items on purchase documents post to the item's Inventory account.
create function private.inventory_line_accounts(p_organization_id uuid, p_lines jsonb)
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce(jsonb_agg(
    case when i.item_type = 'inventory' then e.value || jsonb_build_object('account_id', i.inventory_account_id) else e.value end
    order by e.ord), '[]')
  from jsonb_array_elements(coalesce(p_lines, '[]')) with ordinality as e (value, ord)
  left join public.items i on i.id = nullif(e.value ->> 'item_id', '')::uuid and i.organization_id = p_organization_id;
$$;

create function private.is_tracked_item(p_item_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$ select coalesce((select item_type = 'inventory' from public.items where id = p_item_id), false) $$;

-- ---------------------------------------------------------------------------
-- Patched copies of existing functions
-- ---------------------------------------------------------------------------

-- Reversing an entry reverses the stock it moved.
create or replace function private.reverse_entry(p_entry_id uuid)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_entry public.journal_entries;
  v_reversal uuid;
begin
  select * into v_entry from public.journal_entries where id = p_entry_id;
  if v_entry.reversed_by_entry_id is not null then
    raise exception 'Journal entry % is already reversed', p_entry_id using errcode = 'LF004';
  end if;

  insert into public.journal_entries
    (organization_id, document_id, entry_kind, entry_date, currency_code, exchange_rate, reverses_entry_id, memo)
  values (v_entry.organization_id, v_entry.document_id, 'reversal', v_entry.entry_date, v_entry.currency_code,
          v_entry.exchange_rate, v_entry.id, v_entry.memo)
  returning id into v_reversal;

  insert into public.journal_lines
    (organization_id, journal_entry_id, line_no, account_id, debit, credit, fc_debit, fc_credit, description,
     tax_code_id, branch_id, contact_id, open_item_document_id)
  select organization_id, v_reversal, line_no, account_id, credit, debit, fc_credit, fc_debit, description,
         tax_code_id, branch_id, contact_id, open_item_document_id
  from public.journal_lines where journal_entry_id = v_entry.id;

  perform private.reverse_entry_stock(v_entry.id, v_reversal);
  update public.journal_entries set reversed_by_entry_id = v_reversal where id = v_entry.id;
  return v_reversal;
end;
$$;

create or replace function private.document_permission(p_document_type public.document_type, p_action text)
returns text
language sql
immutable
set search_path = ''
as $$
  select case
    when p_document_type in ('journal', 'opening_balance') then private.journal_permission(p_document_type, p_action)
    when p_document_type in ('quote', 'sales_order', 'invoice', 'sales_receipt', 'credit_note', 'customer_payment', 'customer_refund')
      then 'sales.documents.' || p_action
    when p_document_type in ('purchase_order', 'bill', 'vendor_credit', 'vendor_payment', 'vendor_refund', 'expense')
      then 'purchases.documents.' || p_action
    when p_document_type in ('transfer', 'bank_deposit') then 'banking.transactions.manage'
    when p_document_type in ('inventory_adjustment', 'transfer_order') then 'inventory.stock.manage'
    when p_document_type in ('assembly_order', 'work_order') then 'inventory.production.manage'
    else 'accountant.journals.' || p_action
  end;
$$;

-- Sales lines carry the warehouse the goods leave from.
create or replace function public.save_sales_document(
  p_organization_id uuid,
  p_document_id uuid,
  p_document_type public.document_type,
  p_header jsonb,
  p_lines jsonb,
  p_post boolean default false
)
returns public.documents
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_org public.organizations;
  v_doc public.documents;
  v_contact public.contacts;
  v_date date := nullif(p_header ->> 'document_date', '')::date;
  v_opening boolean := coalesce((p_header ->> 'is_opening')::boolean, false) and p_document_type = 'invoice';
  v_terms uuid := nullif(p_header ->> 'payment_terms_id', '')::uuid;
  v_was_posted boolean := false;
  v_credit_for uuid := nullif(p_header ->> 'credit_for_invoice_id', '')::uuid;
  v_cash uuid := nullif(p_header ->> 'cash_account_id', '')::uuid;
  v_contact_id uuid := nullif(p_header ->> 'contact_id', '')::uuid;
  v_currency text;
  v_rate numeric;
  v_branch uuid;
  r record;
begin
  if p_document_type not in ('quote', 'sales_order', 'invoice', 'sales_receipt', 'credit_note') then
    raise exception 'save_sales_document handles quotes, sales orders, invoices, sales receipts and credit notes' using errcode = 'LF005';
  end if;
  perform private.require_permission(p_organization_id, private.document_permission(p_document_type, 'create'));
  select * into v_org from public.organizations where id = p_organization_id;
  -- A sales receipt may be for a walk-in customer (no contact).
  if p_document_type <> 'sales_receipt' or v_contact_id is not null then
    v_contact := private.require_customer(p_organization_id, v_contact_id);
  end if;
  if p_document_type = 'sales_receipt' then
    perform private.require_money_account(p_organization_id, v_cash);
  end if;

  if v_date is null then
    raise exception 'Choose a date' using errcode = 'LF005';
  end if;
  if not v_opening and v_date < v_org.books_start_date then
    raise exception 'The date must be on or after the books start date (%)', v_org.books_start_date using errcode = 'LF005';
  end if;
  if v_opening and v_date >= v_org.books_start_date then
    raise exception 'Opening invoices are dated before the books start date (%)', v_org.books_start_date using errcode = 'LF005';
  end if;
  select x.currency_code, x.exchange_rate into v_currency, v_rate
  from private.document_rate(p_organization_id, v_contact, v_date, p_header ->> 'exchange_rate') x;

  if jsonb_typeof(coalesce(p_lines, '[]')) <> 'array' then
    raise exception 'Lines must be an array' using errcode = 'LF005';
  end if;
  for r in
    select e.ord, x.*, a.id as found_account, a.is_active as account_active, a.account_type,
           i.id as found_item, i.is_active as item_active
    from jsonb_array_elements(coalesce(p_lines, '[]')) with ordinality as e (value, ord)
    cross join lateral jsonb_to_record(e.value) as x (
      item_id uuid, description text, quantity numeric, unit_price numeric, discount_rate numeric,
      account_id uuid, tax_code_id uuid, withholding_code_id uuid)
    left join public.accounts a on a.id = x.account_id and a.organization_id = p_organization_id
    left join public.items i on i.id = x.item_id and i.organization_id = p_organization_id
  loop
    if r.item_id is not null and (r.found_item is null or not r.item_active) then
      raise exception 'Line %: the item is missing or archived', r.ord using errcode = 'LF005';
    end if;
    if r.item_id is null and nullif(trim(r.description), '') is null then
      raise exception 'Line %: choose an item or enter a description', r.ord using errcode = 'LF005';
    end if;
    if coalesce(r.quantity, 0) <= 0 then
      raise exception 'Line %: quantity must be more than zero', r.ord using errcode = 'LF005';
    end if;
    if coalesce(r.unit_price, -1) < 0 then
      raise exception 'Line %: enter a rate of zero or more', r.ord using errcode = 'LF005';
    end if;
    if coalesce(r.discount_rate, 0) < 0 or coalesce(r.discount_rate, 0) >= 1 then
      raise exception 'Line %: discount must be between 0%% and 100%%', r.ord using errcode = 'LF005';
    end if;
    if not v_opening then
      if r.found_account is null then
        raise exception 'Line %: choose an income account', r.ord using errcode = 'LF005';
      end if;
      if not r.account_active or r.account_type <> 'income' then
        raise exception 'Line %: the account must be an active income account', r.ord using errcode = 'LF005';
      end if;
    end if;
  end loop;

  select id into v_branch from public.branches where organization_id = p_organization_id and is_head_office;

  if p_document_id is null then
    insert into public.documents (organization_id, document_type, status, document_date, contact_id, branch_id, currency_code, exchange_rate)
    values (p_organization_id, p_document_type, 'draft', v_date, v_contact.id, v_branch, v_currency, v_rate)
    returning * into v_doc;
    if v_credit_for is not null then
      if not exists (select 1 from public.documents where id = v_credit_for and organization_id = p_organization_id
                     and document_type = 'invoice' and contact_id = v_contact.id) then
        raise exception 'The original invoice belongs to another customer' using errcode = 'LF005';
      end if;
      insert into public.document_relations (organization_id, from_document_id, to_document_id, relation)
      values (p_organization_id, v_credit_for, v_doc.id, 'credit_for');
    end if;
  else
    select * into v_doc from public.documents where id = p_document_id for update;
    if not found or v_doc.organization_id <> p_organization_id or v_doc.document_type <> p_document_type then
      raise exception 'Document not found' using errcode = 'LF005';
    end if;
    if v_doc.status = 'pending_approval' then
      raise exception 'This document is waiting for approval; withdraw it to make changes' using errcode = 'LF004';
    end if;
    if v_doc.status = 'void' or (v_doc.document_type in ('quote', 'sales_order') and v_doc.status in ('closed', 'declined')) then
      raise exception 'A % document cannot be edited', v_doc.status using errcode = 'LF004';
    end if;
    v_was_posted := v_doc.document_type not in ('quote', 'sales_order') and v_doc.status <> 'draft';
    if v_was_posted then
      perform private.require_permission(p_organization_id, private.document_permission(p_document_type, 'post'));
      if v_contact.id is distinct from v_doc.contact_id and exists (
        select 1 from public.allocations where reversed_at is null
          and (source_document_id = v_doc.id or target_document_id = v_doc.id)
      ) then
        raise exception 'Remove the payments and credits applied to this document before changing the customer'
          using errcode = 'LF004';
      end if;
      perform private.guard_rate_change(v_doc, v_currency, v_rate);
    end if;
  end if;

  update public.documents set
    contact_id = v_contact.id,
    document_date = v_date,
    currency_code = v_currency,
    exchange_rate = v_rate,
    due_date = case when p_document_type = 'invoice'
                    then coalesce(nullif(p_header ->> 'due_date', '')::date, private.due_date(v_terms, v_date))
                    when p_document_type = 'sales_order' then nullif(p_header ->> 'due_date', '')::date end,
    expiry_date = case when p_document_type = 'quote' then nullif(p_header ->> 'expiry_date', '')::date end,
    payment_terms_id = case when p_document_type = 'sales_receipt' then null else v_terms end,
    cash_account_id = case when p_document_type = 'sales_receipt' then v_cash end,
    payment_method = case when p_document_type = 'sales_receipt' then nullif(trim(p_header ->> 'payment_method'), '') end,
    reference = nullif(trim(p_header ->> 'reference'), ''),
    notes = nullif(trim(p_header ->> 'notes'), ''),
    terms_text = nullif(trim(p_header ->> 'terms_text'), ''),
    prices_include_tax = coalesce((p_header ->> 'prices_include_tax')::boolean, false),
    is_opening = v_opening
  where id = v_doc.id;

  delete from public.document_lines where document_id = v_doc.id;
  insert into public.document_lines
    (organization_id, document_id, line_no, item_id, description, quantity, unit_price, discount_rate, account_id,
     tax_code_id, withholding_code_id, branch_id, warehouse_id)
  select p_organization_id, v_doc.id, e.ord, x.item_id, nullif(trim(x.description), ''), x.quantity, x.unit_price,
         coalesce(x.discount_rate, 0), x.account_id, x.tax_code_id, x.withholding_code_id, v_branch,
         (select w.id from public.warehouses w where w.id = x.warehouse_id and w.organization_id = p_organization_id and w.is_active)
  from jsonb_array_elements(coalesce(p_lines, '[]')) with ordinality as e (value, ord)
  cross join lateral jsonb_to_record(e.value) as x (
    item_id uuid, description text, quantity numeric, unit_price numeric, discount_rate numeric,
    account_id uuid, tax_code_id uuid, withholding_code_id uuid, warehouse_id uuid);

  v_doc := private.calculate_document(v_doc.id);

  if v_was_posted then
    perform private.reverse_entry(v_doc.current_entry_id);
    update public.documents set
      current_entry_id = private.build_sales_entry(v_doc),
      contact_snapshot = private.contact_snapshot(contact_id)
    where id = v_doc.id;
    if (p_document_type = 'invoice' and private.open_balance(v_doc.id) < 0)
       or (p_document_type = 'credit_note' and private.open_balance(v_doc.id) > 0) then
      raise exception 'The new total is less than the amount already paid or applied' using errcode = 'LF004';
    end if;
    perform private.refresh_document_balance(v_doc.id);
  elsif p_post and p_document_type = 'sales_order' and v_doc.status = 'draft' then
    perform private.require_permission(p_organization_id, private.document_permission(p_document_type, 'post'));
    perform private.confirm_sales_order(v_doc.id);
  elsif p_post and p_document_type not in ('quote', 'sales_order') then
    perform private.require_permission(p_organization_id, private.document_permission(p_document_type, 'post'));
    perform private.post_sales_document(v_doc.id);
  end if;

  select * into v_doc from public.documents where id = v_doc.id;
  return v_doc;
end;
$$;

-- Purchase lines of tracked items post to the item's Inventory account and carry the
-- warehouse the goods arrive in.
create or replace function public.save_purchase_document(
  p_organization_id uuid,
  p_document_id uuid,
  p_document_type public.document_type,
  p_header jsonb,
  p_lines jsonb,
  p_post boolean default false
)
returns public.documents
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_org public.organizations;
  v_doc public.documents;
  v_contact public.contacts;
  v_contact_id uuid := nullif(p_header ->> 'contact_id', '')::uuid;
  v_date date := nullif(p_header ->> 'document_date', '')::date;
  v_opening boolean := coalesce((p_header ->> 'is_opening')::boolean, false) and p_document_type = 'bill';
  v_terms uuid := nullif(p_header ->> 'payment_terms_id', '')::uuid;
  v_cash uuid := nullif(p_header ->> 'cash_account_id', '')::uuid;
  v_credit_for uuid := nullif(p_header ->> 'credit_for_bill_id', '')::uuid;
  v_was_posted boolean := false;
  v_currency text;
  v_rate numeric;
  v_branch uuid;
  r record;
begin
  p_lines := private.inventory_line_accounts(p_organization_id, p_lines);
  if p_document_type not in ('purchase_order', 'bill', 'expense', 'vendor_credit') then
    raise exception 'save_purchase_document handles purchase orders, bills, expenses and vendor credits' using errcode = 'LF005';
  end if;
  perform private.require_permission(p_organization_id, private.document_permission(p_document_type, 'create'));
  select * into v_org from public.organizations where id = p_organization_id;
  if p_document_type <> 'expense' or v_contact_id is not null then
    v_contact := private.require_vendor(p_organization_id, v_contact_id);
  end if;

  if v_date is null then
    raise exception 'Choose a date' using errcode = 'LF005';
  end if;
  if not v_opening and v_date < v_org.books_start_date then
    raise exception 'The date must be on or after the books start date (%)', v_org.books_start_date using errcode = 'LF005';
  end if;
  if v_opening and v_date >= v_org.books_start_date then
    raise exception 'Opening bills are dated before the books start date (%)', v_org.books_start_date using errcode = 'LF005';
  end if;
  select x.currency_code, x.exchange_rate into v_currency, v_rate
  from private.document_rate(p_organization_id, v_contact, v_date, p_header ->> 'exchange_rate') x;
  if p_document_type = 'expense' then
    perform private.require_paid_through_account(p_organization_id, v_cash);
  end if;

  if jsonb_typeof(coalesce(p_lines, '[]')) <> 'array' then
    raise exception 'Lines must be an array' using errcode = 'LF005';
  end if;
  for r in
    select e.ord, x.*, a.id as found_account, a.is_active as account_active, a.account_type, a.account_subtype,
           a.system_key, i.id as found_item, i.is_active as item_active
    from jsonb_array_elements(coalesce(p_lines, '[]')) with ordinality as e (value, ord)
    cross join lateral jsonb_to_record(e.value) as x (
      item_id uuid, description text, quantity numeric, unit_price numeric, discount_rate numeric,
      account_id uuid, tax_code_id uuid, withholding_code_id uuid)
    left join public.accounts a on a.id = x.account_id and a.organization_id = p_organization_id
    left join public.items i on i.id = x.item_id and i.organization_id = p_organization_id
  loop
    if r.item_id is not null and (r.found_item is null or not r.item_active) then
      raise exception 'Line %: the item is missing or archived', r.ord using errcode = 'LF005';
    end if;
    if r.item_id is null and nullif(trim(r.description), '') is null then
      raise exception 'Line %: choose an item or enter a description', r.ord using errcode = 'LF005';
    end if;
    if coalesce(r.quantity, 0) <= 0 then
      raise exception 'Line %: quantity must be more than zero', r.ord using errcode = 'LF005';
    end if;
    if coalesce(r.unit_price, -1) < 0 then
      raise exception 'Line %: enter a rate of zero or more', r.ord using errcode = 'LF005';
    end if;
    if coalesce(r.discount_rate, 0) < 0 or coalesce(r.discount_rate, 0) >= 1 then
      raise exception 'Line %: discount must be between 0%% and 100%%', r.ord using errcode = 'LF005';
    end if;
    if not v_opening then
      if r.found_account is null then
        raise exception 'Line %: choose an expense or asset account', r.ord using errcode = 'LF005';
      end if;
      -- Expense and asset accounts, except money, receivables, tax and inventory accounts.
      if not r.account_active or r.account_type not in ('expense', 'asset')
         or r.account_subtype in ('cash', 'bank', 'e_wallet', 'accounts_receivable', 'input_tax', 'withholding_receivable',
                                  'accumulated_depreciation')
         or (r.account_subtype = 'inventory' and not private.is_tracked_item(r.item_id))
         or r.system_key is not distinct from 'undeposited_funds' then
        raise exception 'Line %: the account must be an active expense or asset account', r.ord using errcode = 'LF005';
      end if;
    end if;
  end loop;

  select id into v_branch from public.branches where organization_id = p_organization_id and is_head_office;

  if p_document_id is null then
    insert into public.documents (organization_id, document_type, status, document_date, contact_id, branch_id, currency_code, exchange_rate)
    values (p_organization_id, p_document_type, 'draft', v_date, v_contact.id, v_branch, v_currency, v_rate)
    returning * into v_doc;
    if v_credit_for is not null then
      if p_document_type <> 'vendor_credit' or not exists (
        select 1 from public.documents where id = v_credit_for and organization_id = p_organization_id
          and document_type = 'bill' and contact_id = v_contact.id) then
        raise exception 'The original bill belongs to another vendor' using errcode = 'LF005';
      end if;
      insert into public.document_relations (organization_id, from_document_id, to_document_id, relation)
      values (p_organization_id, v_credit_for, v_doc.id, 'credit_for');
    end if;
  else
    select * into v_doc from public.documents where id = p_document_id for update;
    if not found or v_doc.organization_id <> p_organization_id or v_doc.document_type <> p_document_type then
      raise exception 'Document not found' using errcode = 'LF005';
    end if;
    if v_doc.status = 'pending_approval' then
      raise exception 'This document is waiting for approval; withdraw it to make changes' using errcode = 'LF004';
    end if;
    if v_doc.status = 'void' or (v_doc.document_type = 'purchase_order' and v_doc.status = 'closed') then
      raise exception 'A % document cannot be edited', v_doc.status using errcode = 'LF004';
    end if;
    v_was_posted := v_doc.document_type <> 'purchase_order' and v_doc.status <> 'draft';
    if v_was_posted then
      perform private.require_permission(p_organization_id, private.document_permission(p_document_type, 'post'));
      if v_contact.id is distinct from v_doc.contact_id and exists (
        select 1 from public.allocations where reversed_at is null
          and (source_document_id = v_doc.id or target_document_id = v_doc.id)
      ) then
        raise exception 'Remove the payments and credits applied to this document before changing the vendor'
          using errcode = 'LF004';
      end if;
      perform private.guard_rate_change(v_doc, v_currency, v_rate);
    end if;
  end if;

  update public.documents set
    contact_id = v_contact.id,
    document_date = v_date,
    currency_code = v_currency,
    exchange_rate = v_rate,
    due_date = case when p_document_type = 'bill'
                    then coalesce(nullif(p_header ->> 'due_date', '')::date, private.due_date(v_terms, v_date))
                    when p_document_type = 'purchase_order' then nullif(p_header ->> 'due_date', '')::date end,
    payment_terms_id = case when p_document_type in ('bill', 'purchase_order') then v_terms end,
    cash_account_id = case when p_document_type = 'expense' then v_cash end,
    payment_method = case when p_document_type = 'expense' then nullif(trim(p_header ->> 'payment_method'), '') end,
    reference = nullif(trim(p_header ->> 'reference'), ''),
    notes = nullif(trim(p_header ->> 'notes'), ''),
    prices_include_tax = coalesce((p_header ->> 'prices_include_tax')::boolean, false),
    is_opening = v_opening
  where id = v_doc.id;

  delete from public.document_lines where document_id = v_doc.id;
  insert into public.document_lines
    (organization_id, document_id, line_no, item_id, description, quantity, unit_price, discount_rate, account_id,
     tax_code_id, withholding_code_id, branch_id, warehouse_id)
  select p_organization_id, v_doc.id, e.ord, x.item_id, nullif(trim(x.description), ''), x.quantity, x.unit_price,
         coalesce(x.discount_rate, 0), x.account_id, x.tax_code_id, x.withholding_code_id, v_branch,
         (select w.id from public.warehouses w where w.id = x.warehouse_id and w.organization_id = p_organization_id and w.is_active)
  from jsonb_array_elements(coalesce(p_lines, '[]')) with ordinality as e (value, ord)
  cross join lateral jsonb_to_record(e.value) as x (
    item_id uuid, description text, quantity numeric, unit_price numeric, discount_rate numeric,
    account_id uuid, tax_code_id uuid, withholding_code_id uuid, warehouse_id uuid);

  v_doc := private.calculate_document(v_doc.id);

  if v_was_posted then
    if v_doc.withholding_total <> 0 and v_doc.contact_id is null then
      raise exception 'Choose the vendor (payee) the tax is withheld from' using errcode = 'LF005';
    end if;
    perform private.reverse_entry(v_doc.current_entry_id);
    update public.documents set
      current_entry_id = private.build_purchase_entry(v_doc),
      contact_snapshot = case when contact_id is not null then private.contact_snapshot(contact_id) end
    where id = v_doc.id
    returning * into v_doc;
    if (p_document_type = 'bill' and private.open_balance(v_doc.id) > 0)
       or (p_document_type = 'vendor_credit' and private.open_balance(v_doc.id) < 0) then
      raise exception 'The new total is less than the amount already paid or applied' using errcode = 'LF004';
    end if;
    perform private.refresh_document_balance(v_doc.id);
    perform private.record_document_withholding(v_doc);
  elsif p_post then
    perform private.require_permission(p_organization_id, private.document_permission(p_document_type, 'post'));
    if p_document_type = 'purchase_order' then
      perform private.issue_purchase_order(v_doc.id);
    else
      perform private.post_purchase_document(v_doc.id);
    end if;
  end if;

  select * into v_doc from public.documents where id = v_doc.id;
  return v_doc;
end;
$$;

-- ---------------------------------------------------------------------------
-- Inventory adjustments and transfer orders: post when saved; editing reverses and re-posts;
-- void_document voids them.
--   p_header: { document_date, reference, notes, warehouse_id, to_warehouse_id (transfers),
--               vehicle_id (transfers), account_id (adjustments: the offset account) }
--   p_lines:  [{ item_id, quantity, direction (in | out, adjustments), unit_cost (in), description }]
-- ---------------------------------------------------------------------------
create function public.save_stock_document(
  p_organization_id uuid, p_document_id uuid, p_document_type public.document_type, p_header jsonb, p_lines jsonb
)
returns public.documents
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_org public.organizations;
  v_doc public.documents;
  v_date date := nullif(p_header ->> 'document_date', '')::date;
  v_from uuid := coalesce(nullif(p_header ->> 'warehouse_id', '')::uuid, private.default_warehouse(p_organization_id));
  v_to uuid := nullif(p_header ->> 'to_warehouse_id', '')::uuid;
  v_vehicle uuid := nullif(p_header ->> 'vehicle_id', '')::uuid;
  v_account uuid := nullif(p_header ->> 'account_id', '')::uuid;
  v_transfer boolean := p_document_type = 'transfer_order';
  v_entry uuid;
  r record;
begin
  if p_document_type not in ('inventory_adjustment', 'transfer_order') then
    raise exception 'save_stock_document handles inventory adjustments and transfer orders' using errcode = 'LF005';
  end if;
  perform private.require_permission(p_organization_id, 'inventory.stock.manage');
  select * into v_org from public.organizations where id = p_organization_id;
  if v_date is null or v_date < v_org.books_start_date then
    raise exception 'The date must be on or after the books start date (%)', v_org.books_start_date using errcode = 'LF005';
  end if;
  if not exists (select 1 from public.warehouses where id = v_from and organization_id = p_organization_id and is_active) then
    raise exception 'Choose an active warehouse' using errcode = 'LF005';
  end if;
  if v_transfer then
    if v_to is null or not exists (select 1 from public.warehouses where id = v_to and organization_id = p_organization_id and is_active) then
      raise exception 'Choose the warehouse the stock goes to' using errcode = 'LF005';
    end if;
    if v_to = v_from then
      raise exception 'Choose two different warehouses' using errcode = 'LF005';
    end if;
    if v_vehicle is not null and not exists (select 1 from public.fleet_assets where id = v_vehicle and organization_id = p_organization_id
                                             and kind = 'vehicle' and status = 'active') then
      raise exception 'Choose an active vehicle' using errcode = 'LF005';
    end if;
  else
    v_to := null;
    v_vehicle := null;
    if v_account is not null and not exists (select 1 from public.accounts where id = v_account and organization_id = p_organization_id
                                             and is_active and account_type in ('expense', 'income', 'equity')) then
      raise exception 'The adjustment account must be an active expense, income or equity account' using errcode = 'LF005';
    end if;
  end if;
  if jsonb_typeof(coalesce(p_lines, '[]')) <> 'array' or jsonb_array_length(coalesce(p_lines, '[]')) = 0 then
    raise exception 'Add at least one item' using errcode = 'LF005';
  end if;
  for r in
    select e.ord, x.*, i.id as found, i.item_type, i.is_active
    from jsonb_array_elements(p_lines) with ordinality as e (value, ord)
    cross join lateral jsonb_to_record(e.value) as x (item_id uuid, quantity numeric, direction text, unit_cost numeric, description text)
    left join public.items i on i.id = x.item_id and i.organization_id = p_organization_id
  loop
    if r.found is null or not r.is_active or r.item_type <> 'inventory' then
      raise exception 'Line %: choose an active item that tracks inventory', r.ord using errcode = 'LF005';
    end if;
    if r.quantity is null or r.quantity <= 0 then
      raise exception 'Line %: quantity must be more than zero', r.ord using errcode = 'LF005';
    end if;
    if not v_transfer and coalesce(r.direction, '') not in ('in', 'out') then
      raise exception 'Line %: say whether stock comes in or goes out', r.ord using errcode = 'LF005';
    end if;
    if r.unit_cost is not null and r.unit_cost < 0 then
      raise exception 'Line %: the unit cost cannot be negative', r.ord using errcode = 'LF005';
    end if;
  end loop;

  if p_document_id is null then
    insert into public.documents (organization_id, document_type, status, document_date, currency_code, branch_id)
    select p_organization_id, p_document_type, 'draft', v_date, v_org.base_currency, b.id
    from (select 1) x left join public.branches b on b.organization_id = p_organization_id and b.is_head_office
    returning * into v_doc;
  else
    select * into v_doc from public.documents where id = p_document_id for update;
    if not found or v_doc.organization_id <> p_organization_id or v_doc.document_type <> p_document_type then
      raise exception 'Document not found' using errcode = 'LF005';
    end if;
    if v_doc.status = 'void' then
      raise exception 'A void document cannot be edited' using errcode = 'LF004';
    end if;
    if v_doc.current_entry_id is not null then
      perform private.reverse_entry(v_doc.current_entry_id);
    end if;
  end if;

  delete from public.document_lines where document_id = v_doc.id;
  insert into public.document_lines
    (organization_id, document_id, line_no, item_id, description, quantity, unit_price, account_id, warehouse_id,
     to_warehouse_id, stock_direction)
  select p_organization_id, v_doc.id, e.ord, x.item_id, nullif(trim(x.description), ''), x.quantity,
         case when not v_transfer and x.direction = 'in' then x.unit_cost end,
         case when not v_transfer then v_account end, v_from, v_to,
         case when not v_transfer then x.direction end
  from jsonb_array_elements(p_lines) with ordinality as e (value, ord)
  cross join lateral jsonb_to_record(e.value) as x (item_id uuid, quantity numeric, direction text, unit_cost numeric, description text);

  update public.documents
  set document_date = v_date, vehicle_id = v_vehicle,
      reference = nullif(trim(p_header ->> 'reference'), ''), notes = nullif(trim(p_header ->> 'notes'), ''),
      number = coalesce(number, private.next_document_number(organization_id, p_document_type)),
      status = 'posted', posted_at = coalesce(posted_at, now()), posted_by = coalesce(posted_by, (select auth.uid())),
      updated_at = now(), updated_by = (select auth.uid())
  where id = v_doc.id
  returning * into v_doc;

  v_entry := private.new_entry(v_doc, 'original', v_date,
                               coalesce(v_doc.reference, case when v_transfer then 'Stock transfer' else 'Inventory adjustment' end));
  -- The trigger moves the stock and writes the entry's lines.
  update public.documents set current_entry_id = v_entry where id = v_doc.id;
  update public.documents
  set total = (select coalesce(sum(abs(total_cost)), 0) from public.stock_movements
               where journal_entry_id = v_entry and (quantity < 0 or not v_transfer))
  where id = v_doc.id
  returning * into v_doc;
  return v_doc;
end;
$$;

-- ---------------------------------------------------------------------------
-- Costing settings: the method is fixed once stock has moved.
-- ---------------------------------------------------------------------------
create function public.save_inventory_settings(p_organization_id uuid, p_costing_method text, p_allow_negative_stock boolean)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform private.require_permission(p_organization_id, 'accountant.accounts.manage');
  if p_costing_method not in ('weighted_average', 'fifo') then
    raise exception 'Choose weighted average or FIFO' using errcode = 'LF005';
  end if;
  if p_costing_method <> (select costing_method from public.organization_settings where organization_id = p_organization_id)
     and exists (select 1 from public.stock_movements where organization_id = p_organization_id) then
    raise exception 'The costing method cannot change once stock has moved' using errcode = 'LF005';
  end if;
  update public.organization_settings
  set costing_method = p_costing_method, allow_negative_stock = coalesce(p_allow_negative_stock, false)
  where organization_id = p_organization_id;
end;
$$;

-- ---------------------------------------------------------------------------
-- Reads (security invoker: RLS applies)
-- ---------------------------------------------------------------------------
create function public.stock_on_hand(p_organization_id uuid, p_warehouse_id uuid default null)
returns table (
  item_id uuid, item_name text, sku text, unit text, warehouse_id uuid, warehouse_name text,
  quantity numeric, value numeric, average_cost numeric
)
language sql
stable
security invoker
set search_path = ''
as $$
  select i.id, i.name, i.sku, i.unit, w.id, w.name,
         coalesce(sum(m.quantity), 0), coalesce(sum(m.total_cost), 0),
         case when coalesce(sum(m.quantity), 0) > 0 then round(sum(m.total_cost) / sum(m.quantity), 4) end
  from public.stock_movements m
  join public.items i on i.id = m.item_id
  join public.warehouses w on w.id = m.warehouse_id
  where m.organization_id = p_organization_id and (p_warehouse_id is null or m.warehouse_id = p_warehouse_id)
  group by i.id, i.name, i.sku, i.unit, w.id, w.name
  having coalesce(sum(m.quantity), 0) <> 0 or coalesce(sum(m.total_cost), 0) <> 0
  order by i.name, w.name;
$$;

revoke execute on function
  public.save_warehouse(uuid, uuid, jsonb),
  public.save_stock_document(uuid, uuid, public.document_type, jsonb, jsonb),
  public.save_inventory_settings(uuid, text, boolean),
  public.stock_on_hand(uuid, uuid)
from public, anon;
grant execute on function
  public.save_warehouse(uuid, uuid, jsonb),
  public.save_stock_document(uuid, uuid, public.document_type, jsonb, jsonb),
  public.save_inventory_settings(uuid, text, boolean),
  public.stock_on_hand(uuid, uuid)
to authenticated;
