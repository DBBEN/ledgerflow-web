-- Customer portal, payment methods and reported payments: links (one active, revocable), what a
-- link shows, who may call what, reporting a payment and staff confirming or declining it.
begin;
\ir _helpers.psql
select plan(18);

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

-- Payment methods
select pg_temp.login(pg_temp.uid('staff_a'));
select throws_ok(format($q$ select public.save_payment_method(%L, null, %L) $q$, pg_temp.get('a'),
                        jsonb_build_object('kind', 'bank', 'name', 'BPI', 'deposit_account_id', pg_temp.get('bank'))),
                 '42501', null, 'staff cannot set payment methods');
select pg_temp.logout();
select pg_temp.login(pg_temp.uid('admin_a'));
select throws_ok(format($q$ select public.save_payment_method(%L, null, %L) $q$, pg_temp.get('a'),
                        jsonb_build_object('kind', 'bank', 'name', 'BPI', 'deposit_account_id', pg_temp.get('sales'))),
                 'LF005', null, 'payments by a method are deposited into a money account');
select pg_temp.put('bpi', (public.save_payment_method(pg_temp.get('a'), null, jsonb_build_object('kind', 'bank', 'name', 'BPI Current',
  'account_name', 'Org A Inc.', 'account_number', '1234-5678', 'deposit_account_id', pg_temp.get('bank')))).id);
select pg_temp.put('off', (public.save_payment_method(pg_temp.get('a'), null, jsonb_build_object('kind', 'e_wallet', 'name', 'Old wallet',
  'deposit_account_id', pg_temp.get('bank'), 'is_active', false))).id);
select pg_temp.logout();

-- What the link shows (called by the server as service_role; the test owner here)
select is((select s -> 'customer' ->> 'name' || ' ' || jsonb_array_length(s -> 'documents') || ' ' || (s -> 'documents' -> 0 ->> 'number')
                  || ' ' || jsonb_array_length(s -> 'payment_methods') || ' ' || (s -> 'payment_methods' -> 0 ->> 'account_number')
           from public.portal_summary(pg_temp.token('t')) s),
          'Acme Retail 1 INV-00001 1 1234-5678', 'the customer''s posted invoices and the active payment methods');
select throws_ok(format($q$ select public.portal_summary(%L) $q$, pg_temp.token('old')), 'LF005', null, 'a replaced link stops working');
select throws_ok($q$ select public.portal_summary('nope') $q$, 'LF005', null, 'an unknown token is refused');
select is(public.portal_document(pg_temp.token('t'), pg_temp.get('inv')), pg_temp.get('a'), 'the PDF of its own invoice');
select throws_ok(format($q$ select public.portal_document(%L, %L) $q$, pg_temp.token('t'), pg_temp.get('theirs')),
                 'LF005', null, 'not another customer''s invoice');

-- Reporting a payment
select throws_ok(format($q$ select public.portal_report_payment(%L, %L, %L) $q$, pg_temp.token('t'), pg_temp.get('inv'),
                        jsonb_build_object('amount', '5000', 'paid_on', '2026-03-05', 'payment_method_id', pg_temp.get('bpi'))),
                 'LF005', null, 'no more than the balance');
select throws_ok(format($q$ select public.portal_report_payment(%L, %L, %L) $q$, pg_temp.token('t'), pg_temp.get('theirs'),
                        jsonb_build_object('amount', '100', 'paid_on', '2026-03-05')),
                 'LF004', null, 'only for the link''s own open invoices');
select throws_ok(format($q$ select public.portal_report_payment(%L, %L, %L) $q$, pg_temp.token('t'), pg_temp.get('inv'),
                        jsonb_build_object('amount', '100', 'paid_on', '2026-03-05', 'payment_method_id', pg_temp.get('off'))),
                 'LF005', null, 'by an active method');
select pg_temp.put('r1', (public.portal_report_payment(pg_temp.token('t'), pg_temp.get('inv'),
  jsonb_build_object('amount', '1120', 'paid_on', '2026-03-05', 'payment_method_id', pg_temp.get('bpi'), 'reference', 'IB-7781'))).id);
select is((select (s -> 'documents' -> 0 ->> 'reported')::numeric(19,2)::text from public.portal_summary(pg_temp.token('t')) s), '1120.00',
          'the portal shows the payment as reported');

select pg_temp.login(pg_temp.uid('staff_a'));
select public.confirm_payment_report(pg_temp.get('r1'));
select is((select r.status || ' ' || d.status || ' ' || p.total::numeric(19,2) || ' ' || p.reference || ' ' || p.payment_method
           from public.payment_reports r join public.documents d on d.id = r.document_id join public.documents p on p.id = r.payment_document_id
           where r.id = pg_temp.get('r1')),
          'confirmed paid 1120.00 IB-7781 BPI Current', 'confirming records the payment by that method and the invoice is paid');
select is(pg_temp.entry_of((select payment_document_id from public.payment_reports where id = pg_temp.get('r1'))), '1100:-1120.00 1020:+1120.00',
          'into the method''s deposit account, on the date paid');
select throws_ok(format($q$ select public.confirm_payment_report(%L) $q$, pg_temp.get('r1')), 'LF004', null, 'once');
select pg_temp.logout();

select pg_temp.login(pg_temp.uid('accountant_a'));
select pg_temp.put('inv2', (public.save_sales_document(pg_temp.get('a'), null, 'invoice', pg_temp.sales_header(pg_temp.get('acme'), '2026-03-05'),
  jsonb_build_array(pg_temp.sales_line(pg_temp.get('sales'), '200', pg_temp.get('vat12'))), true)).id);
select pg_temp.logout();
select pg_temp.put('r2', (public.portal_report_payment(pg_temp.token('t'), pg_temp.get('inv2'),
  jsonb_build_object('amount', '224', 'paid_on', '2026-03-06'))).id);
select pg_temp.login(pg_temp.uid('staff_a'));
select is((select r.status || ' ' || r.decline_reason || ' ' || d.status from public.decline_payment_report(pg_temp.get('r2'), 'Not in the bank yet') r
           join public.documents d on d.id = r.document_id),
          'declined Not in the bank yet open', 'declining keeps the invoice open, with the reason');
select pg_temp.logout();

select * from finish();
rollback;
