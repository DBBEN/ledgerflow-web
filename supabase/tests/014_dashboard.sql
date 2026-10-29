-- Dashboard figures come from the ledger: cash in/out per month (netted per document),
-- accrual income and expense, cash balance, top expenses, and tenant isolation.
begin;
\ir _helpers.psql
select plan(9);

select pg_temp.setup_two_orgs();
select pg_temp.put('a', pg_temp.org('org-a'));
select pg_temp.put('cust', pg_temp.customer(pg_temp.get('a'), 'Acme Retail'));
select pg_temp.put('bank', pg_temp.account(pg_temp.get('a'), 'default_bank'));

select pg_temp.login(pg_temp.uid('admin_a'));
-- Opening bank balance 50,000 (dated 2025-12-31)
select public.save_journal_document(pg_temp.get('a'), null, 'opening_balance', null, 'OB', null,
  jsonb_build_array(jsonb_build_object('account_id', pg_temp.get('bank'), 'debit', '50000', 'credit', '0')), true);
-- February: invoice 10,000 + VAT, paid in full; rent 8,000 paid
select pg_temp.put('inv', (public.save_sales_document(pg_temp.get('a'), null, 'invoice',
  pg_temp.sales_header(pg_temp.get('cust'), '2026-02-03'),
  jsonb_build_array(pg_temp.sales_line(pg_temp.account_by_code(pg_temp.get('a'), '4000'), '10000', pg_temp.tax_code(pg_temp.get('a'), 'VAT12'))), true)).id);
select public.save_customer_payment(pg_temp.get('a'), null,
  jsonb_build_object('contact_id', pg_temp.get('cust'), 'document_date', '2026-02-20', 'cash_account_id', pg_temp.get('bank'), 'amount', '11200'),
  jsonb_build_array(jsonb_build_object('target_document_id', pg_temp.get('inv'), 'amount', '11200')));
select public.save_journal_document(pg_temp.get('a'), null, 'journal', '2026-02-28', 'RENT', null,
  pg_temp.two_lines(pg_temp.account_by_code(pg_temp.get('a'), '6100'), pg_temp.get('bank'), '8000'), true);
-- March: utilities 1,500, plus a 3,000 supplies journal that is voided the same month
select public.save_journal_document(pg_temp.get('a'), null, 'journal', '2026-03-10', 'UTIL', null,
  pg_temp.two_lines(pg_temp.account_by_code(pg_temp.get('a'), '6110'), pg_temp.get('bank'), '1500'), true);
select pg_temp.put('supplies', (public.save_journal_document(pg_temp.get('a'), null, 'journal', '2026-03-12', 'SUP', null,
  pg_temp.two_lines(pg_temp.account_by_code(pg_temp.get('a'), '6150'), pg_temp.get('bank'), '3000'), true)).id);
select public.void_document(pg_temp.get('supplies'));

select is(
  (select string_agg(to_char(month, 'YYYY-MM') || ' in ' || cash_in::numeric(19,2) || ' out ' || cash_out::numeric(19,2), ' | ' order by month)
   from public.dashboard_monthly(pg_temp.get('a'), '2026-01-01', '2026-03-31')),
  '2026-01 in 0.00 out 0.00 | 2026-02 in 11200.00 out 8000.00 | 2026-03 in 0.00 out 1500.00',
  'cash in/out per month, empty months included, the voided journal nets to zero'
);
select is(
  (select cash_in::numeric(19,2) || ' / ' || opening_balances::numeric(19,2) from public.dashboard_monthly(pg_temp.get('a'), '2025-12-01', '2025-12-31')),
  '0.00 / 50000.00', 'opening balances are reported apart from money in'
);
select is(
  (select income::numeric(19,2) || ' / ' || expense::numeric(19,2) from public.dashboard_monthly(pg_temp.get('a'), '2026-02-01', '2026-02-28')),
  '10000.00 / 8000.00', 'income and expense are accrual, excluding VAT'
);
select is((select expense from public.dashboard_monthly(pg_temp.get('a'), '2026-03-01', '2026-03-31')), 1500.0000::numeric,
          'reversed expenses drop out');
select is((select balance from public.cash_balance(pg_temp.get('a'), '2025-12-31')), 50000.0000::numeric, 'cash balance includes opening balances');
select is((select balance from public.cash_balance(pg_temp.get('a'), '2026-03-31')), 51700.0000::numeric, 'cash balance after the activity (50,000 + 11,200 - 8,000 - 1,500)');
select is(
  (select string_agg(code || ' ' || amount::numeric(19,2), ', ' order by amount desc) from public.expenses_by_account(pg_temp.get('a'), '2026-01-01', '2026-03-31')),
  '6100 8000.00, 6110 1500.00', 'top expenses are ranked; the voided supplies expense is absent'
);
select pg_temp.logout();

select pg_temp.login(pg_temp.uid('admin_b'));
select is((select balance from public.cash_balance(pg_temp.get('a'), '2026-12-31')), 0::numeric, 'another organization sees no cash for org A');
select is((select count(*)::int from public.expenses_by_account(pg_temp.get('a'), '2026-01-01', '2026-12-31')), 0,
          'nor its expenses');
select pg_temp.logout();

select * from finish();
rollback;
