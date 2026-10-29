-- Customer portal and online payments: links (one active, revocable), what a link shows, who
-- may call what, starting a payment, and recording gateway events once (or with an error).
begin;
\ir _helpers.psql
select plan(16);

select pg_temp.setup_two_orgs();
select pg_temp.put('a', pg_temp.org('org-a'));
select pg_temp.put('acme', pg_temp.customer(pg_temp.get('a'), 'Acme Retail'));
select pg_temp.put('other', pg_temp.customer(pg_temp.get('a'), 'Other Co'));
select pg_temp.put('sales', pg_temp.account_by_code(pg_temp.get('a'), '4000'));
select pg_temp.put('vat12', pg_temp.tax_code(pg_temp.get('a'), 'VAT12'));
select pg_temp.put('bank', pg_temp.account(pg_temp.get('a'), 'default_bank'));
create temp table _tokens (k text primary key, v text);
grant all on _tokens to authenticated;
create function pg_temp.token(p_key text) returns text language sql security definer as $$ select v from _tokens where k = p_key $$;

select pg_temp.login(pg_temp.uid('accountant_a'));
select pg_temp.put('inv', (public.save_sales_document(pg_temp.get('a'), null, 'invoice', pg_temp.sales_header(pg_temp.get('acme'), '2026-03-01'),
  jsonb_build_array(pg_temp.sales_line(pg_temp.get('sales'), '1000', pg_temp.get('vat12'))), true)).id);
select pg_temp.put('draft', (public.save_sales_document(pg_temp.get('a'), null, 'invoice', pg_temp.sales_header(pg_temp.get('acme'), '2026-03-02'),
  jsonb_build_array(pg_temp.sales_line(pg_temp.get('sales'), '50', pg_temp.get('vat12'))), false)).id);
select pg_temp.put('theirs', (public.save_sales_document(pg_temp.get('a'), null, 'invoice', pg_temp.sales_header(pg_temp.get('other'), '2026-03-01'),
  jsonb_build_array(pg_temp.sales_line(pg_temp.get('sales'), '500', pg_temp.get('vat12'))), true)).id);
insert into _tokens values ('old', public.create_portal_link(pg_temp.get('acme')));
insert into _tokens values ('t', public.create_portal_link(pg_temp.get('acme')));
select is((select count(*)::int from public.customer_portal_links where contact_id = pg_temp.get('acme') and revoked_at is null), 1,
          'a customer has one active link; a new one revokes the old');
select pg_temp.logout();

select pg_temp.login(pg_temp.uid('reader_a'));
select throws_ok(format($q$ select public.create_portal_link(%L) $q$, pg_temp.get('acme')), '42501', null, 'read-only members cannot share links');
select throws_ok(format($q$ select public.portal_summary(%L) $q$, pg_temp.token('t')), '42501', null,
                 'signed-in members cannot call the portal functions (the server does)');
select pg_temp.logout();

-- What the link shows (called by the server as service_role; the test owner here)
select is((select s -> 'customer' ->> 'name' || ' ' || jsonb_array_length(s -> 'documents') || ' ' || (s -> 'documents' -> 0 ->> 'number')
                  || ' ' || (s ->> 'online_payments')
           from public.portal_summary(pg_temp.token('t')) s),
          'Acme Retail 1 INV-00001 false', 'the customer''s posted invoices, not drafts or other customers''');
select throws_ok(format($q$ select public.portal_summary(%L) $q$, pg_temp.token('old')), 'LF005', null, 'a replaced link stops working');
select throws_ok($q$ select public.portal_summary('nope') $q$, 'LF005', null, 'an unknown token is refused');
select is(public.portal_document(pg_temp.token('t'), pg_temp.get('inv')), pg_temp.get('a'), 'the PDF of its own invoice');
select throws_ok(format($q$ select public.portal_document(%L, %L) $q$, pg_temp.token('t'), pg_temp.get('theirs')),
                 'LF005', null, 'not another customer''s invoice');
select throws_ok(format($q$ select public.portal_start_payment(%L, %L) $q$, pg_temp.token('t'), pg_temp.get('inv')),
                 'LF004', null, 'no online payment until it is turned on');

-- Settings
select pg_temp.login(pg_temp.uid('staff_a'));
select throws_ok(format($q$ select public.save_online_payment_settings(%L, %L) $q$, pg_temp.get('a'),
                        jsonb_build_object('enabled', true, 'provider', 'test', 'account_id', pg_temp.get('bank'))),
                 '42501', null, 'staff cannot turn on online payments');
select pg_temp.logout();
select pg_temp.login(pg_temp.uid('admin_a'));
select throws_ok(format($q$ select public.save_online_payment_settings(%L, %L) $q$, pg_temp.get('a'),
                        jsonb_build_object('enabled', true, 'provider', 'test', 'account_id', pg_temp.get('sales'))),
                 'LF005', null, 'payments go into a money account');
select public.save_online_payment_settings(pg_temp.get('a'), jsonb_build_object('enabled', true, 'provider', 'test', 'account_id', pg_temp.get('bank')));
select pg_temp.logout();

-- Paying
select pg_temp.put('intent', (public.portal_start_payment(pg_temp.token('t'), pg_temp.get('inv'))).id);
select public.attach_payment_checkout(pg_temp.get('intent'), 'test_1', 'http://localhost/checkout');
select public.record_gateway_payment('test', 'test_1', 'paid', 1120);
select is((select i.status || ' ' || d.status || ' ' || p.total::numeric(19,2) || ' ' || p.payment_method || ' ' || (p.created_by = pg_temp.uid('admin_a'))
           from public.payment_intents i join public.documents d on d.id = i.document_id join public.documents p on p.id = i.payment_document_id
           where i.id = pg_temp.get('intent')),
          'paid paid 1120.00 Online payment true', 'a paid event records the payment, as the member who set it up, and the invoice is paid');
select is(pg_temp.entry_of((select payment_document_id from public.payment_intents where id = pg_temp.get('intent'))), '1100:-1120.00 1020:+1120.00',
          'into the chosen account');
select public.record_gateway_payment('test', 'test_1', 'paid', 1120);
select is((select count(*)::int from public.documents where organization_id = pg_temp.get('a') and document_type = 'customer_payment'), 1,
          'the same event again records nothing more');

select pg_temp.login(pg_temp.uid('accountant_a'));
select pg_temp.put('inv2', (public.save_sales_document(pg_temp.get('a'), null, 'invoice', pg_temp.sales_header(pg_temp.get('acme'), '2026-03-05'),
  jsonb_build_array(pg_temp.sales_line(pg_temp.get('sales'), '200', pg_temp.get('vat12'))), true)).id);
select pg_temp.logout();
select pg_temp.put('intent2', (public.portal_start_payment(pg_temp.token('t'), pg_temp.get('inv2'))).id);
select public.attach_payment_checkout(pg_temp.get('intent2'), 'test_2', null);
select public.record_gateway_payment('test', 'test_2', 'paid', 100);
select is((select status || ' ' || (payment_document_id is null) || ' ' || (error like 'Paid 100 but 224.0000 was expected%')
           from public.payment_intents where id = pg_temp.get('intent2')),
          'paid true true', 'a different amount is not recorded automatically; the error says why');

select pg_temp.put('intent3', (public.portal_start_payment(pg_temp.token('t'), pg_temp.get('inv2'))).id);
select public.attach_payment_checkout(pg_temp.get('intent3'), 'test_3', null);
select public.record_gateway_payment('test', 'test_3', 'failed', null);
select is((select status from public.payment_intents where id = pg_temp.get('intent3')), 'failed', 'a failed payment is marked so');

select * from finish();
rollback;
