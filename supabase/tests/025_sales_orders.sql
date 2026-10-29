-- Sales orders: draft, confirm (numbered, no ledger effect), edit, close and reopen, convert a
-- quote to a sales order and a sales order to an invoice, guards and permissions.
begin;
\ir _helpers.psql
select plan(13);

select pg_temp.setup_two_orgs();
select pg_temp.put('a', pg_temp.org('org-a'));
select pg_temp.put('cust', pg_temp.customer(pg_temp.get('a'), 'Acme Retail'));
select pg_temp.put('sales', pg_temp.account_by_code(pg_temp.get('a'), '4000'));
select pg_temp.put('vat12', pg_temp.tax_code(pg_temp.get('a'), 'VAT12'));

select pg_temp.login(pg_temp.uid('staff_a'));
select pg_temp.put('so', (public.save_sales_document(pg_temp.get('a'), null, 'sales_order',
  pg_temp.sales_header(pg_temp.get('cust'), '2026-04-01', jsonb_build_object('due_date', '2026-04-15', 'reference', 'PO-7781')),
  jsonb_build_array(pg_temp.sales_line(pg_temp.get('sales'), '2500', pg_temp.get('vat12'), null, '4')), false)).id);
select is(((pg_temp.doc_row(pg_temp.get('so'))).status, (pg_temp.doc_row(pg_temp.get('so'))).number,
           (pg_temp.doc_row(pg_temp.get('so'))).total, (pg_temp.doc_row(pg_temp.get('so'))).due_date)::text,
          '(draft,,11200.0000,2026-04-15)', 'a draft sales order has totals from the tax engine and an expected date');

select public.post_document(pg_temp.get('so'));
select is(((pg_temp.doc_row(pg_temp.get('so'))).status, (pg_temp.doc_row(pg_temp.get('so'))).number)::text, '(open,SO-00001)',
          'confirming numbers it');
select is((select count(*)::int from public.journal_entries where document_id = pg_temp.get('so')), 0, 'and posts nothing to the ledger');

select public.save_sales_document(pg_temp.get('a'), pg_temp.get('so'), 'sales_order',
  pg_temp.sales_header(pg_temp.get('cust'), '2026-04-01', jsonb_build_object('due_date', '2026-04-20')),
  jsonb_build_array(pg_temp.sales_line(pg_temp.get('sales'), '2500', pg_temp.get('vat12'), null, '5')), false);
select is(((pg_temp.doc_row(pg_temp.get('so'))).status, (pg_temp.doc_row(pg_temp.get('so'))).total)::text, '(open,14000.0000)',
          'a confirmed order can be changed and stays confirmed');

select pg_temp.logout();
select pg_temp.login(pg_temp.uid('accountant_a'));
select throws_ok(format($q$ select public.void_document(%L) $q$, pg_temp.get('so')), 'LF004', null, 'there is nothing to void');
select pg_temp.logout();

select pg_temp.login(pg_temp.uid('reader_a'));
select throws_ok(format($q$ select public.set_sales_order_status(%L, 'closed') $q$, pg_temp.get('so')), '42501', null,
                 'read-only members cannot close it');
select pg_temp.logout();

select pg_temp.login(pg_temp.uid('staff_a'));
select is((public.set_sales_order_status(pg_temp.get('so'), 'closed')).status::text || ' ' ||
          (public.set_sales_order_status(pg_temp.get('so'), 'open')).status::text, 'closed open', 'close by hand and reopen');

select pg_temp.put('inv', (public.convert_sales_order_to_invoice(pg_temp.get('so'))).id);
select is((select status::text || ' ' || total::numeric(19,2) || ' ' || reference || ' ' || (due_date is not null)
           from public.documents where id = pg_temp.get('inv')),
          'draft 14000.00 SO-00001 true', 'converting makes a draft invoice with its lines, referencing the order');
select is((select relation from public.document_relations where from_document_id = pg_temp.get('so') and to_document_id = pg_temp.get('inv')),
          'converted_to', 'linked to the order');
select is((pg_temp.doc_row(pg_temp.get('so'))).status::text, 'closed', 'the order is closed');
select throws_ok(format($q$ select public.convert_sales_order_to_invoice(%L) $q$, pg_temp.get('so')), 'LF004', null, 'and is converted once');
select throws_ok(format($q$ select public.save_sales_document(%L, %L, 'sales_order', %L, %L, false) $q$, pg_temp.get('a'), pg_temp.get('so'),
                        pg_temp.sales_header(pg_temp.get('cust'), '2026-04-01'),
                        jsonb_build_array(pg_temp.sales_line(pg_temp.get('sales'), '1', pg_temp.get('vat12')))),
                 'LF004', null, 'a closed order cannot be edited');

-- Quote → sales order
select pg_temp.put('q', (public.save_sales_document(pg_temp.get('a'), null, 'quote', pg_temp.sales_header(pg_temp.get('cust'), '2026-04-02'),
  jsonb_build_array(pg_temp.sales_line(pg_temp.get('sales'), '900', pg_temp.get('vat12'))), false)).id);
select pg_temp.put('so2', (public.convert_quote_to_sales_order(pg_temp.get('q'))).id);
select is((select d.document_type::text || ' ' || d.status || ' ' || d.total::numeric(19,2) || ' ' || q.status || ' ' || q.number
           from public.documents d, public.documents q where d.id = pg_temp.get('so2') and q.id = pg_temp.get('q')),
          'sales_order draft 1008.00 closed QT-00001', 'a quote becomes a draft sales order and closes');
select pg_temp.logout();

select * from finish();
rollback;
