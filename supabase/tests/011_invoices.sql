-- Invoices under each tax profile: VAT (vatable / exempt), non-VAT with percentage tax,
-- opening invoices. Post, edit (reversal + repost), void, delete draft, permissions, lock date.
begin;
\ir _helpers.psql
select plan(23);

select pg_temp.setup_two_orgs();
select pg_temp.put('a', pg_temp.org('org-a'));
select pg_temp.put('b', pg_temp.org('org-b'));
select pg_temp.put('cust_a', pg_temp.customer(pg_temp.get('a'), 'Acme Retail'));
select pg_temp.put('cust_b', pg_temp.customer(pg_temp.get('b'), 'Bistro Uno'));
select pg_temp.put('sales_a', pg_temp.account_by_code(pg_temp.get('a'), '4000'));
select pg_temp.put('sales_b', pg_temp.account_by_code(pg_temp.get('b'), '4010'));
select pg_temp.put('vat12', pg_temp.tax_code(pg_temp.get('a'), 'VAT12'));
select pg_temp.put('vatex', pg_temp.tax_code(pg_temp.get('a'), 'VATEX'));

-- ---------------------------------------------------------------- VAT org
select pg_temp.login(pg_temp.uid('accountant_a'));

select pg_temp.put('inv1', (public.save_sales_document(
  pg_temp.get('a'), null, 'invoice', pg_temp.sales_header(pg_temp.get('cust_a'), '2026-02-01'),
  jsonb_build_array(pg_temp.sales_line(pg_temp.get('sales_a'), '100', pg_temp.get('vat12'))), false)).id);

select is((pg_temp.doc_row(pg_temp.get('inv1'))).status, 'draft'::public.document_status, 'saving without posting creates a draft');
select is((pg_temp.doc_row(pg_temp.get('inv1'))).total, 112.0000::numeric, 'the draft is calculated: 100 + 12% VAT');
select is(pg_temp.entry_of(pg_temp.get('inv1')), null, 'a draft posts nothing');

select public.post_document(pg_temp.get('inv1'));
select is((pg_temp.doc_row(pg_temp.get('inv1'))).number, 'INV-00001', 'posting assigns the invoice number');
select is(pg_temp.entry_of(pg_temp.get('inv1')), '1100:+112.00 4000:-100.00 2200:-12.00',
          'VAT invoice: Dr AR 112 / Cr Sales 100 / Cr Output VAT 12');
select is((pg_temp.doc_row(pg_temp.get('inv1'))).balance_due, 112.0000::numeric, 'balance due comes from the ledger');
select is((pg_temp.doc_row(pg_temp.get('inv1'))).contact_snapshot ->> 'display_name', 'Acme Retail', 'the customer is snapshotted on posting');

-- Edit the posted invoice: reversal + new entry
select public.save_sales_document(
  pg_temp.get('a'), pg_temp.get('inv1'), 'invoice', pg_temp.sales_header(pg_temp.get('cust_a'), '2026-02-01'),
  jsonb_build_array(pg_temp.sales_line(pg_temp.get('sales_a'), '200', pg_temp.get('vat12'))), false);
select is(pg_temp.entry_of(pg_temp.get('inv1')), '1100:+224.00 4000:-200.00 2200:-24.00', 'editing re-posts with the new amounts');
select is(pg_temp.ar_balance(pg_temp.get('a')), 224.0000::numeric, 'the old entry is reversed, so AR holds only the new total');
select is((select count(*)::int from public.journal_entries where document_id = pg_temp.get('inv1')), 3,
          'original, reversal and new entry are all kept');
select is((pg_temp.doc_row(pg_temp.get('inv1'))).balance_due, 224.0000::numeric,
          'the reversal also clears the old open item, so the balance due is the new total');

-- Vatable and exempt lines on one invoice
select pg_temp.put('inv2', (public.save_sales_document(
  pg_temp.get('a'), null, 'invoice', pg_temp.sales_header(pg_temp.get('cust_a'), '2026-02-02'),
  jsonb_build_array(pg_temp.sales_line(pg_temp.get('sales_a'), '1000', pg_temp.get('vat12')),
                    pg_temp.sales_line(pg_temp.get('sales_a'), '200', pg_temp.get('vatex'))), true)).id);
select is(pg_temp.entry_of(pg_temp.get('inv2')), '1100:+1320.00 4000:-1000.00 4000:-200.00 2200:-120.00',
          'vatable and exempt sales post separately (tagged by tax code); VAT only on the vatable part');
select is(((pg_temp.doc_row(pg_temp.get('inv2'))).vatable_amount, (pg_temp.doc_row(pg_temp.get('inv2'))).vat_exempt_amount)::text,
          '(1000.0000,200.0000)', 'the VAT breakdown is stored on the invoice');

select throws_ok(
  format($q$ select public.save_sales_document(%L, null, 'invoice', pg_temp.sales_header(%L, '2026-02-03'),
            jsonb_build_array(pg_temp.sales_line(%L, '50')), true) $q$, pg_temp.get('a'), pg_temp.get('cust_a'), pg_temp.get('sales_a')),
  'LF005', null, 'a VAT-registered seller must choose a VAT treatment per line'
);

-- Void and delete
select public.void_document(pg_temp.get('inv1'), 'Wrong customer');
select is(((pg_temp.doc_row(pg_temp.get('inv1'))).status, pg_temp.ar_balance(pg_temp.get('a')))::text, '(void,1320.0000)',
          'voiding reverses the invoice; only the other invoice remains in AR');

select pg_temp.put('draft', (public.save_sales_document(
  pg_temp.get('a'), null, 'invoice', pg_temp.sales_header(pg_temp.get('cust_a'), '2026-02-05'),
  jsonb_build_array(pg_temp.sales_line(pg_temp.get('sales_a'), '10', pg_temp.get('vat12'))), false)).id);
select lives_ok(format($q$ select public.delete_draft_document(%L) $q$, pg_temp.get('draft')), 'draft invoices can be deleted');
select throws_ok(format($q$ select public.delete_draft_document(%L) $q$, pg_temp.get('inv2')), 'LF004', null,
                 'posted invoices cannot be deleted');

-- Opening invoice: before the books start, no tax, offset to Opening Balance Equity
select pg_temp.put('open1', (public.save_sales_document(
  pg_temp.get('a'), null, 'invoice', pg_temp.sales_header(pg_temp.get('cust_a'), '2025-12-15', '{"is_opening": true}'),
  jsonb_build_array(pg_temp.sales_line(null, '5000', pg_temp.get('vat12'))), true)).id);
select is(pg_temp.entry_of(pg_temp.get('open1')), '1100:+5000.00 3900:-5000.00', 'opening invoice: Dr AR / Cr Opening Balance Equity, no VAT');
select pg_temp.logout();

-- Permissions
select pg_temp.login(pg_temp.uid('reader_a'));
select throws_ok(
  format($q$ select public.save_sales_document(%L, null, 'invoice', pg_temp.sales_header(%L, '2026-02-03'),
            jsonb_build_array(pg_temp.sales_line(%L, '50', %L)), false) $q$,
         pg_temp.get('a'), pg_temp.get('cust_a'), pg_temp.get('sales_a'), pg_temp.get('vat12')),
  '42501', null, 'Read-only users cannot create invoices'
);
select pg_temp.logout();

-- Lock date
select pg_temp.login(pg_temp.uid('admin_a'));
select public.set_lock_date(pg_temp.get('a'), '2026-02-28');
select throws_ok(
  format($q$ select public.void_document(%L) $q$, pg_temp.get('inv2')),
  'LF001', null, 'invoices in a locked period cannot be voided'
);
select pg_temp.logout();

-- ---------------------------------------------------------------- non-VAT org with percentage tax
select pg_temp.login(pg_temp.uid('admin_b'));
select pg_temp.put('invb', (public.save_sales_document(
  pg_temp.get('b'), null, 'invoice', pg_temp.sales_header(pg_temp.get('cust_b'), '2026-03-01'),
  jsonb_build_array(pg_temp.sales_line(pg_temp.get('sales_b'), '1500'), pg_temp.sales_line(pg_temp.get('sales_b'), '2500.50')), true)).id);
select is(pg_temp.entry_of(pg_temp.get('invb')),
          '1100:+4000.50 4010:-4000.50 6210:+120.02 2220:-120.02',
          'non-VAT invoice: no VAT; 3% percentage tax accrued as expense and payable, not billed');
select is(((pg_temp.doc_row(pg_temp.get('invb'))).tax_total, (pg_temp.doc_row(pg_temp.get('invb'))).total)::text,
          '(0.0000,4000.5000)', 'the customer is billed the plain amount');
select pg_temp.logout();

select ok(
  (select bool_and(d = c) from (
     select sum(debit) d, sum(credit) c from public.journal_lines group by journal_entry_id) x),
  'every entry posted in this test is balanced'
);

select * from finish();
rollback;
