-- BOMs and production orders: BOM rules, a planned order completed, materials consumed at stock
-- cost, process costs (machine rate, per unit, fixed) absorbed, edit and void, permissions.
begin;
\ir _helpers.psql
select plan(15);

select pg_temp.setup_two_orgs();
select pg_temp.put('a', pg_temp.org('org-a'));
select pg_temp.put('vendor', pg_temp.vendor(pg_temp.get('a'), 'Parts Supplier'));
select pg_temp.put('main', (select id from public.warehouses where organization_id = pg_temp.get('a') and is_default));

create function pg_temp.on_hand(p_item uuid) returns text language sql security definer as $$
  select (quantity::numeric(19,2))::text || ' @ ' || (value::numeric(19,2))::text from private.stock_level(p_item, pg_temp.get('main'));
$$;
create function pg_temp.buy_line(p_item uuid, p_qty text, p_price text) returns jsonb language sql as $$
  select jsonb_build_object('item_id', p_item, 'description', 'Stock', 'quantity', p_qty, 'unit_price', p_price, 'discount_rate', '0',
    'tax_code_id', pg_temp.tax_code(pg_temp.get('a'), 'VAT12'));
$$;

select pg_temp.login(pg_temp.uid('staff_a'));
select pg_temp.put('kit', (select id from public.save_item(pg_temp.get('a'), null, '{"name": "Frame kit", "item_type": "inventory", "can_purchase": true, "can_sell": false}')));
select pg_temp.put('pla', (select id from public.save_item(pg_temp.get('a'), null, '{"name": "PLA", "unit": "g", "item_type": "inventory", "can_purchase": true, "can_sell": false}')));
select pg_temp.put('drone', (select id from public.save_item(pg_temp.get('a'), null, '{"name": "Drone", "item_type": "inventory", "can_make": true, "can_sell": true}')));
select pg_temp.put('print', (select id from public.save_process(pg_temp.get('a'), null, '{"name": "Printing", "cost_basis": "per_hour", "rate": "150"}')));
select pg_temp.put('pack', (select id from public.save_process(pg_temp.get('a'), null, '{"name": "Packing", "cost_basis": "fixed", "rate": "35"}')));
select pg_temp.put('paint', (select id from public.save_process(pg_temp.get('a'), null, '{"name": "Paint", "cost_basis": "per_unit", "rate": "0.50", "unit": "ml"}')));
select pg_temp.logout();

select pg_temp.login(pg_temp.uid('accountant_a'));
select pg_temp.put('printer', (select id from public.save_fleet_asset(pg_temp.get('a'), null,
  jsonb_build_object('kind', 'machine', 'name', 'Printer 1', 'process_id', pg_temp.get('print'), 'hourly_rate', '180'))));
select public.save_purchase_document(pg_temp.get('a'), null, 'bill', pg_temp.sales_header(pg_temp.get('vendor'), '2026-05-01'),
  jsonb_build_array(pg_temp.buy_line(pg_temp.get('kit'), '10', '100'), pg_temp.buy_line(pg_temp.get('pla'), '1000', '1')), true);
select pg_temp.logout();

select pg_temp.login(pg_temp.uid('staff_a'));
-- BOM for 2 drones: 2 kits, 300 g PLA; 3 h printing on Printer 1, 40 ml paint, packing.
select pg_temp.put('bom', (select id from public.save_bom(pg_temp.get('a'), null,
  jsonb_build_object('item_id', pg_temp.get('drone'), 'name', 'Standard', 'output_quantity', '2'),
  jsonb_build_array(jsonb_build_object('item_id', pg_temp.get('kit'), 'quantity', '2'), jsonb_build_object('item_id', pg_temp.get('pla'), 'quantity', '300')),
  jsonb_build_array(jsonb_build_object('process_id', pg_temp.get('print'), 'machine_id', pg_temp.get('printer'), 'quantity', '3'),
                    jsonb_build_object('process_id', pg_temp.get('paint'), 'quantity', '40'),
                    jsonb_build_object('process_id', pg_temp.get('pack'))))));
select ok((select is_default from public.boms where id = pg_temp.get('bom')), 'staff save a BOM; the first BOM of an item is its default');
select throws_ok(format($q$ select public.save_bom(%L, null, jsonb_build_object('item_id', %L, 'name', 'X', 'output_quantity', '1'),
                        jsonb_build_array(jsonb_build_object('item_id', %L, 'quantity', '1')), '[]') $q$,
                        pg_temp.get('a'), pg_temp.get('kit'), pg_temp.get('pla')), 'LF005', null, 'only made items have BOMs');
select throws_ok(format($q$ select public.save_bom(%L, null, jsonb_build_object('item_id', %L, 'name', 'Y', 'output_quantity', '1'),
                        jsonb_build_array(jsonb_build_object('item_id', %L, 'quantity', '1')), '[]') $q$,
                        pg_temp.get('a'), pg_temp.get('drone'), pg_temp.get('drone')), 'LF005', null, 'an item cannot be made from itself');

-- Plan 4 drones (twice the BOM).
select pg_temp.put('mo', (public.save_production_order(pg_temp.get('a'), null,
  jsonb_build_object('document_date', '2026-05-03', 'bom_id', pg_temp.get('bom'), 'quantity', '4'), null, null, false)).id);
select is((select status::text || ' ' || coalesce(number, 'no number') || ' ' || total::numeric(19,2)::text from public.documents where id = pg_temp.get('mo')),
          'draft no number 1155.00', 'a planned order has no number and shows its process cost (6 h × 180 + 80 ml × 0.50 + 35)');
select is((select string_agg(coalesce(i.name, l.description) || ' ' || l.quantity::numeric(19,2)::text, ', ' order by l.line_no)
           from public.document_lines l left join public.items i on i.id = l.item_id where l.document_id = pg_temp.get('mo')),
          'Drone 4.00, Frame kit 4.00, PLA 600.00, Printing 6.00, Paint 80.00, Packing 1.00', 'lines are scaled from the BOM; fixed steps run once');
select is(pg_temp.on_hand(pg_temp.get('drone')), '0.00 @ 0.00', 'nothing moves while planned');

select lives_ok(format($q$ select public.complete_production_order(%L) $q$, pg_temp.get('mo')), 'the order is completed');
select is((select number from public.documents where id = pg_temp.get('mo')), 'MO-00001', 'completed orders are numbered MO-');
select is(pg_temp.entry_of(pg_temp.get('mo')), '1200:-400.00 1200:-600.00 5200:-1155.00 1200:+2155.00',
          'materials out at stock cost, process cost absorbed, finished goods in at the sum');
select is(pg_temp.on_hand(pg_temp.get('drone')) || ' / ' || pg_temp.on_hand(pg_temp.get('kit')) || ' / ' || pg_temp.on_hand(pg_temp.get('pla')),
          '4.00 @ 2155.00 / 6.00 @ 600.00 / 400.00 @ 400.00', 'stock after production');

-- Actuals: printing took 7 hours.
select lives_ok(format($q$ select public.save_production_order(%L, %L,
  jsonb_build_object('document_date', '2026-05-03', 'bom_id', %L, 'quantity', '4'), null,
  jsonb_build_array(jsonb_build_object('process_id', %L, 'machine_id', %L, 'quantity', '7'), jsonb_build_object('process_id', %L)), true) $q$,
  pg_temp.get('a'), pg_temp.get('mo'), pg_temp.get('bom'), pg_temp.get('print'), pg_temp.get('printer'), pg_temp.get('pack')),
  'the completed order is edited with actual hours');
select is(pg_temp.on_hand(pg_temp.get('drone')), '4.00 @ 2295.00', 'edit: re-posted at 1,000 materials + 7 × 180 + 35');

select lives_ok(format($q$ select public.void_document(%L) $q$, pg_temp.get('mo')), 'the order is voided');
select is(pg_temp.on_hand(pg_temp.get('drone')) || ' / ' || pg_temp.on_hand(pg_temp.get('kit')), '0.00 @ 0.00 / 10.00 @ 1000.00',
          'void: finished goods out, materials back');
select pg_temp.logout();

select pg_temp.login(pg_temp.uid('reader_a'));
select throws_ok(format($q$ select public.save_production_order(%L, null, jsonb_build_object('document_date', '2026-05-04', 'bom_id', %L, 'quantity', '1'), null, null, false) $q$,
                        pg_temp.get('a'), pg_temp.get('bom')), '42501', null, 'read-only members cannot plan production');
select pg_temp.logout();

select * from finish();
rollback;
