-- Banking: money accounts, transfers (post, edit, void), statement import with dedupe and
-- rules, matching, categorizing (expense, journal), exclude and undo, reconciliation (auto-tick,
-- difference, complete, the reconciled-reversal guard, undo), permissions and isolation.
begin;
\ir _helpers.psql
select plan(37);

select pg_temp.setup_two_orgs();
select pg_temp.put('a', pg_temp.org('org-a'));
select pg_temp.put('cust', pg_temp.customer(pg_temp.get('a'), 'Acme Retail'));
select pg_temp.put('bank', pg_temp.account(pg_temp.get('a'), 'default_bank'));

create function pg_temp.statement() returns jsonb language sql as $$
  select jsonb_build_array(
    jsonb_build_object('txn_date', '2026-01-05', 'description', 'TRANSFER TO GCASH', 'reference', 'T-1', 'amount', '-6000'),
    jsonb_build_object('txn_date', '2026-01-10', 'description', 'DEPOSIT  ACME RETAIL', 'amount', '11200'),
    jsonb_build_object('txn_date', '2026-01-12', 'description', 'MERALCO BILLS PAYMENT', 'amount', '-3360'),
    jsonb_build_object('txn_date', '2026-01-15', 'description', 'SERVICE CHARGE', 'amount', '-50'),
    jsonb_build_object('txn_date', '2026-01-15', 'description', 'SERVICE CHARGE', 'amount', '-50'));
$$;
create function pg_temp.txn(p_description text, p_nth int default 1) returns uuid language sql security definer as $$
  select id from public.bank_transactions where description = p_description order by created_at, dedupe_hash offset p_nth - 1 limit 1;
$$;
create function pg_temp.txn_status(p_id uuid) returns text language sql security definer as $$
  select status from public.bank_transactions where id = p_id;
$$;

select pg_temp.login(pg_temp.uid('accountant_a'));

-- ---------------------------------------------------------------- money accounts
select pg_temp.put('gcash', (public.save_bank_account(pg_temp.get('a'), null,
  jsonb_build_object('code', '1040', 'name', 'GCash', 'kind', 'e_wallet', 'institution', 'GCash', 'account_number_last4', '4321'))).id);
select is((select account_type || '/' || account_subtype from public.accounts where id = pg_temp.get('gcash')), 'asset/e_wallet',
          'an e-wallet account is created in the chart of accounts');
select is((select institution || ' ' || account_number_last4 from public.bank_accounts where account_id = pg_temp.get('gcash')), 'GCash 4321',
          'with its bank details');
select throws_ok(format($q$ select public.save_bank_account(%L, null, '{"code":"1040","name":"Maya","kind":"e_wallet"}') $q$, pg_temp.get('a')),
                 'LF005', null, 'account codes stay unique');
select is((select account_type::text from public.save_bank_account(pg_temp.get('a'), null,
          '{"code":"2150","name":"BPI Visa","kind":"credit_card"}')), 'liability', 'a credit card is a liability');

select public.save_journal_document(pg_temp.get('a'), null, 'opening_balance', null, 'OB', null,
  jsonb_build_array(jsonb_build_object('account_id', pg_temp.get('bank'), 'debit', '100000', 'credit', '0')), true);

-- ---------------------------------------------------------------- transfers
select pg_temp.put('trf', (public.save_transfer(pg_temp.get('a'), null, jsonb_build_object(
  'document_date', '2026-01-05', 'from_account_id', pg_temp.get('bank'), 'to_account_id', pg_temp.get('gcash'), 'amount', '5000'))).id);
select is(pg_temp.entry_of(pg_temp.get('trf')), '1040:+5000.00 1020:-5000.00', 'transfer: Dr destination / Cr source');
select is(((pg_temp.doc_row(pg_temp.get('trf'))).number, (pg_temp.doc_row(pg_temp.get('trf'))).status)::text, '(TRF-00001,posted)',
          'numbered and posted when saved');
select public.save_transfer(pg_temp.get('a'), pg_temp.get('trf'), jsonb_build_object(
  'document_date', '2026-01-05', 'from_account_id', pg_temp.get('bank'), 'to_account_id', pg_temp.get('gcash'), 'amount', '6000'));
select is(pg_temp.entry_of(pg_temp.get('trf')) || ' / ' || (select count(*) from public.journal_entries where document_id = pg_temp.get('trf')),
          '1040:+6000.00 1020:-6000.00 / 3', 'editing re-posts it (original, reversal, new)');
select throws_ok(format($q$ select public.save_transfer(%L, null, jsonb_build_object('document_date', '2026-01-05',
                   'from_account_id', %L, 'to_account_id', %L, 'amount', '10')) $q$, pg_temp.get('a'), pg_temp.get('bank'), pg_temp.get('bank')),
                 'LF005', null, 'a transfer needs two different accounts');
select throws_ok(format($q$ select public.save_transfer(%L, null, jsonb_build_object('document_date', '2026-01-05',
                   'from_account_id', %L, 'to_account_id', %L, 'amount', '10')) $q$,
                   pg_temp.get('a'), pg_temp.get('bank'), pg_temp.account_by_code(pg_temp.get('a'), '6110')),
                 'LF005', null, 'only between money accounts');

-- Invoice paid into the bank
select pg_temp.put('inv', (public.save_sales_document(pg_temp.get('a'), null, 'invoice', pg_temp.sales_header(pg_temp.get('cust'), '2026-01-08'),
  jsonb_build_array(pg_temp.sales_line(pg_temp.account_by_code(pg_temp.get('a'), '4000'), '10000', pg_temp.tax_code(pg_temp.get('a'), 'VAT12'))), true)).id);
select pg_temp.put('pay', (public.save_customer_payment(pg_temp.get('a'), null,
  jsonb_build_object('contact_id', pg_temp.get('cust'), 'document_date', '2026-01-10', 'cash_account_id', pg_temp.get('bank'), 'amount', '11200'),
  jsonb_build_array(jsonb_build_object('target_document_id', pg_temp.get('inv'), 'amount', '11200')))).id);

-- ---------------------------------------------------------------- rules and import
select pg_temp.put('rule', (public.save_bank_rule(pg_temp.get('a'), null, jsonb_build_object(
  'name', 'Electricity', 'match_text', 'meralco', 'direction', 'out',
  'category_account_id', pg_temp.account_by_code(pg_temp.get('a'), '6110'), 'tax_code_id', pg_temp.tax_code(pg_temp.get('a'), 'VAT12')))).id);
select is((select rows_imported || '/' || rows_skipped_duplicate
           from public.import_bank_transactions(pg_temp.get('a'), pg_temp.get('bank'), 'jan.csv', 'csv', pg_temp.statement())),
          '5/0', 'five statement lines imported, the two identical service charges both kept');
select is((select rows_imported || '/' || rows_skipped_duplicate
           from public.import_bank_transactions(pg_temp.get('a'), pg_temp.get('bank'), 'jan-again.csv', 'csv', pg_temp.statement())),
          '0/5', 'importing the same statement again adds nothing');
select is((select rule_id from public.bank_transactions where id = pg_temp.txn('MERALCO BILLS PAYMENT')), pg_temp.get('rule'),
          'the rule suggests a category for the Meralco line');
select is((select count(*)::int from public.bank_transactions where rule_id is not null), 1, 'and only for it');
select throws_ok(format($q$ select public.import_bank_transactions(%L, %L, 'x.csv', 'csv', '[{"txn_date":"2026-01-01","description":"X","amount":"0"}]') $q$,
                        pg_temp.get('a'), pg_temp.get('bank')),
                 'LF005', null, 'zero amounts are refused');

-- ---------------------------------------------------------------- matching
select is((select number || ' ' || exact from public.bank_match_candidates(pg_temp.txn('DEPOSIT ACME RETAIL')) order by exact desc limit 1),
          'PR-00001 true', 'the customer payment is the exact match for the deposit');
select throws_ok(format($q$ select public.match_bank_transaction(%L, array[(select journal_line_id from public.bank_match_candidates(%L) where number = 'PR-00001')]) $q$,
                        pg_temp.txn('MERALCO BILLS PAYMENT'), pg_temp.txn('DEPOSIT ACME RETAIL')),
                 'LF005', null, 'a line of another amount does not match');
select public.match_bank_transaction(pg_temp.txn('DEPOSIT ACME RETAIL'),
  array(select journal_line_id from public.bank_match_candidates(pg_temp.txn('DEPOSIT ACME RETAIL')) where exact));
select is(pg_temp.txn_status(pg_temp.txn('DEPOSIT ACME RETAIL')), 'matched', 'deposit matched to the payment');
select public.match_bank_transaction(pg_temp.txn('TRANSFER TO GCASH'),
  array(select journal_line_id from public.bank_match_candidates(pg_temp.txn('TRANSFER TO GCASH')) where exact));
select is(pg_temp.txn_status(pg_temp.txn('TRANSFER TO GCASH')), 'matched', 'the transfer line matches the edited transfer');

-- ---------------------------------------------------------------- categorizing
select pg_temp.put('mer', pg_temp.txn('MERALCO BILLS PAYMENT'));
select public.categorize_bank_transaction(pg_temp.get('mer'), 'expense', jsonb_build_object(
  'account_id', pg_temp.account_by_code(pg_temp.get('a'), '6110'), 'tax_code_id', pg_temp.tax_code(pg_temp.get('a'), 'VAT12')));
select pg_temp.put('mer_doc', (select document_id from public.bank_transactions where id = pg_temp.get('mer')));
select is(pg_temp.entry_of(pg_temp.get('mer_doc')), '1020:-3360.00 6110:+3000.00 1310:+360.00',
          'categorized as an expense: the bank amount includes VAT');
select is(pg_temp.txn_status(pg_temp.get('mer')), 'categorized', 'the line is categorized');
select throws_ok(format($q$ select public.categorize_bank_transaction(%L, 'expense', jsonb_build_object('account_id', %L)) $q$,
                        pg_temp.txn('DEPOSIT ACME RETAIL'), pg_temp.account_by_code(pg_temp.get('a'), '6110')),
                 'LF004', null, 'a matched line cannot be categorized again');
select public.categorize_bank_transaction(pg_temp.txn('SERVICE CHARGE', 1), 'journal',
  jsonb_build_object('account_id', pg_temp.account_by_code(pg_temp.get('a'), '6220')));
select is(pg_temp.entry_of((select document_id from public.bank_transactions where id = pg_temp.txn('SERVICE CHARGE', 1))),
          '1020:-50.00 6220:+50.00', 'categorized as a journal to bank charges');
select public.exclude_bank_transaction(pg_temp.txn('SERVICE CHARGE', 2));
select is(pg_temp.txn_status(pg_temp.txn('SERVICE CHARGE', 2)), 'excluded', 'the duplicate charge is excluded');

select public.undo_bank_transaction(pg_temp.get('mer'));
select is((pg_temp.doc_row(pg_temp.get('mer_doc'))).status::text || ' ' || pg_temp.txn_status(pg_temp.get('mer')), 'void unreviewed',
          'undoing a categorization voids its expense and puts the line back for review');
select is((select count(*)::int from public.bank_accounts_overview(pg_temp.get('a')) where account_id = pg_temp.get('bank') and to_review = 1), 1,
          'the overview counts one line to review');

-- ---------------------------------------------------------------- reconciliation
-- Book lines to 31 Jan: OB 100,000; transfer −6,000 (plus the reversed −5,000 pair); payment
-- +11,200; charge −50; the voided Meralco pair. Statement: 105,150.
select pg_temp.put('rec', (public.start_reconciliation(pg_temp.get('a'), pg_temp.get('bank'), '2026-01-31', 105150)).id);
select is((select count(*)::int from public.reconciliation_lines(pg_temp.get('rec')) where cleared), 3,
          'lines matched to the statement start ticked (payment, transfer, charge)');
select throws_ok(format($q$ select public.complete_reconciliation(%L) $q$, pg_temp.get('rec')), 'LF005', null,
                 'a difference (the opening balance is not ticked) blocks completing');
select public.set_reconciliation_lines(pg_temp.get('rec'),
  array(select journal_line_id from public.reconciliation_lines(pg_temp.get('rec')) where document_type = 'opening_balance'), true);
select is((select status || ' ' || cleared_balance::numeric(19,2) from public.complete_reconciliation(pg_temp.get('rec'))),
          'completed 105150.00', 'with the opening balance ticked the statement reconciles');
select throws_ok(format($q$ select public.void_document(%L) $q$, pg_temp.get('pay')), 'LF004', null,
                 'a reconciled payment cannot be voided');
select throws_ok(format($q$ select public.start_reconciliation(%L, %L, '2026-01-20', 0) $q$, pg_temp.get('a'), pg_temp.get('bank')),
                 'LF005', null, 'the next statement must end after the last one');
select is((select opening_balance::numeric(19,2)::text from public.start_reconciliation(pg_temp.get('a'), pg_temp.get('bank'), '2026-02-28', 105150)),
          '105150.00', 'the next reconciliation opens at the last ending balance');
select throws_ok(format($q$ select public.undo_reconciliation(%L) $q$, pg_temp.get('rec')), 'LF004', null,
                 'the earlier one cannot be undone while a later one exists');
select public.undo_reconciliation((select id from public.bank_reconciliations where status = 'in_progress'));
select is((select status from public.undo_reconciliation(pg_temp.get('rec'))), 'undone', 'undone, latest first');
select lives_ok(format($q$ select public.void_document(%L) $q$, pg_temp.get('pay')), 'after undoing, the payment can be voided');
select is(pg_temp.txn_status(pg_temp.txn('DEPOSIT ACME RETAIL')), 'unreviewed', 'and its deposit line goes back to review');
select pg_temp.logout();

-- ---------------------------------------------------------------- permissions and isolation
select pg_temp.login(pg_temp.uid('staff_a'));
select throws_ok(format($q$ select public.import_bank_transactions(%L, %L, 'x.csv', 'csv', pg_temp.statement()) $q$, pg_temp.get('a'), pg_temp.get('bank')),
                 '42501', null, 'staff cannot import statements');
select pg_temp.logout();
select pg_temp.login(pg_temp.uid('admin_b'));
select is((select count(*)::int from public.bank_transactions), 0, 'another organization sees no statement lines of org A');
select pg_temp.logout();

select * from finish();
rollback;
