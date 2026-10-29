-- Sales receipts under a VAT-registered and a non-VAT (percentage tax) organization: post,
-- edit, void, delete draft, walk-in customer; their place in reports; sales and expenses by
-- item, transaction by transaction.
begin;
\ir _helpers.psql
select plan(18);

select pg_temp.setup_two_orgs();
select pg_temp.put('a', pg_temp.org('org-a'));
select pg_temp.put('b', pg_temp.org('org-b'));
select pg_temp.put('cust', pg_temp.customer(pg_temp.get('a'), 'Acme Retail'));
select pg_temp.put('bank', pg_temp.account(pg_temp.get('a'), 'default_bank'));
select pg_temp.put('cash', pg_temp.account(pg_temp.get('a'), 'cash_on_hand'));
select pg_temp.put('sales', pg_temp.account_by_code(pg_temp.get('a'), '4000'));
select pg_temp.put('vat12', pg_temp.tax_code(pg_temp.get('a'), 'VAT12'));

select pg_temp.login(pg_temp.uid('staff_a'));

-- ---------------------------------------------------------------- VAT organization
select pg_temp.put('sr', (public.save_sales_document(pg_temp.get('a'), null, 'sales_receipt',
  pg_temp.sales_header(null, '2026-03-02', jsonb_build_object('cash_account_id', pg_temp.get('cash'), 'payment_method', 'Cash')),
  jsonb_build_array(pg_temp.sales_line(pg_temp.get('sales'), '500', pg_temp.get('vat12'), null, '2')), true)).id);
select is(pg_temp.entry_of(pg_temp.get('sr')), '1000:+1120.00 4000:-1000.00 2200:-120.00',
          'sales receipt: Dr Cash on Hand / Cr Sales / Cr Output VAT, no receivable');
select is(((pg_temp.doc_row(pg_temp.get('sr'))).number, (pg_temp.doc_row(pg_temp.get('sr'))).status,
           (pg_temp.doc_row(pg_temp.get('sr'))).balance_due)::text, '(SR-00001,paid,0.0000)', 'numbered and paid, nothing due');
select is((pg_temp.doc_row(pg_temp.get('sr'))).contact_id, null::uuid, 'a walk-in sale needs no customer');
select is(pg_temp.ar_balance(pg_temp.get('a')), 0::numeric, 'AR is untouched');

select public.save_sales_document(pg_temp.get('a'), pg_temp.get('sr'), 'sales_receipt',
  pg_temp.sales_header(pg_temp.get('cust'), '2026-03-02', jsonb_build_object('cash_account_id', pg_temp.get('bank'))),
  jsonb_build_array(pg_temp.sales_line(pg_temp.get('sales'), '500', pg_temp.get('vat12'), null, '3')), false);
select is(pg_temp.entry_of(pg_temp.get('sr')) || ' / ' || (select count(*) from public.journal_entries where document_id = pg_temp.get('sr')),
          '1020:+1680.00 4000:-1500.00 2200:-180.00 / 3', 'editing re-posts it into the new account, for the customer');

select throws_ok(format($q$ select public.save_sales_document(%L, null, 'sales_receipt', %L, %L, true) $q$,
                        pg_temp.get('a'), pg_temp.sales_header(null, '2026-03-02'),
                        jsonb_build_array(pg_temp.sales_line(pg_temp.get('sales'), '100', pg_temp.get('vat12')))),
                 'LF005', null, 'the account the money went into is required');
select throws_ok(format($q$ select public.save_sales_document(%L, null, 'sales_receipt', %L, %L, true) $q$,
                        pg_temp.get('a'), pg_temp.sales_header(null, '2026-03-02', jsonb_build_object('cash_account_id', pg_temp.get('sales'))),
                        jsonb_build_array(pg_temp.sales_line(pg_temp.get('sales'), '100', pg_temp.get('vat12')))),
                 'LF005', null, 'and it must be a money account');

select pg_temp.put('draft', (public.save_sales_document(pg_temp.get('a'), null, 'sales_receipt',
  pg_temp.sales_header(null, '2026-03-03', jsonb_build_object('cash_account_id', pg_temp.get('cash'))),
  jsonb_build_array(pg_temp.sales_line(pg_temp.get('sales'), '100', pg_temp.get('vat12'))), false)).id);
select lives_ok(format($q$ select public.delete_draft_document(%L) $q$, pg_temp.get('draft')), 'a draft receipt can be deleted');
select pg_temp.logout();

-- Reports count it as a sale
select pg_temp.login(pg_temp.uid('accountant_a'));
select is((select label || ' ' || document_count || ' ' || amount::numeric(19,2)
           from public.sales_by(pg_temp.get('a'), '2026-03-01', '2026-03-31', 'customer')),
          'Acme Retail 1 1500.00', 'sales by customer counts the receipt');
select is((select base::numeric(19,2) || '/' || tax::numeric(19,2) from public.vat_summary(pg_temp.get('a'), '2026-03-01', '2026-03-31') where side = 'sales'),
          '1500.00/180.00', 'and so does the VAT summary');

-- An invoice in the same month, then the receipt is voided
select pg_temp.put('inv', (public.save_sales_document(pg_temp.get('a'), null, 'invoice', pg_temp.sales_header(pg_temp.get('cust'), '2026-03-10'),
  jsonb_build_array(jsonb_build_object('description', 'Consulting', 'quantity', '1', 'unit_price', '2000', 'discount_rate', '0',
    'account_id', pg_temp.get('sales'), 'tax_code_id', pg_temp.get('vat12'))), true)).id);
select is(
  (select string_agg(item_name || ' ' || number || ' ' || document_type || ' ' || status || ' ' || coalesce(contact_name, '-') || ' '
                     || quantity::numeric(19,0) || ' ' || amount::numeric(19,2) || '/' || total::numeric(19,2), ', ' order by item_name, number)
   from public.sales_lines_report(pg_temp.get('a'), '2026-03-01', '2026-03-31')),
  'Consulting INV-00001 invoice open Acme Retail 1 2000.00/2240.00, Service SR-00001 sales_receipt paid Acme Retail 3 1500.00/1680.00',
  'sales by item: one row per line with number, type, status, customer, quantity, amount and total');
select public.void_document(pg_temp.get('sr'));
select is((pg_temp.doc_row(pg_temp.get('sr'))).status::text || ' ' || pg_temp.balance(pg_temp.get('bank')), 'void 0.0000',
          'voiding reverses the deposit');
select is((select count(*)::int from public.sales_lines_report(pg_temp.get('a'), '2026-03-01', '2026-03-31')), 1,
          'void receipts leave the item report');

-- Expenses by item
select pg_temp.put('lex', pg_temp.vendor(pg_temp.get('a'), 'Lex Partners'));
select public.save_purchase_document(pg_temp.get('a'), null, 'bill', pg_temp.sales_header(pg_temp.get('lex'), '2026-03-12'),
  jsonb_build_array(jsonb_build_object('description', 'Legal retainer', 'quantity', '1', 'unit_price', '10000', 'discount_rate', '0',
    'account_id', pg_temp.account_by_code(pg_temp.get('a'), '6160'), 'tax_code_id', pg_temp.get('vat12'))), true);
select public.save_purchase_document(pg_temp.get('a'), null, 'vendor_credit', pg_temp.sales_header(pg_temp.get('lex'), '2026-03-20'),
  jsonb_build_array(jsonb_build_object('description', 'Legal retainer', 'quantity', '1', 'unit_price', '1000', 'discount_rate', '0',
    'account_id', pg_temp.account_by_code(pg_temp.get('a'), '6160'), 'tax_code_id', pg_temp.get('vat12'))), true);
select is(
  (select string_agg(item_name || ' ' || document_type || ' ' || status || ' ' || contact_name || ' ' || account_code || ' '
                     || amount::numeric(19,2) || '/' || total::numeric(19,2), ', ' order by document_date)
   from public.purchase_lines_report(pg_temp.get('a'), '2026-03-01', '2026-03-31')),
  'Legal retainer bill open Lex Partners 6160 10000.00/11200.00, Legal retainer vendor_credit open Lex Partners 6160 -1000.00/-1120.00',
  'expenses by item, the vendor credit negative');
select pg_temp.logout();

-- ---------------------------------------------------------------- non-VAT organization (3% percentage tax)
select pg_temp.put('bcust', pg_temp.customer(pg_temp.get('b'), 'Bea Cafe'));
select pg_temp.login(pg_temp.uid('admin_b'));
select pg_temp.put('bsr', (public.save_sales_document(pg_temp.get('b'), null, 'sales_receipt',
  pg_temp.sales_header(null, '2026-04-05', jsonb_build_object('cash_account_id', pg_temp.account(pg_temp.get('b'), 'default_bank'))),
  jsonb_build_array(pg_temp.sales_line(pg_temp.account_by_code(pg_temp.get('b'), '4000'), '2000')), true)).id);
select is(pg_temp.entry_of(pg_temp.get('bsr')), '1020:+2000.00 4000:-2000.00 6210:+60.00 2220:-60.00',
          'non-VAT receipt: no VAT, percentage tax accrued');
select is((select gross_sales::numeric(19,2) || ' / ' || receipts::numeric(19,2) || ' / ' || tax_on_receipts::numeric(19,2)
           from public.percentage_tax_summary(pg_temp.get('b'), '2026-04-01', '2026-04-30')),
          '2000.00 / 2000.00 / 60.00', 'percentage tax counts a receipt as both a sale and a collection');
select public.save_sales_document(pg_temp.get('b'), pg_temp.get('bsr'), 'sales_receipt',
  pg_temp.sales_header(pg_temp.get('bcust'), '2026-04-05', jsonb_build_object('cash_account_id', pg_temp.account(pg_temp.get('b'), 'default_bank'))),
  jsonb_build_array(pg_temp.sales_line(pg_temp.account_by_code(pg_temp.get('b'), '4000'), '2500')), false);
select is(pg_temp.entry_of(pg_temp.get('bsr')), '1020:+2500.00 4000:-2500.00 6210:+75.00 2220:-75.00', 'edit re-posts');
select lives_ok(format($q$ select public.void_document(%L) $q$, pg_temp.get('bsr')), 'and it can be voided');
select pg_temp.logout();

select * from finish();
rollback;
