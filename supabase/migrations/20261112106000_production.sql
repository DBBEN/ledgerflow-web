-- Phase 7, part 4: BOMs and production orders.
--
--   * A BOM (bill of materials) belongs to a made item: the materials and process steps for
--     output_quantity units. Steps can name the machine they run on.
--   * A production order (document_type assembly_order, numbered MO-) makes a quantity of the item
--     from a BOM. Its lines are the materials (out), the process steps (cost only) and the
--     finished item (in), scaled from the BOM and editable as actuals. Saved as a draft (planned)
--     or completed; completing posts:
--       Dr Inventory (finished item)   materials at stock cost + process cost
--       Cr Inventory (materials)       materials at stock cost
--       Cr Applied Production Costs    process cost
--     Editing a completed order reverses and re-posts; void_document voids it.
--   * Process cost of a step: per hour → hours × rate (the machine's hourly rate when it has one);
--     per unit of material → units × rate; fixed → the rate once per order.

update public.document_type_defaults set prefix = 'MO-', label = 'Production Order' where document_type = 'assembly_order';

-- ---------------------------------------------------------------------------
-- BOMs
-- ---------------------------------------------------------------------------
create table public.boms (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations (id) on delete cascade,
  item_id uuid not null,
  name text not null check (length(trim(name)) > 0),
  output_quantity numeric(19, 6) not null default 1 check (output_quantity > 0),
  is_default boolean not null default false,
  is_active boolean not null default true,
  notes text,
  created_at timestamptz not null default now(),
  created_by uuid default auth.uid(),
  updated_at timestamptz not null default now(),
  updated_by uuid,
  unique (id, organization_id),
  foreign key (item_id, organization_id) references public.items (id, organization_id)
);
create unique index boms_default_idx on public.boms (item_id) where is_default;
create unique index boms_name_idx on public.boms (item_id, lower(name));
create trigger boms_set_updated before update on public.boms
  for each row execute function private.set_updated();

create table public.bom_components (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null,
  bom_id uuid not null,
  line_no smallint not null check (line_no > 0),
  item_id uuid not null,
  quantity numeric(19, 6) not null check (quantity > 0),
  unique (bom_id, line_no),
  foreign key (bom_id, organization_id) references public.boms (id, organization_id) on delete cascade,
  foreign key (item_id, organization_id) references public.items (id, organization_id)
);
create index bom_components_item_idx on public.bom_components (item_id, organization_id);

create table public.bom_operations (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null,
  bom_id uuid not null,
  line_no smallint not null check (line_no > 0),
  process_id uuid not null,
  machine_id uuid,
  -- Hours (per hour), units of material (per unit); ignored for fixed-cost processes.
  quantity numeric(19, 6) not null default 1 check (quantity >= 0),
  unique (bom_id, line_no),
  foreign key (bom_id, organization_id) references public.boms (id, organization_id) on delete cascade,
  foreign key (process_id, organization_id) references public.processes (id, organization_id),
  foreign key (machine_id, organization_id) references public.fleet_assets (id, organization_id)
);
create index bom_operations_process_idx on public.bom_operations (process_id, organization_id);

alter table public.boms enable row level security;
alter table public.bom_components enable row level security;
alter table public.bom_operations enable row level security;
create policy boms_select on public.boms for select to authenticated using (organization_id in (select private.user_org_ids()));
create policy bom_components_select on public.bom_components for select to authenticated using (organization_id in (select private.user_org_ids()));
create policy bom_operations_select on public.bom_operations for select to authenticated using (organization_id in (select private.user_org_ids()));
revoke insert, update, delete, truncate on public.boms, public.bom_components, public.bom_operations from authenticated;
select private.enable_audit('public.boms');

-- Production order lines: the process step and machine of a cost line; documents: the BOM used.
alter table public.document_lines
  add column process_id uuid,
  add column machine_id uuid,
  add constraint document_lines_process_fk foreign key (process_id, organization_id) references public.processes (id, organization_id),
  add constraint document_lines_machine_fk foreign key (machine_id, organization_id) references public.fleet_assets (id, organization_id);
alter table public.documents
  add column bom_id uuid,
  add constraint documents_bom_fk foreign key (bom_id, organization_id) references public.boms (id, organization_id);

-- The rate a step is costed at: the machine's hourly rate for per-hour steps when it has one.
create function private.step_rate(p_process_id uuid, p_machine_id uuid)
returns numeric
language sql
stable
security definer
set search_path = ''
as $$
  select case when p.cost_basis = 'per_hour' then coalesce(m.hourly_rate, p.rate) else p.rate end
  from public.processes p left join public.fleet_assets m on m.id = p_machine_id
  where p.id = p_process_id;
$$;

--   p_bom: { item_id, name, output_quantity, is_default, is_active, notes }
--   p_components: [{ item_id, quantity }]
--   p_operations: [{ process_id, machine_id, quantity }]
create function public.save_bom(p_organization_id uuid, p_bom_id uuid, p_bom jsonb, p_components jsonb, p_operations jsonb)
returns public.boms
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_bom public.boms;
  v_item uuid := nullif(p_bom ->> 'item_id', '')::uuid;
  v_default boolean := coalesce((p_bom ->> 'is_default')::boolean, false);
  r record;
begin
  perform private.require_permission(p_organization_id, 'inventory.production.manage');
  if not exists (select 1 from public.items where id = v_item and organization_id = p_organization_id and can_make and item_type = 'inventory') then
    raise exception 'Choose an item that is made and tracks inventory' using errcode = 'LF005';
  end if;
  if nullif(trim(p_bom ->> 'name'), '') is null then
    raise exception 'Enter a name for the BOM' using errcode = 'LF005';
  end if;
  if coalesce(nullif(p_bom ->> 'output_quantity', '')::numeric, 0) <= 0 then
    raise exception 'The BOM must make a quantity above zero' using errcode = 'LF005';
  end if;
  if jsonb_array_length(coalesce(p_components, '[]')) = 0 then
    raise exception 'Add at least one material' using errcode = 'LF005';
  end if;
  for r in
    select e.ord, x.*, i.item_type, i.is_active
    from jsonb_array_elements(p_components) with ordinality as e (value, ord)
    cross join lateral jsonb_to_record(e.value) as x (item_id uuid, quantity numeric)
    left join public.items i on i.id = x.item_id and i.organization_id = p_organization_id
  loop
    if r.item_type is distinct from 'inventory' or not r.is_active then
      raise exception 'Material %: choose an active item that tracks inventory', r.ord using errcode = 'LF005';
    end if;
    if r.item_id = v_item then
      raise exception 'Material %: an item cannot be made from itself', r.ord using errcode = 'LF005';
    end if;
    if r.quantity is null or r.quantity <= 0 then
      raise exception 'Material %: quantity must be more than zero', r.ord using errcode = 'LF005';
    end if;
  end loop;
  for r in
    select e.ord, x.*, p.id as found, m.kind
    from jsonb_array_elements(coalesce(p_operations, '[]')) with ordinality as e (value, ord)
    cross join lateral jsonb_to_record(e.value) as x (process_id uuid, machine_id uuid, quantity numeric)
    left join public.processes p on p.id = x.process_id and p.organization_id = p_organization_id
    left join public.fleet_assets m on m.id = x.machine_id and m.organization_id = p_organization_id
  loop
    if r.found is null then
      raise exception 'Step %: choose a process', r.ord using errcode = 'LF005';
    end if;
    if r.machine_id is not null and r.kind is distinct from 'machine' then
      raise exception 'Step %: choose a machine', r.ord using errcode = 'LF005';
    end if;
    if coalesce(r.quantity, 0) < 0 then
      raise exception 'Step %: the quantity cannot be negative', r.ord using errcode = 'LF005';
    end if;
  end loop;

  if p_bom_id is null then
    insert into public.boms (organization_id, item_id, name) values (p_organization_id, v_item, trim(p_bom ->> 'name'))
    returning * into v_bom;
  else
    select * into v_bom from public.boms where id = p_bom_id and organization_id = p_organization_id for update;
    if not found then
      raise exception 'BOM not found' using errcode = 'LF005';
    end if;
  end if;
  -- The first BOM of an item is its default.
  if not exists (select 1 from public.boms where item_id = v_item and is_default and id <> v_bom.id) then
    v_default := true;
  end if;
  if v_default then
    update public.boms set is_default = false where item_id = v_item and is_default and id <> v_bom.id;
  end if;
  update public.boms set
    item_id = v_item,
    name = trim(p_bom ->> 'name'),
    output_quantity = (p_bom ->> 'output_quantity')::numeric,
    is_default = v_default,
    is_active = coalesce((p_bom ->> 'is_active')::boolean, true),
    notes = nullif(trim(p_bom ->> 'notes'), '')
  where id = v_bom.id
  returning * into v_bom;

  delete from public.bom_components where bom_id = v_bom.id;
  insert into public.bom_components (organization_id, bom_id, line_no, item_id, quantity)
  select p_organization_id, v_bom.id, e.ord, x.item_id, x.quantity
  from jsonb_array_elements(p_components) with ordinality as e (value, ord)
  cross join lateral jsonb_to_record(e.value) as x (item_id uuid, quantity numeric);
  delete from public.bom_operations where bom_id = v_bom.id;
  insert into public.bom_operations (organization_id, bom_id, line_no, process_id, machine_id, quantity)
  select p_organization_id, v_bom.id, e.ord, x.process_id, x.machine_id, coalesce(x.quantity, 1)
  from jsonb_array_elements(coalesce(p_operations, '[]')) with ordinality as e (value, ord)
  cross join lateral jsonb_to_record(e.value) as x (process_id uuid, machine_id uuid, quantity numeric);
  return v_bom;
end;
$$;

-- ---------------------------------------------------------------------------
-- Production orders
--   p_header: { document_date, reference, notes, bom_id, quantity, warehouse_id (materials),
--               output_warehouse_id }
--   p_components / p_operations: actual quantities; null → scaled from the BOM.
-- ---------------------------------------------------------------------------
create function public.save_production_order(
  p_organization_id uuid, p_document_id uuid, p_header jsonb, p_components jsonb, p_operations jsonb, p_complete boolean
)
returns public.documents
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_org public.organizations;
  v_doc public.documents;
  v_bom public.boms;
  v_date date := nullif(p_header ->> 'document_date', '')::date;
  v_qty numeric := nullif(p_header ->> 'quantity', '')::numeric;
  v_from uuid := coalesce(nullif(p_header ->> 'warehouse_id', '')::uuid, private.default_warehouse(p_organization_id));
  v_to uuid := coalesce(nullif(p_header ->> 'output_warehouse_id', '')::uuid, v_from);
  v_scale numeric;
  v_was_posted boolean := false;
  v_entry uuid;
  v_n integer := 0;
  v_line integer;
begin
  perform private.require_permission(p_organization_id, 'inventory.production.manage');
  select * into v_org from public.organizations where id = p_organization_id;
  select * into v_bom from public.boms where id = nullif(p_header ->> 'bom_id', '')::uuid and organization_id = p_organization_id;
  if not found or not v_bom.is_active then
    raise exception 'Choose an active BOM' using errcode = 'LF005';
  end if;
  if v_date is null or v_date < v_org.books_start_date then
    raise exception 'The date must be on or after the books start date (%)', v_org.books_start_date using errcode = 'LF005';
  end if;
  if v_qty is null or v_qty <= 0 then
    raise exception 'Enter how many to make' using errcode = 'LF005';
  end if;
  if exists (select 1 from unnest(array[v_from, v_to]) w
             where not exists (select 1 from public.warehouses where id = w and organization_id = p_organization_id and is_active)) then
    raise exception 'Choose active warehouses' using errcode = 'LF005';
  end if;
  v_scale := v_qty / v_bom.output_quantity;

  if p_document_id is null then
    insert into public.documents (organization_id, document_type, status, document_date, currency_code, branch_id)
    select p_organization_id, 'assembly_order', 'draft', v_date, v_org.base_currency, b.id
    from (select 1) x left join public.branches b on b.organization_id = p_organization_id and b.is_head_office
    returning * into v_doc;
  else
    select * into v_doc from public.documents where id = p_document_id for update;
    if not found or v_doc.organization_id <> p_organization_id or v_doc.document_type <> 'assembly_order' then
      raise exception 'Production order not found' using errcode = 'LF005';
    end if;
    if v_doc.status = 'void' then
      raise exception 'A void production order cannot be edited' using errcode = 'LF004';
    end if;
    if v_doc.current_entry_id is not null then
      v_was_posted := true;
      perform private.reverse_entry(v_doc.current_entry_id);
    end if;
  end if;

  delete from public.document_lines where document_id = v_doc.id;
  -- 1: the finished item.
  insert into public.document_lines (organization_id, document_id, line_no, item_id, description, quantity, warehouse_id, stock_direction)
  select p_organization_id, v_doc.id, 1, v_bom.item_id, i.name, v_qty, v_to, 'in' from public.items i where i.id = v_bom.item_id;
  v_line := 1;
  -- Materials.
  insert into public.document_lines (organization_id, document_id, line_no, item_id, description, quantity, warehouse_id, stock_direction)
  select p_organization_id, v_doc.id, 1 + row_number() over (order by x.ord), x.item_id, i.name, x.quantity, v_from, 'out'
  from (
    select c.line_no as ord, c.item_id, round(c.quantity * v_scale, 6) as quantity
    from public.bom_components c where c.bom_id = v_bom.id and p_components is null
    union all
    select e.ord, (e.value ->> 'item_id')::uuid, (e.value ->> 'quantity')::numeric
    from jsonb_array_elements(coalesce(p_components, '[]')) with ordinality as e (value, ord)
  ) x
  join public.items i on i.id = x.item_id and i.organization_id = p_organization_id
  where x.quantity > 0;
  select coalesce(max(line_no), 1) into v_line from public.document_lines where document_id = v_doc.id;
  if v_line = 1 then
    raise exception 'Add at least one material' using errcode = 'LF005';
  end if;
  if exists (select 1 from public.document_lines l join public.items i on i.id = l.item_id
             where l.document_id = v_doc.id and l.stock_direction = 'out' and (i.item_type <> 'inventory' or i.id = v_bom.item_id)) then
    raise exception 'Materials must be other items that track inventory' using errcode = 'LF005';
  end if;
  -- Process steps, priced now.
  insert into public.document_lines
    (organization_id, document_id, line_no, description, quantity, unit_price, line_amount, process_id, machine_id, account_id)
  select p_organization_id, v_doc.id, v_line + row_number() over (order by x.ord), p.name, x.quantity, private.step_rate(p.id, x.machine_id),
         round(case when p.cost_basis = 'fixed' then 1 else x.quantity end * private.step_rate(p.id, x.machine_id), 4),
         p.id, x.machine_id, private.system_account(p_organization_id, 'applied_production_cost')
  from (
    select o.line_no as ord, o.process_id, o.machine_id,
           case when pr.cost_basis = 'fixed' then 1 else round(o.quantity * v_scale, 6) end as quantity
    from public.bom_operations o join public.processes pr on pr.id = o.process_id
    where o.bom_id = v_bom.id and p_operations is null
    union all
    select e.ord, (e.value ->> 'process_id')::uuid, nullif(e.value ->> 'machine_id', '')::uuid, coalesce((e.value ->> 'quantity')::numeric, 1)
    from jsonb_array_elements(coalesce(p_operations, '[]')) with ordinality as e (value, ord)
  ) x
  join public.processes p on p.id = x.process_id and p.organization_id = p_organization_id;

  update public.documents
  set document_date = v_date, bom_id = v_bom.id,
      reference = nullif(trim(p_header ->> 'reference'), ''), notes = nullif(trim(p_header ->> 'notes'), ''),
      updated_at = now(), updated_by = (select auth.uid())
  where id = v_doc.id
  returning * into v_doc;

  if v_was_posted or p_complete then
    update public.documents
    set number = coalesce(number, private.next_document_number(organization_id, 'assembly_order')),
        status = 'posted', posted_at = coalesce(posted_at, now()), posted_by = coalesce(posted_by, (select auth.uid()))
    where id = v_doc.id
    returning * into v_doc;
    v_entry := private.new_entry(v_doc, 'original', v_date, coalesce(v_doc.reference, 'Production'));
    update public.documents set current_entry_id = v_entry where id = v_doc.id;
    update public.documents
    set total = (select coalesce(sum(total_cost), 0) from public.stock_movements where journal_entry_id = v_entry and quantity > 0)
    where id = v_doc.id
    returning * into v_doc;
  else
    update public.documents
    set total = (select coalesce(sum(line_amount), 0) from public.document_lines where document_id = v_doc.id and process_id is not null)
    where id = v_doc.id
    returning * into v_doc;
  end if;
  return v_doc;
end;
$$;

-- Completing a planned order as it stands.
create function public.complete_production_order(p_document_id uuid)
returns public.documents
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_doc public.documents;
  v_entry uuid;
begin
  select * into v_doc from public.documents where id = p_document_id for update;
  if not found or not private.is_member(v_doc.organization_id) or v_doc.document_type <> 'assembly_order' then
    raise exception 'Production order not found' using errcode = 'LF005';
  end if;
  perform private.require_permission(v_doc.organization_id, 'inventory.production.manage');
  if v_doc.status <> 'draft' then
    raise exception 'Only planned production orders can be completed' using errcode = 'LF004';
  end if;
  update public.documents
  set number = coalesce(number, private.next_document_number(organization_id, 'assembly_order')),
      status = 'posted', posted_at = now(), posted_by = (select auth.uid())
  where id = v_doc.id
  returning * into v_doc;
  v_entry := private.new_entry(v_doc, 'original', v_doc.document_date, coalesce(v_doc.reference, 'Production'));
  update public.documents set current_entry_id = v_entry where id = v_doc.id;
  update public.documents
  set total = (select coalesce(sum(total_cost), 0) from public.stock_movements where journal_entry_id = v_entry and quantity > 0)
  where id = v_doc.id
  returning * into v_doc;
  return v_doc;
end;
$$;

-- Posting a production order's new entry: materials out at stock cost, process cost absorbed,
-- the finished item in at their sum.
create function private.apply_production_stock(p_document public.documents)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_org uuid := p_document.organization_id;
  v_entry uuid := p_document.current_entry_id;
  v_n integer := 0;
  v_cost numeric;
  v_total numeric := 0;
  v_applied numeric := 0;
  v_out record;
  r record;
begin
  select l.*, i.inventory_account_id, i.name as item_name into v_out
  from public.document_lines l join public.items i on i.id = l.item_id
  where l.document_id = p_document.id and l.stock_direction = 'in';
  if not found then
    raise exception 'The production order has no finished item' using errcode = 'LF005';
  end if;

  for r in
    select l.*, i.inventory_account_id, i.name as item_name
    from public.document_lines l join public.items i on i.id = l.item_id
    where l.document_id = p_document.id and l.stock_direction = 'out'
    order by l.line_no
  loop
    v_cost := private.record_outbound(v_org, r.item_id, r.warehouse_id, r.quantity, p_document.document_date,
                                      p_document.id, r.id, v_entry, 'production');
    if v_cost <> 0 then
      v_n := private.add_line_fc(v_entry, v_org, v_n, r.inventory_account_id, -v_cost, -v_cost, r.item_name);
    end if;
    v_total := v_total + v_cost;
  end loop;
  select coalesce(sum(line_amount), 0) into v_applied from public.document_lines where document_id = p_document.id and process_id is not null;
  if v_applied <> 0 then
    v_n := private.add_line_fc(v_entry, v_org, v_n, private.system_account(v_org, 'applied_production_cost'), -v_applied, -v_applied,
                               'Process costs');
  end if;
  v_total := v_total + v_applied;
  if v_total <= 0 then
    raise exception 'The production order has no cost; materials and processes add up to zero' using errcode = 'LF005';
  end if;
  perform private.record_inbound(v_org, v_out.item_id, v_out.warehouse_id, v_out.quantity, v_total, p_document.document_date,
                                 p_document.id, v_out.id, v_entry, 'production');
  v_n := private.add_line_fc(v_entry, v_org, v_n, v_out.inventory_account_id, v_total, v_total, v_out.item_name);
end;
$$;

create function private.documents_apply_production()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform private.apply_production_stock(new);
  return null;
end;
$$;
create trigger documents_apply_production
  after update of current_entry_id on public.documents
  for each row
  when (new.document_type = 'assembly_order' and new.current_entry_id is not null and new.current_entry_id is distinct from old.current_entry_id)
  execute function private.documents_apply_production();

revoke execute on function
  public.save_bom(uuid, uuid, jsonb, jsonb, jsonb),
  public.save_production_order(uuid, uuid, jsonb, jsonb, jsonb, boolean),
  public.complete_production_order(uuid)
from public, anon;
grant execute on function
  public.save_bom(uuid, uuid, jsonb, jsonb, jsonb),
  public.save_production_order(uuid, uuid, jsonb, jsonb, jsonb, boolean),
  public.complete_production_order(uuid)
to authenticated;
