-- Point of sale: the cashier role, registers, sessions, sales (cash with change, e-wallet),
-- stock and COGS from the register's warehouse, approvals skipped, closing with a shortage.
begin;
\ir _helpers.psql
select plan(18);

select pg_temp.setup_two_orgs();
select pg_temp.put('a', pg_temp.org('org-a'));
select pg_temp.create_user(pg_temp.uid('cashier_a'), 'cashier.a@example.test');
select pg_temp.add_member(pg_temp.get('a'), pg_temp.uid('cashier_a'), 'cashier');
select pg_temp.put('vendor', pg_temp.vendor(pg_temp.get('a'), 'Gadget Supplier'));
select pg_temp.put('cash', pg_temp.account(pg_temp.get('a'), 'cash_on_hand'));
select pg_temp.put('bank', pg_temp.account(pg_temp.get('a'), 'default_bank'));

select is((select string_agg(rp.permission_key, ', ') from public.role_permissions rp join public.roles r on r.id = rp.role_id
           where r.organization_id = pg_temp.get('a') and r.system_key = 'cashier'),
          'pos.sales.create', 'every organization has a Cashier role that can only use the till');

-- Approvals on for every sales receipt: till sales still post.
update public.organization_settings set approvals = '{"enabled": true, "document_types": ["sales_receipt"], "min_amount": 0}'
where organization_id = pg_temp.get('a');
insert into public.payment_methods (organization_id, kind, name, deposit_account_id)
values (pg_temp.get('a'), 'e_wallet', 'GCash', pg_temp.get('bank'));
select pg_temp.put('gcash', (select id from public.payment_methods where organization_id = pg_temp.get('a') and name = 'GCash'));

select pg_temp.login(pg_temp.uid('accountant_a'));
select pg_temp.put('buds', (select id from public.save_item(pg_temp.get('a'), null, jsonb_build_object(
  'name', 'Earbuds', 'barcode', '4800001', 'item_type', 'inventory', 'can_sell', true, 'can_purchase', true, 'show_in_pos', true,
  'sales_price', '112', 'sales_tax_code_id', pg_temp.tax_code(pg_temp.get('a'), 'VAT12')))));
select pg_temp.put('cable', (select id from public.save_item(pg_temp.get('a'), null, jsonb_build_object(
  'name', 'Cable', 'can_sell', true, 'sales_price', '50', 'sales_tax_code_id', pg_temp.tax_code(pg_temp.get('a'), 'VAT12')))));
select public.save_purchase_document(pg_temp.get('a'), null, 'bill', pg_temp.sales_header(pg_temp.get('vendor'), '2026-03-01'),
  jsonb_build_array(jsonb_build_object('item_id', pg_temp.get('buds'), 'description', 'Earbuds', 'quantity', '10', 'unit_price', '50',
    'discount_rate', '0', 'tax_code_id', pg_temp.tax_code(pg_temp.get('a'), 'VAT12'))), true);
select is((select barcode from public.items where id = pg_temp.get('buds')), '4800001', 'items keep a barcode');
select throws_ok(format($q$ select public.save_pos_register(%L, null, jsonb_build_object('name', 'Front', 'cash_account_id', %L,
                        'warehouse_id', (select id from public.warehouses where organization_id = %L and is_default))) $q$,
                        pg_temp.get('a'), pg_temp.get('bank'), pg_temp.get('a')), 'LF005', null, 'the cash drawer must be a cash account');
select pg_temp.put('reg', (select id from public.save_pos_register(pg_temp.get('a'), null, jsonb_build_object('name', 'Front counter',
  'cash_account_id', pg_temp.get('cash'), 'warehouse_id', (select id from public.warehouses where organization_id = pg_temp.get('a') and is_default)))));
select pg_temp.logout();

select pg_temp.login(pg_temp.uid('cashier_a'));
select throws_ok(format($q$ select public.save_pos_register(%L, null, '{"name": "Mine"}') $q$, pg_temp.get('a')), '42501', null,
                 'cashiers cannot set up registers');
select pg_temp.put('s', (select id from public.open_pos_session(pg_temp.get('reg'), 1000)));
select throws_ok(format($q$ select public.open_pos_session(%L, 0) $q$, pg_temp.get('reg')), 'LF004', null, 'a register opens once at a time');

-- 2 earbuds, cash 300.
select pg_temp.put('sale', (public.pos_sale(pg_temp.get('s'), jsonb_build_object(
  'lines', jsonb_build_array(jsonb_build_object('item_id', pg_temp.get('buds'), 'quantity', '2')),
  'payment', jsonb_build_object('option', 'cash', 'tendered', '300')))).id);
select is((select document_type::text || ' ' || status::text || ' ' || total::numeric(19,2)::text || ' ' || pos_change::numeric(19,2)::text
           || ' ' || payment_method from public.documents where id = pg_temp.get('sale')),
          'sales_receipt paid 250.88 49.12 Cash', 'a cash sale posts a paid sales receipt and records the change');
select is(pg_temp.entry_of(pg_temp.get('sale')), '1000:+250.88 4000:-224.00 2200:-26.88 5000:+100.00 1200:-100.00',
          'the drawer is debited; stock leaves the register''s warehouse at cost');
select is((select quantity::numeric(19,2) from private.stock_level(pg_temp.get('buds'),
           (select id from public.warehouses where organization_id = pg_temp.get('a') and is_default))), 8.00::numeric, '8 left in stock');
select throws_ok(format($q$ select public.pos_sale(%L, jsonb_build_object('lines', jsonb_build_array(jsonb_build_object('item_id', %L, 'quantity', '1')),
                        'payment', jsonb_build_object('option', 'cash', 'tendered', '100'))) $q$, pg_temp.get('s'), pg_temp.get('buds')),
                 'LF005', null, 'cash received must cover the total');
select throws_ok(format($q$ select public.pos_sale(%L, jsonb_build_object('lines', jsonb_build_array(jsonb_build_object('item_id', %L, 'quantity', '1')),
                        'payment', jsonb_build_object('option', 'cash', 'tendered', '100'))) $q$, pg_temp.get('s'), pg_temp.get('cable')),
                 'LF005', null, 'items not shown in the POS cannot be sold there');
select throws_ok(format($q$ select public.pos_sale(%L, jsonb_build_object('lines', jsonb_build_array(jsonb_build_object('item_id', %L, 'quantity', '1')),
                        'payment', jsonb_build_object('option', 'card'))) $q$, pg_temp.get('s'), pg_temp.get('buds')),
                 'LF005', null, 'a register without a card account takes no cards');

-- 1 earbud by GCash with 10% off: lands in GCash's deposit account.
select pg_temp.put('sale2', (public.pos_sale(pg_temp.get('s'), jsonb_build_object(
  'lines', jsonb_build_array(jsonb_build_object('item_id', pg_temp.get('buds'), 'quantity', '1', 'discount_rate', '0.1')),
  'payment', jsonb_build_object('option', pg_temp.get('gcash'), 'reference', 'GC-7781')))).id);
select is((select (cash_account_id = pg_temp.get('bank'))::text || ' ' || payment_method || ' ' || reference || ' ' || total::numeric(19,2)::text
           from public.documents where id = pg_temp.get('sale2')), 'true GCash GC-7781 112.90', 'an e-wallet sale is paid into the method''s account');
select is((select string_agg(payment_method || ' ' || sales || ' ' || total::numeric(19,2), ', ') from public.pos_session_summary(pg_temp.get('s'))),
          'Cash 1 250.88, GCash 1 112.90', 'the session summary groups sales by payment');

select throws_ok(format($q$ select public.save_sales_document(%L, null, 'invoice', pg_temp.sales_header(null, '2026-03-02'), '[]') $q$,
                        pg_temp.get('a')), '42501', null, 'cashiers cannot raise documents in the back office');
select pg_temp.logout();

select pg_temp.login(pg_temp.uid('staff_a'));
select throws_ok(format($q$ select public.pos_sale(%L, '{"lines": []}') $q$, pg_temp.get('s')), '42501', null,
                 'someone else cannot sell on the cashier''s open register');
select pg_temp.logout();

-- Close with 10.88 short (expected 1,000 + 250.88).
select pg_temp.login(pg_temp.uid('cashier_a'));
select public.close_pos_session(pg_temp.get('s'), 1240, 'Short after the rush');
select is((select status || ' ' || expected_cash::numeric(19,2)::text || ' ' || difference::numeric(19,2)::text from public.pos_sessions where id = pg_temp.get('s')),
          'closed 1250.88 -10.88', 'closing compares the count with the float plus cash sales');
select is(pg_temp.entry_of((select over_short_document_id from public.pos_sessions where id = pg_temp.get('s'))), '1000:-10.88 6250:+10.88',
          'a shortage posts a journal to Cash Over and Short');
select throws_ok(format($q$ select public.pos_sale(%L, '{"lines": []}') $q$, pg_temp.get('s')), 'LF004', null, 'a closed session takes no sales');
select pg_temp.logout();

select * from finish();
rollback;
