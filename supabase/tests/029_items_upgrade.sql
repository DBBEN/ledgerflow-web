-- Items upgrade: purposes, tracked items get inventory accounts, processes, units, income
-- accounts created from the item form, permissions.
begin;
\ir _helpers.psql
select plan(14);

select pg_temp.setup_two_orgs();
select pg_temp.put('a', pg_temp.org('org-a'));

select ok((select count(*) = 3 from public.accounts where organization_id = pg_temp.get('a')
           and system_key in ('inventory_asset', 'inventory_adjustment', 'applied_production_cost')),
          'new organizations get Inventory, Inventory Adjustments and Applied Production Costs');

select pg_temp.login(pg_temp.uid('staff_a'));
select pg_temp.put('print', (select id from public.save_process(pg_temp.get('a'), null,
  jsonb_build_object('name', '3D Printing', 'cost_basis', 'per_hour', 'rate', '150'))));
select pg_temp.put('filament', (select id from public.save_process(pg_temp.get('a'), null,
  jsonb_build_object('name', 'Filament use', 'cost_basis', 'per_unit', 'rate', '2.5', 'unit', 'g'))));
select is((select string_agg(name || ' ' || cost_basis || ' ' || rate::text || ' ' || coalesce(unit, '-'), ', ' order by name)
           from public.processes where organization_id = pg_temp.get('a')),
          '3D Printing per_hour 150.0000 -, Filament use per_unit 2.5000 g', 'staff add processes per hour and per unit of material');
select throws_ok(format($q$ select public.save_process(%L, null, '{"name": "3d printing"}') $q$, pg_temp.get('a')),
                 'LF005', null, 'process names are unique');
select throws_ok(format($q$ select public.save_process(%L, null, '{"name": "Cutting", "cost_basis": "per_unit", "rate": "1"}') $q$, pg_temp.get('a')),
                 '23514', null, 'a per-unit process needs its unit');

-- A tracked item that is bought, made and sold.
select pg_temp.put('part', (select id from public.save_item(pg_temp.get('a'), null, jsonb_build_object(
  'name', 'Drone frame', 'item_type', 'inventory', 'unit', 'pc', 'can_sell', true, 'can_purchase', true, 'can_make', true,
  'show_in_pos', true, 'sales_price', '1200', 'purchase_price', '700', 'purchase_description', 'Frame kit',
  'purchase_account_id', pg_temp.account_by_code(pg_temp.get('a'), '6150')),
  jsonb_build_array(pg_temp.get('print'), pg_temp.get('filament')))));
select is((select (i.inventory_account_id = pg_temp.account(pg_temp.get('a'), 'inventory_asset'))::text || ' '
               || (i.cogs_account_id = pg_temp.account(pg_temp.get('a'), 'cogs'))::text || ' ' || coalesce(i.purchase_account_id::text, 'none')
           from public.items i where i.id = pg_temp.get('part')),
          'true true none', 'a tracked item posts to Inventory and COGS, not to a purchase expense account');
select is((select count(*)::int from public.item_processes where item_id = pg_temp.get('part')), 2, 'its processes are kept');
select is((select show_in_pos::text || ' ' || purchase_description from public.items where id = pg_temp.get('part')), 'true Frame kit',
          'purchase and POS details are kept');

-- A service only sold: purchase details and processes are cleared.
select pg_temp.put('svc', (select id from public.save_item(pg_temp.get('a'), null, jsonb_build_object(
  'name', 'Design hour', 'item_type', 'service', 'can_sell', true, 'purchase_price', '99', 'show_in_pos', false),
  jsonb_build_array(pg_temp.get('print')))));
select is((select coalesce(purchase_price::text, 'null') || ' ' || (select count(*) from public.item_processes where item_id = pg_temp.get('svc'))::text
           from public.items where id = pg_temp.get('svc')),
          'null 0', 'details for a purpose the item lacks are dropped');
select throws_ok(format($q$ select public.save_item(%L, null, '{"name": "Nothing", "can_sell": false}') $q$, pg_temp.get('a')),
                 'LF005', null, 'an item needs at least one purpose');
select throws_ok(format($q$ select public.save_item(%L, null, jsonb_build_object('name', 'X', 'can_sell', true, 'sales_account_id', %L)) $q$,
                        pg_temp.get('a'), pg_temp.account_by_code(pg_temp.get('a'), '6150')),
                 'LF005', null, 'the income account must be an income account');

-- Units and income accounts from the item form.
select is(public.add_unit_of_measure(pg_temp.get('a'), 'KG', null), 'kg', 'a standard unit is matched, case ignored');
select is(public.add_unit_of_measure(pg_temp.get('a'), 'spool', 'Spool') || ' ' || public.add_unit_of_measure(pg_temp.get('a'), 'SPOOL', null),
          'spool spool', 'a new unit is added once');
select is((select code || ' ' || name || ' ' || (parent_id = pg_temp.account(pg_temp.get('a'), 'sales'))::text
           from public.create_income_account(pg_temp.get('a'), 'Printed parts', pg_temp.account(pg_temp.get('a'), 'sales'))),
          '4020 Printed parts true', 'a sales category is created under Sales with the next free code');
select pg_temp.logout();

select pg_temp.login(pg_temp.uid('reader_a'));
select throws_ok(format($q$ select public.save_process(%L, null, '{"name": "Laser"}') $q$, pg_temp.get('a')), '42501', null,
                 'read-only members cannot add processes');
select pg_temp.logout();

select * from finish();
rollback;
