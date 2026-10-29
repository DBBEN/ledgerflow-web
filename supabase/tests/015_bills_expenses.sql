-- Bills, expenses and purchase orders under a VAT-registered organization with withholding
-- (input VAT, non-VAT suppliers, EWT on the bill, 2307 issued) and a non-VAT organization
-- buying from a VAT supplier; edit, void and delete draft.
begin;
\ir _helpers.psql
select plan(29);

select pg_temp.setup_two_orgs();
select pg_temp.put('a', pg_temp.org('org-a'));
select pg_temp.put('b', pg_temp.org('org-b'));
update public.organization_settings set withholding_enabled = true where organization_id in (pg_temp.get('a'), pg_temp.get('b'));
select pg_temp.put('lex', pg_temp.vendor(pg_temp.get('a'), 'Lex Partners'));
select pg_temp.put('nena', pg_temp.vendor(pg_temp.get('a'), 'Aling Nena Store', 'non_vat'));
select pg_temp.put('casa', pg_temp.vendor(pg_temp.get('a'), 'Casa Realty'));
select pg_temp.put('fees', pg_temp.account_by_code(pg_temp.get('a'), '6160'));
select pg_temp.put('rent', pg_temp.account_by_code(pg_temp.get('a'), '6100'));
select pg_temp.put('supplies', pg_temp.account_by_code(pg_temp.get('a'), '6150'));
select pg_temp.put('vat12', pg_temp.tax_code(pg_temp.get('a'), 'VAT12'));
select pg_temp.put('wc010', pg_temp.tax_code(pg_temp.get('a'), 'WC010'));
select pg_temp.put('wc100', pg_temp.tax_code(pg_temp.get('a'), 'WC100'));
select pg_temp.put('bank', pg_temp.account(pg_temp.get('a'), 'default_bank'));

select pg_temp.login(pg_temp.uid('accountant_a'));

-- ---------------------------------------------------------------- bill with VAT and EWT on the bill
select pg_temp.put('b1', (public.save_purchase_document(pg_temp.get('a'), null, 'bill',
  pg_temp.sales_header(pg_temp.get('lex'), '2026-02-05', jsonb_build_object('reference', 'LEX-881')),
  jsonb_build_array(pg_temp.sales_line(pg_temp.get('fees'), '50000', pg_temp.get('vat12'), pg_temp.get('wc010'))), true)).id);
select is(pg_temp.entry_of(pg_temp.get('b1')), '2000:-51000.00 6160:+50000.00 1310:+6000.00 2230:-5000.00',
          'bill: Dr Professional Fees 50,000 / Dr Input VAT 6,000 / Cr AP 51,000 / Cr EWT Payable 5,000');
select is(((pg_temp.doc_row(pg_temp.get('b1'))).number, (pg_temp.doc_row(pg_temp.get('b1'))).status,
           (pg_temp.doc_row(pg_temp.get('b1'))).balance_due)::text, '(BILL-00001,open,51000.0000)',
          'the bill is numbered and owes the vendor the total less EWT');
select is(pg_temp.issued_2307(pg_temp.get('a'), pg_temp.get('lex')), 'WC010 50000.00/5000.00',
          'a 2307 to issue is recorded for the vendor, income payment net of VAT');
select is((select period_from || ' ' || status from public.withholding_certificates where contact_id = pg_temp.get('lex')),
          '2026-01-01 expected', 'for the calendar quarter of the bill');

-- Edit the posted bill: reversal + new entry, certificate follows
select public.save_purchase_document(pg_temp.get('a'), pg_temp.get('b1'), 'bill',
  pg_temp.sales_header(pg_temp.get('lex'), '2026-02-05'),
  jsonb_build_array(pg_temp.sales_line(pg_temp.get('fees'), '60000', pg_temp.get('vat12'), pg_temp.get('wc010'))), false);
select is(pg_temp.entry_of(pg_temp.get('b1')), '2000:-61200.00 6160:+60000.00 1310:+7200.00 2230:-6000.00',
          'editing a posted bill re-posts it');
select is((select count(*)::int from public.journal_entries where document_id = pg_temp.get('b1')), 3,
          'original, reversal and corrected entry');
select is(pg_temp.issued_2307(pg_temp.get('a'), pg_temp.get('lex')), 'WC010 60000.00/6000.00', 'the 2307 line is updated');

-- ---------------------------------------------------------------- non-VAT supplier
select pg_temp.put('b2', (public.save_purchase_document(pg_temp.get('a'), null, 'bill',
  pg_temp.sales_header(pg_temp.get('nena'), '2026-02-06'),
  jsonb_build_array(pg_temp.sales_line(pg_temp.get('supplies'), '5000', pg_temp.get('vat12'))), true)).id);
select is(pg_temp.entry_of(pg_temp.get('b2')), '2000:-5000.00 6150:+5000.00', 'no input VAT is claimed from a non-VAT supplier');
select is((select vat_treatment::text from public.document_lines where document_id = pg_temp.get('b2')), 'non_vat_supplier',
          'the line is tagged as a purchase from a non-VAT supplier');

select lives_ok(format($q$ select public.void_document(%L, 'duplicate') $q$, pg_temp.get('b2')), 'an unpaid bill can be voided');
select is(pg_temp.ap_balance(pg_temp.get('a')), 61200.0000::numeric, 'the voided bill no longer counts in AP');

-- ---------------------------------------------------------------- drafts, guards
select pg_temp.put('draft', (public.save_purchase_document(pg_temp.get('a'), null, 'bill',
  pg_temp.sales_header(pg_temp.get('lex'), '2026-02-07'),
  jsonb_build_array(pg_temp.sales_line(pg_temp.get('fees'), '100', pg_temp.get('vat12'))), false)).id);
select is(((pg_temp.doc_row(pg_temp.get('draft'))).status, (pg_temp.doc_row(pg_temp.get('draft'))).number)::text, '(draft,)',
          'drafts have no number');
select lives_ok(format($q$ select public.delete_draft_document(%L) $q$, pg_temp.get('draft')), 'a draft bill can be deleted');
select throws_ok(
  format($q$ select public.save_purchase_document(%L, null, 'bill', pg_temp.sales_header(%L, '2026-02-07'),
            jsonb_build_array(pg_temp.sales_line(%L, '100', %L)), true) $q$,
         pg_temp.get('a'), pg_temp.get('lex'), pg_temp.account_by_code(pg_temp.get('a'), '4000'), pg_temp.get('vat12')),
  'LF005', null, 'bill lines must use expense or asset accounts'
);
select throws_ok(
  format($q$ select public.save_purchase_document(%L, null, 'bill', pg_temp.sales_header(%L, '2026-02-07'),
            jsonb_build_array(pg_temp.sales_line(%L, '100', %L)), true) $q$,
         pg_temp.get('a'), pg_temp.customer(pg_temp.get('a'), 'Only A Customer'), pg_temp.get('fees'), pg_temp.get('vat12')),
  'LF005', null, 'bills need a vendor'
);

-- ---------------------------------------------------------------- expenses
select pg_temp.put('e1', (public.save_purchase_document(pg_temp.get('a'), null, 'expense',
  pg_temp.sales_header(pg_temp.get('casa'), '2026-02-10', jsonb_build_object('cash_account_id', pg_temp.get('bank'))),
  jsonb_build_array(pg_temp.sales_line(pg_temp.get('rent'), '20000', pg_temp.get('vat12'), pg_temp.get('wc100'))), true)).id);
select is(pg_temp.entry_of(pg_temp.get('e1')), '1020:-21400.00 6100:+20000.00 1310:+2400.00 2230:-1000.00',
          'expense: Dr Rent 20,000 / Dr Input VAT 2,400 / Cr Bank 21,400 / Cr EWT Payable 1,000');
select is(((pg_temp.doc_row(pg_temp.get('e1'))).number, (pg_temp.doc_row(pg_temp.get('e1'))).status)::text, '(EXP-00001,posted)',
          'expenses are posted and numbered');
select is(pg_temp.issued_2307(pg_temp.get('a'), pg_temp.get('casa')), 'WC100 20000.00/1000.00', 'EWT on an expense is on the 2307');

select lives_ok(
  format($q$ select public.save_purchase_document(%L, null, 'expense', jsonb_build_object('document_date', '2026-02-11', 'cash_account_id', %L),
            jsonb_build_array(pg_temp.sales_line(%L, '300', %L)), true) $q$,
         pg_temp.get('a'), pg_temp.account(pg_temp.get('a'), 'cash_on_hand'), pg_temp.get('supplies'), pg_temp.get('vat12')),
  'an expense without a vendor can be posted'
);
select throws_ok(
  format($q$ select public.save_purchase_document(%L, null, 'expense', jsonb_build_object('document_date', '2026-02-11', 'cash_account_id', %L),
            jsonb_build_array(pg_temp.sales_line(%L, '300', %L, %L)), true) $q$,
         pg_temp.get('a'), pg_temp.get('bank'), pg_temp.get('rent'), pg_temp.get('vat12'), pg_temp.get('wc100')),
  'LF005', null, 'withholding needs a vendor (the payee on the 2307)'
);
select throws_ok(
  format($q$ select public.save_purchase_document(%L, null, 'expense', jsonb_build_object('document_date', '2026-02-11', 'cash_account_id', %L),
            jsonb_build_array(pg_temp.sales_line(%L, '300', %L)), true) $q$,
         pg_temp.get('a'), pg_temp.account(pg_temp.get('a'), 'accounts_receivable'), pg_temp.get('supplies'), pg_temp.get('vat12')),
  'LF005', null, 'expenses are paid from a cash, bank, e-wallet or credit card account'
);

select lives_ok(format($q$ select public.void_document(%L) $q$, pg_temp.get('e1')), 'an expense can be voided');
select is(pg_temp.issued_2307(pg_temp.get('a'), pg_temp.get('casa')), null, 'voiding the expense drops its 2307 line');

-- ---------------------------------------------------------------- purchase orders
select pg_temp.put('po', (public.save_purchase_document(pg_temp.get('a'), null, 'purchase_order',
  pg_temp.sales_header(pg_temp.get('lex'), '2026-02-12'),
  jsonb_build_array(pg_temp.sales_line(pg_temp.get('fees'), '8000', pg_temp.get('vat12'))), true)).id);
select is(((pg_temp.doc_row(pg_temp.get('po'))).number, (pg_temp.doc_row(pg_temp.get('po'))).status,
           (pg_temp.doc_row(pg_temp.get('po'))).current_entry_id)::text, '(PO-00001,open,)',
          'issuing a purchase order numbers it with no ledger effect');
select pg_temp.put('po_bill', (public.convert_purchase_order_to_bill(pg_temp.get('po'))).id);
select is(((pg_temp.doc_row(pg_temp.get('po_bill'))).status, (pg_temp.doc_row(pg_temp.get('po_bill'))).total,
           (pg_temp.doc_row(pg_temp.get('po'))).status)::text, '(draft,8960.0000,closed)',
          'converting makes a draft bill with the same lines and closes the order');
select pg_temp.logout();

-- ---------------------------------------------------------------- permissions
select pg_temp.login(pg_temp.uid('reader_a'));
select throws_ok(
  format($q$ select public.save_purchase_document(%L, null, 'bill', pg_temp.sales_header(%L, '2026-02-07'),
            jsonb_build_array(pg_temp.sales_line(%L, '100', %L)), true) $q$,
         pg_temp.get('a'), pg_temp.get('lex'), pg_temp.get('fees'), pg_temp.get('vat12')),
  '42501', null, 'read-only members cannot create bills'
);
select pg_temp.logout();

-- ---------------------------------------------------------------- non-VAT organization, VAT supplier
select pg_temp.put('vat_supplier_b', pg_temp.vendor(pg_temp.get('b'), 'Print Hub Inc.'));
select pg_temp.login(pg_temp.uid('admin_b'));
select pg_temp.put('bb', (public.save_purchase_document(pg_temp.get('b'), null, 'bill',
  pg_temp.sales_header(pg_temp.get('vat_supplier_b'), '2026-03-01'),
  jsonb_build_array(pg_temp.sales_line(pg_temp.account_by_code(pg_temp.get('b'), '6160'), '11200', null,
                    pg_temp.tax_code(pg_temp.get('b'), 'WC010'))), true)).id);
select is(pg_temp.entry_of(pg_temp.get('bb')), '2000:-10200.00 6160:+11200.00 2230:-1000.00',
          'non-VAT buyer: the supplier''s VAT is cost; EWT is 10% of the amount net of VAT');
select is((pg_temp.doc_row(pg_temp.get('bb'))).percentage_tax_total, 0::numeric, 'no percentage tax on purchases');

select pg_temp.put('ob', (public.save_purchase_document(pg_temp.get('b'), null, 'bill',
  pg_temp.sales_header(pg_temp.get('vat_supplier_b'), '2025-12-15', jsonb_build_object('is_opening', true)),
  jsonb_build_array(pg_temp.sales_line(null, '3000')), true)).id);
select is(pg_temp.entry_of(pg_temp.get('ob')), '2000:-3000.00 3900:+3000.00', 'opening bill: Dr Opening Balance Equity / Cr AP');
select pg_temp.logout();

select * from finish();
rollback;
