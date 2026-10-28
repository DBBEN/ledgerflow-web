-- Credit notes (VAT and non-VAT with percentage tax), applying and refunding them, and
-- quotes (no ledger effect; numbered when sent; converted to invoices).
begin;
\ir _helpers.psql
select plan(17);

select pg_temp.setup_two_orgs();
select pg_temp.put('a', pg_temp.org('org-a'));
select pg_temp.put('b', pg_temp.org('org-b'));
select pg_temp.put('cust_a', pg_temp.customer(pg_temp.get('a'), 'Acme Retail'));
select pg_temp.put('cust_b', pg_temp.customer(pg_temp.get('b'), 'Bistro Uno'));
select pg_temp.put('sales_a', pg_temp.account_by_code(pg_temp.get('a'), '4000'));
select pg_temp.put('returns_a', pg_temp.account_by_code(pg_temp.get('a'), '4100'));
select pg_temp.put('sales_b', pg_temp.account_by_code(pg_temp.get('b'), '4010'));
select pg_temp.put('returns_b', pg_temp.account_by_code(pg_temp.get('b'), '4100'));
select pg_temp.put('vat12', pg_temp.tax_code(pg_temp.get('a'), 'VAT12'));

-- ---------------------------------------------------------------- VAT credit note
select pg_temp.login(pg_temp.uid('accountant_a'));
select pg_temp.put('inv', (public.save_sales_document(pg_temp.get('a'), null, 'invoice',
  pg_temp.sales_header(pg_temp.get('cust_a'), '2026-03-01'),
  jsonb_build_array(pg_temp.sales_line(pg_temp.get('sales_a'), '1000', pg_temp.get('vat12'))), true)).id);

select pg_temp.put('cn', (public.save_sales_document(pg_temp.get('a'), null, 'credit_note',
  pg_temp.sales_header(pg_temp.get('cust_a'), '2026-03-05', jsonb_build_object('credit_for_invoice_id', pg_temp.get('inv'))),
  jsonb_build_array(pg_temp.sales_line(pg_temp.get('returns_a'), '500', pg_temp.get('vat12'))), true)).id);
select is(pg_temp.entry_of(pg_temp.get('cn')), '1100:-560.00 4100:+500.00 2200:+60.00',
          'VAT credit note: Dr Sales Returns 500 / Dr Output VAT 60 / Cr AR 560');
select is(((pg_temp.doc_row(pg_temp.get('cn'))).number, (pg_temp.doc_row(pg_temp.get('cn'))).status,
           (pg_temp.doc_row(pg_temp.get('cn'))).balance_due)::text, '(CN-00001,open,560.0000)', 'the credit note is open with 560 to use');
select is((select relation from public.document_relations where to_document_id = pg_temp.get('cn')), 'credit_for',
          'the credit note is linked to the invoice it corrects');

select public.apply_credit(pg_temp.get('cn'), jsonb_build_array(jsonb_build_object('target_document_id', pg_temp.get('inv'), 'amount', '560')), '2026-03-05');
select is(((pg_temp.doc_row(pg_temp.get('inv'))).status, (pg_temp.doc_row(pg_temp.get('inv'))).balance_due,
           (pg_temp.doc_row(pg_temp.get('cn'))).status)::text, '(partially_paid,560.0000,closed)',
          'applying the credit note halves the invoice and uses up the credit');

select throws_ok(
  format($q$ select public.save_sales_document(%L, %L, 'invoice', pg_temp.sales_header(%L, '2026-03-01'),
            jsonb_build_array(pg_temp.sales_line(%L, '400', %L)), false) $q$,
         pg_temp.get('a'), pg_temp.get('inv'), pg_temp.get('cust_a'), pg_temp.get('sales_a'), pg_temp.get('vat12')),
  'LF004', null, 'an invoice cannot be edited below what has already been credited'
);
select throws_ok(format($q$ select public.void_document(%L) $q$, pg_temp.get('cn')), 'LF004', null,
                 'an applied credit note cannot be voided');
select public.remove_allocation((select id from public.allocations where source_document_id = pg_temp.get('cn') and reversed_at is null));
select lives_ok(format($q$ select public.void_document(%L) $q$, pg_temp.get('cn')), 'after removing the application it can be voided');
select is((pg_temp.doc_row(pg_temp.get('inv'))).balance_due, 1120.0000::numeric, 'the invoice balance is restored');

-- Credit note refunded in cash
select pg_temp.put('cn2', (public.save_sales_document(pg_temp.get('a'), null, 'credit_note',
  pg_temp.sales_header(pg_temp.get('cust_a'), '2026-03-06'),
  jsonb_build_array(pg_temp.sales_line(pg_temp.get('returns_a'), '100', pg_temp.get('vat12'))), true)).id);
select public.refund_credit(pg_temp.get('cn2'),
  jsonb_build_object('document_date', '2026-03-07', 'cash_account_id', pg_temp.account(pg_temp.get('a'), 'cash_on_hand'), 'amount', '112'));
select is(((pg_temp.doc_row(pg_temp.get('cn2'))).status, (pg_temp.doc_row(pg_temp.get('cn2'))).balance_due)::text, '(closed,0.0000)',
          'a fully refunded credit note is closed');
select pg_temp.logout();

-- ---------------------------------------------------------------- non-VAT credit note reverses percentage tax
select pg_temp.login(pg_temp.uid('admin_b'));
select pg_temp.put('invb', (public.save_sales_document(pg_temp.get('b'), null, 'invoice',
  pg_temp.sales_header(pg_temp.get('cust_b'), '2026-03-01'),
  jsonb_build_array(pg_temp.sales_line(pg_temp.get('sales_b'), '1000')), true)).id);
select pg_temp.put('cnb', (public.save_sales_document(pg_temp.get('b'), null, 'credit_note',
  pg_temp.sales_header(pg_temp.get('cust_b'), '2026-03-02'),
  jsonb_build_array(pg_temp.sales_line(pg_temp.get('returns_b'), '1000')), true)).id);
select is(pg_temp.entry_of(pg_temp.get('cnb')), '1100:-1000.00 4100:+1000.00 6210:-30.00 2220:+30.00',
          'non-VAT credit note: reverses the sale and the accrued percentage tax');
select is(
  (select sum(jl.debit - jl.credit) from public.journal_lines jl join public.accounts ac on ac.id = jl.account_id
   where ac.organization_id = pg_temp.get('b') and ac.system_key = 'percentage_tax_payable'),
  0::numeric, 'percentage tax payable nets to zero after the full credit'
);
select pg_temp.logout();

-- ---------------------------------------------------------------- quotes
select pg_temp.login(pg_temp.uid('staff_a'));
select pg_temp.put('q', (public.save_sales_document(pg_temp.get('a'), null, 'quote',
  pg_temp.sales_header(pg_temp.get('cust_a'), '2026-03-10', '{"expiry_date": "2026-04-10"}'),
  jsonb_build_array(pg_temp.sales_line(pg_temp.get('sales_a'), '250', pg_temp.get('vat12'), null, '4')), true)).id);
select is(((pg_temp.doc_row(pg_temp.get('q'))).status, (pg_temp.doc_row(pg_temp.get('q'))).number, (pg_temp.doc_row(pg_temp.get('q'))).total)::text,
          '(draft,,1120.0000)', 'a saved quote stays a draft, unnumbered, with totals calculated');
select public.mark_document_sent(pg_temp.get('q'));
select is(((pg_temp.doc_row(pg_temp.get('q'))).status, (pg_temp.doc_row(pg_temp.get('q'))).number)::text, '(open,QT-00001)',
          'sending a quote numbers it and opens it');
select public.set_quote_status(pg_temp.get('q'), 'accepted');
select pg_temp.put('qi', (public.convert_quote_to_invoice(pg_temp.get('q'))).id);
select is(((pg_temp.doc_row(pg_temp.get('qi'))).document_type, (pg_temp.doc_row(pg_temp.get('qi'))).status,
           (pg_temp.doc_row(pg_temp.get('qi'))).total)::text, '(invoice,draft,1120.0000)',
          'converting creates a draft invoice with the same lines');
select is((pg_temp.doc_row(pg_temp.get('q'))).status, 'closed'::public.document_status, 'the converted quote is closed');
select is((select count(*)::int from public.journal_entries where document_id = pg_temp.get('q')), 0, 'quotes never touch the ledger');
select throws_ok(format($q$ select public.convert_quote_to_invoice(%L) $q$, pg_temp.get('q')), 'LF004', null,
                 'a quote can only be converted once');
select pg_temp.logout();

select * from finish();
rollback;
