-- Vendor payments (partial, prepayments, EWT on payment), vendor credits applied and
-- refunded, voids and edit guards, issued 2307 certificates, AP aging and the vendor
-- statement from the ledger, tenant isolation.
begin;
\ir _helpers.psql
select plan(27);

select pg_temp.setup_two_orgs();
select pg_temp.put('a', pg_temp.org('org-a'));
update public.organization_settings set withholding_enabled = true where organization_id = pg_temp.get('a');
select pg_temp.put('lex', pg_temp.vendor(pg_temp.get('a'), 'Lex Partners'));
select pg_temp.put('fees', pg_temp.account_by_code(pg_temp.get('a'), '6160'));
select pg_temp.put('vat12', pg_temp.tax_code(pg_temp.get('a'), 'VAT12'));
select pg_temp.put('wc010', pg_temp.tax_code(pg_temp.get('a'), 'WC010'));
select pg_temp.put('bank', pg_temp.account(pg_temp.get('a'), 'default_bank'));

select pg_temp.login(pg_temp.uid('accountant_a'));
-- B1: 10,000 + VAT, EWT 10% on the bill → owe 10,200
select pg_temp.put('b1', (public.save_purchase_document(pg_temp.get('a'), null, 'bill',
  pg_temp.sales_header(pg_temp.get('lex'), '2026-02-01'),
  jsonb_build_array(pg_temp.sales_line(pg_temp.get('fees'), '10000', pg_temp.get('vat12'), pg_temp.get('wc010'))), true)).id);

-- ---------------------------------------------------------------- partial payment, then overpayment
select pg_temp.put('p1', (public.save_vendor_payment(pg_temp.get('a'), null,
  jsonb_build_object('contact_id', pg_temp.get('lex'), 'document_date', '2026-02-15', 'cash_account_id', pg_temp.get('bank'), 'amount', '5000'),
  jsonb_build_array(jsonb_build_object('target_document_id', pg_temp.get('b1'), 'amount', '5000')))).id);
select is(pg_temp.entry_of(pg_temp.get('p1')), '2000:+5000.00 1020:-5000.00', 'vendor payment: Dr AP / Cr Bank');
select is(((pg_temp.doc_row(pg_temp.get('p1'))).number, (pg_temp.doc_row(pg_temp.get('b1'))).status,
           (pg_temp.doc_row(pg_temp.get('b1'))).balance_due)::text, '(PM-00001,partially_paid,5200.0000)',
          'the payment is numbered and the bill is partially paid');

select pg_temp.put('p2', (public.save_vendor_payment(pg_temp.get('a'), null,
  jsonb_build_object('contact_id', pg_temp.get('lex'), 'document_date', '2026-02-16', 'cash_account_id', pg_temp.get('bank'), 'amount', '6000'),
  jsonb_build_array(jsonb_build_object('target_document_id', pg_temp.get('b1'), 'amount', '5200')))).id);
select is(pg_temp.entry_of(pg_temp.get('p2')), '2000:+5200.00 1020:-6000.00 2000:+800.00',
          'the excess is a prepayment: an open debit on AP for the payment itself');
select is(((pg_temp.doc_row(pg_temp.get('b1'))).status, (pg_temp.doc_row(pg_temp.get('p2'))).balance_due)::text, '(paid,800.0000)',
          'the bill is paid and 800 is left to apply');
select throws_ok(
  format($q$ select public.save_vendor_payment(%L, null, jsonb_build_object('contact_id', %L, 'document_date', '2026-02-17',
            'cash_account_id', %L, 'amount', '100'), jsonb_build_array(jsonb_build_object('target_document_id', %L, 'amount', '100'))) $q$,
         pg_temp.get('a'), pg_temp.get('lex'), pg_temp.get('bank'), pg_temp.get('b1')),
  'LF005', null, 'a paid bill takes no more payments'
);

-- ---------------------------------------------------------------- vendor credit applied
select pg_temp.put('vc', (public.save_purchase_document(pg_temp.get('a'), null, 'vendor_credit',
  pg_temp.sales_header(pg_temp.get('lex'), '2026-02-20'),
  jsonb_build_array(pg_temp.sales_line(pg_temp.get('fees'), '1000', pg_temp.get('vat12'))), true)).id);
select is(pg_temp.entry_of(pg_temp.get('vc')), '2000:+1120.00 6160:-1000.00 1310:-120.00',
          'vendor credit: Dr AP 1,120 / Cr Professional Fees 1,000 / Cr Input VAT 120');
select is(((pg_temp.doc_row(pg_temp.get('vc'))).number, (pg_temp.doc_row(pg_temp.get('vc'))).status,
           (pg_temp.doc_row(pg_temp.get('vc'))).balance_due)::text, '(VC-00001,open,1120.0000)', 'the credit is open');

select pg_temp.put('b2', (public.save_purchase_document(pg_temp.get('a'), null, 'bill',
  pg_temp.sales_header(pg_temp.get('lex'), '2026-02-21'),
  jsonb_build_array(pg_temp.sales_line(pg_temp.get('fees'), '2000', pg_temp.get('vat12'))), true)).id);
select public.apply_credit(pg_temp.get('vc'), jsonb_build_array(jsonb_build_object('target_document_id', pg_temp.get('b2'), 'amount', '1120')), '2026-02-21');
select is(((pg_temp.doc_row(pg_temp.get('b2'))).status, (pg_temp.doc_row(pg_temp.get('b2'))).balance_due,
           (pg_temp.doc_row(pg_temp.get('vc'))).status)::text, '(partially_paid,1120.0000,closed)',
          'applying the vendor credit halves the bill and closes the credit');
select is(
  (select string_agg(a.code || ':' || case when jl.debit > 0 then '+' || jl.debit::numeric(19,2) else '-' || jl.credit::numeric(19,2) end, ' ' order by jl.line_no)
   from public.journal_entries je join public.journal_lines jl on jl.journal_entry_id = je.id join public.accounts a on a.id = jl.account_id
   where je.document_id = pg_temp.get('vc') and je.entry_kind = 'application'),
  '2000:-1120.00 2000:+1120.00', 'the application moves AP from the credit to the bill (zero net)');

select public.apply_credit(pg_temp.get('p2'), jsonb_build_array(jsonb_build_object('target_document_id', pg_temp.get('b2'), 'amount', '800')), '2026-02-22');
select is(((pg_temp.doc_row(pg_temp.get('b2'))).balance_due, (pg_temp.doc_row(pg_temp.get('p2'))).balance_due)::text, '(320.0000,0.0000)',
          'the prepayment is applied to the next bill');
select throws_ok(
  format($q$ select public.save_vendor_payment(%L, %L, jsonb_build_object('contact_id', %L, 'document_date', '2026-02-16',
            'cash_account_id', %L, 'amount', '5200'), jsonb_build_array(jsonb_build_object('target_document_id', %L, 'amount', '5200'))) $q$,
         pg_temp.get('a'), pg_temp.get('p2'), pg_temp.get('lex'), pg_temp.get('bank'), pg_temp.get('b1')),
  'LF004', null, 'a payment whose prepayment was applied cannot be edited until the application is removed'
);
select throws_ok(
  format($q$ select public.save_vendor_payment(%L, null, jsonb_build_object('contact_id', %L, 'document_date', '2026-02-23',
            'cash_account_id', %L, 'amount', '288'), jsonb_build_array(jsonb_build_object('target_document_id', %L, 'amount', '320',
            'withholding_amount', '32', 'withholding_code_id', %L))) $q$,
         pg_temp.get('a'), pg_temp.get('lex'), pg_temp.get('bank'), pg_temp.get('b2'), pg_temp.get('wc010')),
  'LF005', null, 'no EWT on payment for bills that recognize it on the bill'
);

-- ---------------------------------------------------------------- EWT on payment
select pg_temp.logout();
update public.organization_settings set ewt_recognition = 'on_payment' where organization_id = pg_temp.get('a');
select pg_temp.login(pg_temp.uid('accountant_a'));
select pg_temp.put('b3', (public.save_purchase_document(pg_temp.get('a'), null, 'bill',
  pg_temp.sales_header(pg_temp.get('lex'), '2026-03-01'),
  jsonb_build_array(pg_temp.sales_line(pg_temp.get('fees'), '10000', pg_temp.get('vat12'), pg_temp.get('wc010'))), true)).id);
select is(pg_temp.entry_of(pg_temp.get('b3')), '2000:-11200.00 6160:+10000.00 1310:+1200.00',
          'with EWT on payment the bill owes the full 11,200');
select is(((pg_temp.doc_row(pg_temp.get('b3'))).withholding_on_payment, (pg_temp.doc_row(pg_temp.get('b3'))).withholding_total)::text,
          '(t,1000.0000)', 'the expected EWT is kept on the bill');
select pg_temp.put('p3', (public.save_vendor_payment(pg_temp.get('a'), null,
  jsonb_build_object('contact_id', pg_temp.get('lex'), 'document_date', '2026-03-10', 'cash_account_id', pg_temp.get('bank'), 'amount', '10200'),
  jsonb_build_array(jsonb_build_object('target_document_id', pg_temp.get('b3'), 'amount', '11200', 'withholding_amount', '1000',
                                       'withholding_code_id', pg_temp.get('wc010'))))).id);
select is(pg_temp.entry_of(pg_temp.get('p3')), '2000:+11200.00 2230:-1000.00 1020:-10200.00',
          'payment: Dr AP 11,200 / Cr EWT Payable 1,000 / Cr Bank 10,200');
select is((pg_temp.doc_row(pg_temp.get('b3'))).status::text, 'paid', 'cash plus EWT settles the bill');
select is(pg_temp.issued_2307(pg_temp.get('a'), pg_temp.get('lex')), 'WC010 10000.00/1000.00, WC010 10000.00/1000.00',
          'both the bill''s and the payment''s EWT are on the vendor''s 2307');

-- ---------------------------------------------------------------- vendor refund, void
select pg_temp.put('vc2', (public.save_purchase_document(pg_temp.get('a'), null, 'vendor_credit',
  pg_temp.sales_header(pg_temp.get('lex'), '2026-03-05'),
  jsonb_build_array(pg_temp.sales_line(pg_temp.get('fees'), '500', pg_temp.get('vat12'))), true)).id);
select pg_temp.put('vrf', (public.refund_credit(pg_temp.get('vc2'),
  jsonb_build_object('document_date', '2026-03-06', 'cash_account_id', pg_temp.get('bank'), 'amount', '560'))).id);
select is(pg_temp.entry_of(pg_temp.get('vrf')), '2000:-560.00 1020:+560.00', 'vendor refund: Dr Bank / Cr AP');
select is(((pg_temp.doc_row(pg_temp.get('vrf'))).number, (pg_temp.doc_row(pg_temp.get('vc2'))).status)::text, '(VRF-00001,closed)',
          'the refund is numbered and the credit closed');

select lives_ok(format($q$ select public.void_document(%L) $q$, pg_temp.get('p1')), 'a payment can be voided');
select is(((pg_temp.doc_row(pg_temp.get('b1'))).status, (pg_temp.doc_row(pg_temp.get('b1'))).balance_due)::text, '(partially_paid,5000.0000)',
          'voiding the payment reopens what it paid');

-- ---------------------------------------------------------------- reports
select is(
  (select string_agg(number || ' ' || balance::numeric(19,2) || ' ' || bucket, ', ' order by number) from public.ap_aging(pg_temp.get('a'), '2026-03-31')),
  'BILL-00001 5000.00 31_60, BILL-00002 320.00 31_60', 'AP aging lists the open bills from the ledger'
);
select is((select sum(balance) from public.ap_aging(pg_temp.get('a'), '2026-03-31')), pg_temp.ap_balance(pg_temp.get('a')),
          'AP aging ties to the AP control account');
select is((select sum(credit - debit) from public.vendor_statement(pg_temp.get('a'), pg_temp.get('lex'), '2026-01-01', '2026-03-31')),
          5320.0000::numeric, 'the vendor statement ends at what is owed');

-- Issued certificate details can be filled in; nothing else
update public.withholding_certificates set status = 'issued', issued_date = '2026-04-10', certificate_no = '2307-Q1-LEX'
where contact_id = pg_temp.get('lex') and direction = 'issued';
select is((select status from public.withholding_certificates where contact_id = pg_temp.get('lex')), 'issued',
          'the 2307 is marked issued');
select pg_temp.logout();

select pg_temp.login(pg_temp.uid('admin_b'));
select is((select count(*)::int from public.ap_aging(pg_temp.get('a'), '2026-12-31')), 0, 'another organization sees none of org A''s payables');
select throws_ok(
  format($q$ select public.save_vendor_payment(%L, null, jsonb_build_object('contact_id', %L, 'document_date', '2026-03-10',
            'cash_account_id', %L, 'amount', '10'), '[]') $q$, pg_temp.get('a'), pg_temp.get('lex'), pg_temp.get('bank')),
  '42501', null, 'nor record payments for it'
);
select pg_temp.logout();

select * from finish();
rollback;
