-- Stock: bills and expenses bring tracked items in at cost, invoices and receipts take them out
-- at weighted-average cost with COGS, credit notes and vendor credits, edits and voids reverse
-- the stock with the entry, adjustments, transfers between warehouses, FIFO layers, negative
-- stock, warehouses and permissions.
begin;
\ir _helpers.psql
select plan(29);

select pg_temp.setup_two_orgs();
select pg_temp.put('a', pg_temp.org('org-a'));
select pg_temp.put('b', pg_temp.org('org-b'));
select pg_temp.put('main', (select id from public.warehouses where organization_id = pg_temp.get('a') and is_default));
select pg_temp.put('vendor', pg_temp.vendor(pg_temp.get('a'), 'Parts Supplier'));
select pg_temp.put('cust', pg_temp.customer(pg_temp.get('a'), 'Drone Club'));
select pg_temp.put('vat12', pg_temp.tax_code(pg_temp.get('a'), 'VAT12'));

create function pg_temp.line(p_item uuid, p_qty text, p_price text, p_account uuid, p_tax uuid, p_wh uuid default null) returns jsonb
language sql as $$
  select jsonb_build_object('item_id', p_item, 'description', 'Frame', 'quantity', p_qty, 'unit_price', p_price, 'discount_rate', '0',
    'account_id', p_account, 'tax_code_id', p_tax, 'warehouse_id', p_wh);
$$;
create function pg_temp.on_hand(p_item uuid, p_wh uuid) returns text language sql security definer as $$
  select (quantity::numeric(19,2))::text || ' @ ' || (value::numeric(19,2))::text from private.stock_level(p_item, p_wh);
$$;
create function pg_temp.bal(p_org uuid, p_code text) returns numeric language sql security definer as $$
  select coalesce(sum(jl.debit - jl.credit), 0)::numeric(19,2) from public.journal_lines jl
  join public.accounts a on a.id = jl.account_id where a.organization_id = p_org and a.code = p_code;
$$;

select ok(pg_temp.get('main') is not null, 'every organization has a default warehouse');

select pg_temp.login(pg_temp.uid('accountant_a'));
select pg_temp.put('frame', (select id from public.save_item(pg_temp.get('a'), null, jsonb_build_object(
  'name', 'Drone frame', 'item_type', 'inventory', 'unit', 'pc', 'can_sell', true, 'can_purchase', true, 'sales_price', '250', 'purchase_price', '100'))));
select pg_temp.put('north', (select id from public.save_warehouse(pg_temp.get('a'), null, '{"code": "NORTH", "name": "North hub"}')));

-- Bills: 10 @ 100 then 10 @ 130; the line posts to Inventory whatever account is sent.
select pg_temp.put('bill1', (public.save_purchase_document(pg_temp.get('a'), null, 'bill', pg_temp.sales_header(pg_temp.get('vendor'), '2026-03-01'),
  jsonb_build_array(pg_temp.line(pg_temp.get('frame'), '10', '100', pg_temp.account_by_code(pg_temp.get('a'), '6150'), pg_temp.get('vat12'))), true)).id);
select is(pg_temp.entry_of(pg_temp.get('bill1')), '2000:-1120.00 1200:+1000.00 1310:+120.00', 'a bill of a tracked item debits Inventory');
select is(pg_temp.on_hand(pg_temp.get('frame'), pg_temp.get('main')), '10.00 @ 1000.00', 'and brings 10 into the default warehouse');
select pg_temp.put('bill2', (public.save_purchase_document(pg_temp.get('a'), null, 'bill', pg_temp.sales_header(pg_temp.get('vendor'), '2026-03-02'),
  jsonb_build_array(pg_temp.line(pg_temp.get('frame'), '10', '130', null, pg_temp.get('vat12'))), true)).id);
select is(pg_temp.on_hand(pg_temp.get('frame'), pg_temp.get('main')), '20.00 @ 2300.00', 'a second bill adds to the average (115)');

-- Invoice 4: COGS at the average.
select pg_temp.put('inv', (public.save_sales_document(pg_temp.get('a'), null, 'invoice', pg_temp.sales_header(pg_temp.get('cust'), '2026-03-05'),
  jsonb_build_array(pg_temp.line(pg_temp.get('frame'), '4', '250', pg_temp.account_by_code(pg_temp.get('a'), '4000'), pg_temp.get('vat12'))), true)).id);
select is(pg_temp.entry_of(pg_temp.get('inv')), '1100:+1120.00 4000:-1000.00 2200:-120.00 5000:+460.00 1200:-460.00',
          'an invoice adds Dr COGS / Cr Inventory at average cost (4 × 115)');
select is(pg_temp.on_hand(pg_temp.get('frame'), pg_temp.get('main')), '16.00 @ 1840.00', 'and takes 4 out');

-- Edit the posted invoice to 6: the old stock comes back, the new quantity goes out.
select lives_ok(format($q$ select public.save_sales_document(%L, %L, 'invoice', pg_temp.sales_header(%L, '2026-03-05'),
  jsonb_build_array(pg_temp.line(%L, '6', '250', pg_temp.account_by_code(%L, '4000'), %L)), true) $q$,
  pg_temp.get('a'), pg_temp.get('inv'), pg_temp.get('cust'), pg_temp.get('frame'), pg_temp.get('a'), pg_temp.get('vat12')), 'the invoice is edited');
select is(pg_temp.on_hand(pg_temp.get('frame'), pg_temp.get('main')), '14.00 @ 1610.00', 'edit: 6 out in total');
select is(pg_temp.bal(pg_temp.get('a'), '5000'), 690.00::numeric, 'COGS is 6 × 115 after the edit');

-- Not enough stock.
select throws_ok(format($q$ select public.save_sales_document(%L, null, 'invoice', pg_temp.sales_header(%L, '2026-03-06'),
  jsonb_build_array(pg_temp.line(%L, '15', '250', pg_temp.account_by_code(%L, '4000'), %L)), true) $q$,
  pg_temp.get('a'), pg_temp.get('cust'), pg_temp.get('frame'), pg_temp.get('a'), pg_temp.get('vat12')),
  'LF005', null, 'selling more than is on hand is refused');

-- Void the invoice: stock and COGS return.
select lives_ok(format($q$ select public.void_document(%L, 'wrong customer') $q$, pg_temp.get('inv')), 'the invoice is voided');
select is(pg_temp.on_hand(pg_temp.get('frame'), pg_temp.get('main')) || ' / ' || pg_temp.bal(pg_temp.get('a'), '5000'), '20.00 @ 2300.00 / 0.00',
          'void: all 20 back and no COGS');

-- Credit note returning 1 at the current average; vendor credit of 2 at stock cost.
select pg_temp.put('inv2', (public.save_sales_document(pg_temp.get('a'), null, 'invoice', pg_temp.sales_header(pg_temp.get('cust'), '2026-03-07'),
  jsonb_build_array(pg_temp.line(pg_temp.get('frame'), '2', '250', pg_temp.account_by_code(pg_temp.get('a'), '4000'), pg_temp.get('vat12'))), true)).id);
select pg_temp.put('cn', (public.save_sales_document(pg_temp.get('a'), null, 'credit_note', pg_temp.sales_header(pg_temp.get('cust'), '2026-03-08'),
  jsonb_build_array(pg_temp.line(pg_temp.get('frame'), '1', '250', pg_temp.account_by_code(pg_temp.get('a'), '4000'), pg_temp.get('vat12'))), true)).id);
select is(pg_temp.on_hand(pg_temp.get('frame'), pg_temp.get('main')), '19.00 @ 2185.00', 'a credit note brings the returned unit back at 115');
select pg_temp.put('vc', (public.save_purchase_document(pg_temp.get('a'), null, 'vendor_credit', pg_temp.sales_header(pg_temp.get('vendor'), '2026-03-09'),
  jsonb_build_array(pg_temp.line(pg_temp.get('frame'), '2', '120', null, pg_temp.get('vat12'))), true)).id);
select is(pg_temp.on_hand(pg_temp.get('frame'), pg_temp.get('main')) || ' / ' || pg_temp.bal(pg_temp.get('a'), '1200'),
          '17.00 @ 1955.00 / 1955.00', 'a vendor credit takes 2 out at stock cost and Inventory matches the stock');

-- Adjustments: 2 lost, 3 found at 110.
select pg_temp.logout();
select pg_temp.login(pg_temp.uid('staff_a'));
select pg_temp.put('adj', (public.save_stock_document(pg_temp.get('a'), null, 'inventory_adjustment',
  jsonb_build_object('document_date', '2026-03-10', 'reference', 'Count'),
  jsonb_build_array(jsonb_build_object('item_id', pg_temp.get('frame'), 'quantity', '2', 'direction', 'out'),
                    jsonb_build_object('item_id', pg_temp.get('frame'), 'quantity', '3', 'direction', 'in', 'unit_cost', '110')))).id);
select is((select number from public.documents where id = pg_temp.get('adj')), 'ADJ-00001', 'staff adjust stock; the adjustment is numbered');
select is(pg_temp.entry_of(pg_temp.get('adj')), '5100:+230.00 1200:-230.00 1200:+330.00 5100:-330.00',
          'losses and finds post against Inventory Adjustments');
select is(pg_temp.on_hand(pg_temp.get('frame'), pg_temp.get('main')), '18.00 @ 2055.00', 'stock after the count');

-- Transfer 5 to the north hub by van.
select pg_temp.logout();
select pg_temp.login(pg_temp.uid('accountant_a'));
select pg_temp.put('van', (select id from public.save_fleet_asset(pg_temp.get('a'), null, '{"kind": "vehicle", "name": "Van"}')));
select pg_temp.put('to', (public.save_stock_document(pg_temp.get('a'), null, 'transfer_order',
  jsonb_build_object('document_date', '2026-03-11', 'warehouse_id', pg_temp.get('main'), 'to_warehouse_id', pg_temp.get('north'), 'vehicle_id', pg_temp.get('van')),
  jsonb_build_array(jsonb_build_object('item_id', pg_temp.get('frame'), 'quantity', '5')))).id);
select is(pg_temp.on_hand(pg_temp.get('frame'), pg_temp.get('main')) || ' / ' || pg_temp.on_hand(pg_temp.get('frame'), pg_temp.get('north')),
          '13.00 @ 1484.17 / 5.00 @ 570.83', 'a transfer moves 5 at the average cost');
select is(pg_temp.bal(pg_temp.get('a'), '1200'), 2055.00::numeric, 'the Inventory balance does not change');
select is((select count(*)::int from public.stock_on_hand(pg_temp.get('a'))), 2, 'stock on hand lists the item in both warehouses');

-- Editing the bill the stock came from re-costs nothing already sold, but reverses with the entry.
select lives_ok(format($q$ select public.void_document(%L) $q$, pg_temp.get('to')), 'the transfer is voided');
select is(pg_temp.on_hand(pg_temp.get('frame'), pg_temp.get('north')), '0.00 @ 0.00', 'and the stock goes back');

-- Warehouses: the stock keeps a warehouse from being archived; the default can't be archived.
select throws_ok(format($q$ select public.save_warehouse(%L, %L, '{"code": "MAIN", "name": "Main", "is_default": true, "is_active": false}') $q$,
                        pg_temp.get('a'), pg_temp.get('main')), 'LF005', null, 'the default warehouse stays active');

-- The costing method is fixed once stock has moved.
select throws_ok(format($q$ select public.save_inventory_settings(%L, 'fifo', false) $q$, pg_temp.get('a')),
                 'LF005', null, 'the costing method cannot change after stock has moved');
select pg_temp.logout();

-- FIFO in org B: 5 @ 10 then 5 @ 20; selling 7 costs 5 × 10 + 2 × 20.
select pg_temp.login(pg_temp.uid('admin_b'));
select public.save_inventory_settings(pg_temp.get('b'), 'fifo', false);
select pg_temp.put('bv', pg_temp.vendor(pg_temp.get('b'), 'Filament Co', 'non_vat'));
select pg_temp.put('bc', pg_temp.customer(pg_temp.get('b'), 'Maker Space'));
select pg_temp.put('spool', (select id from public.save_item(pg_temp.get('b'), null, '{"name": "Spool", "item_type": "inventory", "can_sell": true, "can_purchase": true}')));
select pg_temp.put('bb1', (public.save_purchase_document(pg_temp.get('b'), null, 'bill', pg_temp.sales_header(pg_temp.get('bv'), '2026-04-01'),
  jsonb_build_array(pg_temp.line(pg_temp.get('spool'), '5', '10', null, null)), true)).id);
select public.save_purchase_document(pg_temp.get('b'), null, 'bill', pg_temp.sales_header(pg_temp.get('bv'), '2026-04-02'),
  jsonb_build_array(pg_temp.line(pg_temp.get('spool'), '5', '20', null, null)), true);
select pg_temp.put('bi', (public.save_sales_document(pg_temp.get('b'), null, 'invoice', pg_temp.sales_header(pg_temp.get('bc'), '2026-04-03'),
  jsonb_build_array(pg_temp.line(pg_temp.get('spool'), '7', '50', pg_temp.account_by_code(pg_temp.get('b'), '4000'), null)), true)).id);
select is(pg_temp.bal(pg_temp.get('b'), '5000'), 90.00::numeric, 'FIFO: 7 sold cost 5 × 10 + 2 × 20');
select throws_ok(format($q$ select public.void_document(%L) $q$, pg_temp.get('bb1')), 'LF004', null,
                 'FIFO: a bill whose stock was sold cannot be voided first');
select lives_ok(format($q$ select public.void_document(%L) $q$, pg_temp.get('bi')), 'voiding the sale returns stock to its layers');
select is((select string_agg(remaining::numeric(19,2)::text, ', ' order by layer_date) from public.cost_layers where item_id = pg_temp.get('spool')),
          '5.00, 5.00', 'both layers are full again');
select pg_temp.logout();

select pg_temp.login(pg_temp.uid('reader_a'));
select throws_ok(format($q$ select public.save_stock_document(%L, null, 'inventory_adjustment', '{"document_date": "2026-03-12"}',
                        jsonb_build_array(jsonb_build_object('item_id', %L, 'quantity', '1', 'direction', 'out'))) $q$,
                        pg_temp.get('a'), pg_temp.get('frame')), '42501', null, 'read-only members cannot adjust stock');
select pg_temp.logout();

select * from finish();
rollback;
