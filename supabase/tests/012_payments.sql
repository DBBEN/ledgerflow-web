-- Customer payments: creditable withholding (2307), partial and over-payments, applying
-- unapplied credit, refunds, voids and edits; AR aging and statement from the ledger.
begin;
\ir _helpers.psql
select plan(27);

select pg_temp.setup_two_orgs();
select pg_temp.put('a', pg_temp.org('org-a'));
update public.organization_settings set withholding_enabled = true where organization_id = pg_temp.get('a');
select pg_temp.put('cust', pg_temp.customer(pg_temp.get('a'), 'Mega Corp', true));
select pg_temp.put('sales', pg_temp.account_by_code(pg_temp.get('a'), '4000'));
select pg_temp.put('vat12', pg_temp.tax_code(pg_temp.get('a'), 'VAT12'));
select pg_temp.put('wc160', pg_temp.tax_code(pg_temp.get('a'), 'WC160'));
select pg_temp.put('bank', pg_temp.account(pg_temp.get('a'), 'default_bank'));

select pg_temp.login(pg_temp.uid('accountant_a'));

-- 10,000 + 12% VAT, customer withholds 2% of 10,000
select pg_temp.put('i1', (public.save_sales_document(pg_temp.get('a'), null, 'invoice',
  pg_temp.sales_header(pg_temp.get('cust'), '2026-02-01'),
  jsonb_build_array(pg_temp.sales_line(pg_temp.get('sales'), '10000', pg_temp.get('vat12'), pg_temp.get('wc160'))), true)).id);
select is((pg_temp.doc_row(pg_temp.get('i1'))).withholding_total, 200.0000::numeric, 'the invoice shows the expected 2% withholding');
select is(pg_temp.entry_of(pg_temp.get('i1')), '1100:+11200.00 4000:-10000.00 2200:-1200.00',
          'expected withholding is not posted on the invoice');

select pg_temp.put('i2', (public.save_sales_document(pg_temp.get('a'), null, 'invoice',
  pg_temp.sales_header(pg_temp.get('cust'), '2026-02-02'),
  jsonb_build_array(pg_temp.sales_line(pg_temp.get('sales'), '500', pg_temp.get('vat12'))), true)).id);

-- Payment of I1 with CWT
select pg_temp.put('p1', (public.save_customer_payment(pg_temp.get('a'), null,
  jsonb_build_object('contact_id', pg_temp.get('cust'), 'document_date', '2026-02-10', 'cash_account_id', pg_temp.get('bank'), 'amount', '11000'),
  jsonb_build_array(jsonb_build_object('target_document_id', pg_temp.get('i1'), 'amount', '11200', 'withholding_amount', '200',
                                       'withholding_code_id', pg_temp.get('wc160'))))).id);
select is(pg_temp.entry_of(pg_temp.get('p1')), '1100:-11200.00 1320:+200.00 1020:+11000.00',
          'payment: Dr Bank 11,000 / Dr CWT receivable 200 / Cr AR 11,200');
select is(((pg_temp.doc_row(pg_temp.get('i1'))).status, (pg_temp.doc_row(pg_temp.get('i1'))).balance_due)::text, '(paid,0.0000)',
          'the invoice is fully settled by cash plus withholding');
select is((pg_temp.doc_row(pg_temp.get('p1'))).number, 'PR-00001', 'payments are numbered');
select is(
  (select c.status || ' ' || l.income_payment::numeric(19,2) || ' ' || l.tax_withheld::numeric(19,2) || ' ' || c.period_from || '..' || c.period_to
   from public.withholding_certificates c join public.withholding_certificate_lines l on l.certificate_id = c.id
   where c.contact_id = pg_temp.get('cust')),
  'expected 10000.00 200.00 2026-01-01..2026-03-31', 'an expected 2307 is recorded for the customer and quarter'
);

-- Partial payment
select pg_temp.put('p2', (public.save_customer_payment(pg_temp.get('a'), null,
  jsonb_build_object('contact_id', pg_temp.get('cust'), 'document_date', '2026-02-11', 'cash_account_id', pg_temp.get('bank'), 'amount', '300'),
  jsonb_build_array(jsonb_build_object('target_document_id', pg_temp.get('i2'), 'amount', '300')))).id);
select is(((pg_temp.doc_row(pg_temp.get('i2'))).status, (pg_temp.doc_row(pg_temp.get('i2'))).balance_due)::text, '(partially_paid,260.0000)',
          'a partial payment leaves a balance');

select throws_ok(
  format($q$ select public.save_customer_payment(%L, null,
            jsonb_build_object('contact_id', %L, 'document_date', '2026-02-12', 'cash_account_id', %L, 'amount', '500'),
            jsonb_build_array(jsonb_build_object('target_document_id', %L, 'amount', '261'))) $q$,
         pg_temp.get('a'), pg_temp.get('cust'), pg_temp.get('bank'), pg_temp.get('i2')),
  'LF005', null, 'a payment cannot apply more than the balance due'
);
select throws_ok(
  format($q$ select public.save_customer_payment(%L, null,
            jsonb_build_object('contact_id', %L, 'document_date', '2026-02-01', 'cash_account_id', %L, 'amount', '10'),
            jsonb_build_array(jsonb_build_object('target_document_id', %L, 'amount', '10'))) $q$,
         pg_temp.get('a'), pg_temp.get('cust'), pg_temp.get('bank'), pg_temp.get('i2')),
  'LF005', null, 'a payment cannot be dated before the invoice it pays'
);

-- Overpayment leaves an unapplied credit on the payment
select pg_temp.put('p3', (public.save_customer_payment(pg_temp.get('a'), null,
  jsonb_build_object('contact_id', pg_temp.get('cust'), 'document_date', '2026-02-15', 'cash_account_id', pg_temp.get('bank'), 'amount', '1000'),
  jsonb_build_array(jsonb_build_object('target_document_id', pg_temp.get('i2'), 'amount', '260')))).id);
select is(pg_temp.entry_of(pg_temp.get('p3')), '1100:-260.00 1020:+1000.00 1100:-740.00',
          'overpayment: the excess stays in AR as a credit on the payment');
select is((pg_temp.doc_row(pg_temp.get('p3'))).balance_due, 740.0000::numeric, 'the payment shows 740 unapplied');
select is((pg_temp.doc_row(pg_temp.get('i2'))).status, 'paid'::public.document_status, 'the second invoice is now paid');

-- Apply the credit to a new invoice, then remove it
select pg_temp.put('i3', (public.save_sales_document(pg_temp.get('a'), null, 'invoice',
  pg_temp.sales_header(pg_temp.get('cust'), '2026-02-20'),
  jsonb_build_array(pg_temp.sales_line(pg_temp.get('sales'), '500', pg_temp.get('vat12'))), true)).id);
select public.apply_credit(pg_temp.get('p3'), jsonb_build_array(jsonb_build_object('target_document_id', pg_temp.get('i3'), 'amount', '560')), '2026-02-21');
select is(((pg_temp.doc_row(pg_temp.get('i3'))).status, (pg_temp.doc_row(pg_temp.get('p3'))).balance_due)::text, '(paid,180.0000)',
          'applying the credit settles the invoice and reduces the credit');
select is(
  (select string_agg(a.code || ':' || (jl.debit - jl.credit)::numeric(19,2), ' ' order by jl.line_no)
   from public.journal_entries je join public.journal_lines jl on jl.journal_entry_id = je.id join public.accounts a on a.id = jl.account_id
   where je.document_id = pg_temp.get('p3') and je.entry_kind = 'application'),
  '1100:560.00 1100:-560.00', 'applying a credit is a zero-net AR entry that moves the open item'
);
select throws_ok(
  format($q$ select public.apply_credit(%L, jsonb_build_array(jsonb_build_object('target_document_id', %L, 'amount', '1')), '2026-02-21') $q$,
         pg_temp.get('p3'), pg_temp.get('i3')),
  'LF005', null, 'a settled invoice cannot take more credit'
);
select public.remove_allocation((select id from public.allocations where target_document_id = pg_temp.get('i3') and reversed_at is null));
select is(((pg_temp.doc_row(pg_temp.get('i3'))).status, (pg_temp.doc_row(pg_temp.get('p3'))).balance_due)::text, '(open,740.0000)',
          'removing the applied credit restores both balances');

-- Refund part of the credit
select pg_temp.put('r1', (public.refund_credit(pg_temp.get('p3'),
  jsonb_build_object('document_date', '2026-02-25', 'cash_account_id', pg_temp.get('bank'), 'amount', '100'))).id);
select is(pg_temp.entry_of(pg_temp.get('r1')), '1100:+100.00 1020:-100.00', 'refund: Dr AR (the credit) / Cr Bank');
select is((pg_temp.doc_row(pg_temp.get('p3'))).balance_due, 640.0000::numeric, 'the refund reduces the credit');
select throws_ok(format($q$ select public.void_document(%L) $q$, pg_temp.get('p3')), 'LF004', null,
                 'a payment whose credit was refunded cannot be voided');
select public.void_document(pg_temp.get('r1'));
select is((pg_temp.doc_row(pg_temp.get('p3'))).balance_due, 740.0000::numeric, 'voiding the refund restores the credit');

-- Void and edit payments
select throws_ok(format($q$ select public.void_document(%L) $q$, pg_temp.get('i1')), 'LF004', null,
                 'a paid invoice cannot be voided while the payment is applied');
select public.void_document(pg_temp.get('p1'));
select is(((pg_temp.doc_row(pg_temp.get('i1'))).status, (pg_temp.doc_row(pg_temp.get('i1'))).balance_due)::text, '(open,11200.0000)',
          'voiding the payment reopens the invoice');
select is((select count(*)::int from public.withholding_certificates where contact_id = pg_temp.get('cust')), 0,
          'the expected 2307 disappears with the only payment that withheld tax');

select public.save_customer_payment(pg_temp.get('a'), pg_temp.get('p2'),
  jsonb_build_object('contact_id', pg_temp.get('cust'), 'document_date', '2026-02-11', 'cash_account_id', pg_temp.get('bank'), 'amount', '200'),
  jsonb_build_array(jsonb_build_object('target_document_id', pg_temp.get('i2'), 'amount', '200')));
select is(((pg_temp.doc_row(pg_temp.get('i2'))).balance_due, (pg_temp.doc_row(pg_temp.get('p2'))).total)::text, '(100.0000,200.0000)',
          'editing a payment re-posts it and the invoice balance follows');

-- Reports reconcile to the AR control account
select is((select sum(balance) from public.ar_aging(pg_temp.get('a'), '2026-12-31')), pg_temp.ar_balance(pg_temp.get('a')),
          'AR aging open items add up to the AR control account');
select is(
  (select bucket || ' ' || balance::numeric(19,2) from public.ar_aging(pg_temp.get('a'), '2026-03-20') where document_id = pg_temp.get('i3')),
  '1_30 560.00', 'aging buckets by days past due'
);
select is(
  (select sum(debit - credit) from public.customer_statement(pg_temp.get('a'), pg_temp.get('cust'), '2026-02-12', '2026-12-31')),
  pg_temp.ar_balance(pg_temp.get('a')), 'the customer statement (brought forward + activity) ends at the AR balance'
);
select pg_temp.logout();

select * from finish();
rollback;
