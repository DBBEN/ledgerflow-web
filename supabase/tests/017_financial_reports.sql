-- Phase 4 reports from the ledger: P&L (accrual and cash basis), balance sheet / trial balance
-- with fiscal-year earnings, cash flow (indirect), sales and expenses, ledger detail, VAT,
-- withholding and percentage tax reports, the VAT threshold, global search, tenant isolation.
begin;
\ir _helpers.psql
select plan(30);

select pg_temp.setup_two_orgs();
select pg_temp.put('a', pg_temp.org('org-a'));
select pg_temp.put('b', pg_temp.org('org-b'));
update public.organization_settings set withholding_enabled = true where organization_id = pg_temp.get('a');
select pg_temp.put('cust', pg_temp.customer(pg_temp.get('a'), 'Acme Retail'));
select pg_temp.put('lex', pg_temp.vendor(pg_temp.get('a'), 'Lex Partners'));
select pg_temp.put('bank', pg_temp.account(pg_temp.get('a'), 'default_bank'));

select pg_temp.login(pg_temp.uid('accountant_a'));
-- Opening bank 100,000 (2025-12-31)
select public.save_journal_document(pg_temp.get('a'), null, 'opening_balance', null, 'OB', null,
  jsonb_build_array(jsonb_build_object('account_id', pg_temp.get('bank'), 'debit', '100000', 'credit', '0')), true);
-- Jan: invoice 10,000 + VAT 1,200; bill 20,000 + VAT 2,400 less EWT 2,000 (AP 20,400)
select pg_temp.put('inv', (public.save_sales_document(pg_temp.get('a'), null, 'invoice',
  pg_temp.sales_header(pg_temp.get('cust'), '2026-01-10'),
  jsonb_build_array(pg_temp.sales_line(pg_temp.account_by_code(pg_temp.get('a'), '4000'), '10000', pg_temp.tax_code(pg_temp.get('a'), 'VAT12'))), true)).id);
select pg_temp.put('bill', (public.save_purchase_document(pg_temp.get('a'), null, 'bill',
  pg_temp.sales_header(pg_temp.get('lex'), '2026-01-20'),
  jsonb_build_array(pg_temp.sales_line(pg_temp.account_by_code(pg_temp.get('a'), '6160'), '20000',
    pg_temp.tax_code(pg_temp.get('a'), 'VAT12'), pg_temp.tax_code(pg_temp.get('a'), 'WC010'))), true)).id);
-- Feb: customer pays half (5,600); the bill is paid (20,400); rent 3,000 by journal
select public.save_customer_payment(pg_temp.get('a'), null,
  jsonb_build_object('contact_id', pg_temp.get('cust'), 'document_date', '2026-02-05', 'cash_account_id', pg_temp.get('bank'), 'amount', '5600'),
  jsonb_build_array(jsonb_build_object('target_document_id', pg_temp.get('inv'), 'amount', '5600')));
select public.save_vendor_payment(pg_temp.get('a'), null,
  jsonb_build_object('contact_id', pg_temp.get('lex'), 'document_date', '2026-02-10', 'cash_account_id', pg_temp.get('bank'), 'amount', '20400'),
  jsonb_build_array(jsonb_build_object('target_document_id', pg_temp.get('bill'), 'amount', '20400')));
select public.save_journal_document(pg_temp.get('a'), null, 'journal', '2026-02-15', 'RENT', null,
  pg_temp.two_lines(pg_temp.account_by_code(pg_temp.get('a'), '6100'), pg_temp.get('bank'), '3000'), true);
-- Mar: equipment 15,000; a 1,000 supplies journal voided the same month
select public.save_journal_document(pg_temp.get('a'), null, 'journal', '2026-03-01', 'EQUIP', null,
  pg_temp.two_lines(pg_temp.account_by_code(pg_temp.get('a'), '1500'), pg_temp.get('bank'), '15000'), true);
select pg_temp.put('sup', (public.save_journal_document(pg_temp.get('a'), null, 'journal', '2026-03-05', 'SUP', null,
  pg_temp.two_lines(pg_temp.account_by_code(pg_temp.get('a'), '6150'), pg_temp.get('bank'), '1000'), true)).id);
select public.void_document(pg_temp.get('sup'));

-- ---------------------------------------------------------------- profit and loss
select is(
  (select string_agg(code || ' ' || amount::numeric(19,2), ', ' order by code)
   from public.profit_and_loss(pg_temp.get('a'), '2026-01-01', '2026-03-31')),
  '4000 10000.00, 6100 3000.00, 6160 20000.00', 'accrual P&L: income and expenses net of VAT; the voided journal is absent');
select is(
  (select string_agg(to_char(month, 'MM') || ' ' || code || ' ' || amount::numeric(19,2), ', ' order by month, code)
   from public.profit_and_loss(pg_temp.get('a'), '2026-01-01', '2026-03-31')),
  '01 4000 10000.00, 01 6160 20000.00, 02 6100 3000.00', 'by month');
select is(
  (select string_agg(code || ' ' || amount::numeric(19,2), ', ' order by code)
   from public.profit_and_loss(pg_temp.get('a'), '2026-01-01', '2026-03-31', 'cash')),
  '4000 5000.00, 6100 3000.00, 6160 20000.00', 'cash basis: half the invoice collected, the bill paid in full (EWT included)');
select is(
  (select count(*)::int from public.profit_and_loss(pg_temp.get('a'), '2026-01-01', '2026-01-31', 'cash')), 0,
  'cash basis: nothing in January, when nothing was paid');
select is(
  (select string_agg(to_char(month, 'MM') || ' ' || code, ', ' order by code)
   from public.profit_and_loss(pg_temp.get('a'), '2026-01-01', '2026-03-31', 'cash')),
  '02 4000, 02 6100, 02 6160', 'cash basis dates income and expense by the payment');

-- ---------------------------------------------------------------- balance sheet / trial balance
select is(
  (select string_agg(coalesce(code, line_kind) || ' ' || balance::numeric(19,2), ', ' order by code)
   from public.account_balances_at(pg_temp.get('a'), '2026-03-31') where account_type in ('asset', 'liability', 'equity')),
  '1020 67200.00, 1100 5600.00, 1310 2400.00, 1500 15000.00, 2200 -1200.00, 2230 -2000.00, 3900 -100000.00',
  'balance sheet accounts: bank, AR, input VAT, equipment, output VAT, EWT payable, opening equity');
select is((select sum(balance) from public.account_balances_at(pg_temp.get('a'), '2026-03-31')), 0::numeric,
          'the trial balance balances');
select is(
  (select -sum(balance) from public.account_balances_at(pg_temp.get('a'), '2026-03-31') where account_type in ('income', 'expense')),
  -13000.0000::numeric, 'current-year earnings: a 13,000 loss');

-- ---------------------------------------------------------------- account summary and ledger lines
select is(
  (select opening_balance::numeric(19,2) || ' +' || debit::numeric(19,2) || ' -' || credit::numeric(19,2) || ' = ' || closing_balance::numeric(19,2)
   from public.account_summary(pg_temp.get('a'), '2026-01-01', '2026-03-31') where account_id = pg_temp.get('bank')),
  '100000.00 +6600.00 -39400.00 = 67200.00', 'bank: opening, period debits and credits (the void included both ways), closing');
select is(
  (select count(*)::int from public.ledger_lines(pg_temp.get('a'), '2026-01-01', '2026-03-31', pg_temp.get('bank'))), 6,
  'account transactions: six bank lines (payments, rent, equipment, the supplies journal and its reversal)');
select is(
  (select string_agg(entry_kind::text, ',' order by n)
   from public.ledger_lines(pg_temp.get('a'), '2026-03-05', '2026-03-05', pg_temp.get('bank')) with ordinality as l (a, b, entry_kind, c, d, e, f, g, h, i, j, k, m, o, p, q, n)),
  'original,reversal', 'the reversal is dated like the entry it reverses');

-- ---------------------------------------------------------------- cash flow
select is(
  (select string_agg(section || ':' || coalesce(code, line_kind) || ' ' || amount::numeric(19,2), ', '
                     order by case section when 'operating' then 1 when 'investing' then 2 when 'financing' then 3 else 4 end, line_kind desc, code)
   from public.cash_flow(pg_temp.get('a'), '2026-01-01', '2026-03-31')),
  'operating:net_income -13000.00, operating:1100 -5600.00, operating:1310 -2400.00, operating:2200 1200.00, operating:2230 2000.00, '
  || 'investing:1500 -15000.00, cash:cash_end 67200.00, cash:cash_begin 100000.00',
  'indirect method: net income, working capital, equipment; cash from 100,000 to 67,200');
select is(
  (select sum(amount) filter (where section <> 'cash') + sum(amount) filter (where line_kind = 'cash_begin')
          - sum(amount) filter (where line_kind = 'cash_end')
   from public.cash_flow(pg_temp.get('a'), '2026-01-01', '2026-03-31')),
  0::numeric, 'beginning cash plus the sections equals ending cash');
select is(
  (select amount from public.cash_flow(pg_temp.get('a'), '2025-12-01', '2026-01-31') where line_kind = 'cash_begin'),
  100000.0000::numeric, 'the opening balance is beginning cash, not a financing inflow');

-- ---------------------------------------------------------------- sales and expenses
select is(
  (select label || ' ' || document_count || ' ' || amount::numeric(19,2) from public.sales_by(pg_temp.get('a'), '2026-01-01', '2026-03-31', 'customer')),
  'Acme Retail 1 10000.00', 'sales by customer, net of VAT');
select is(
  (select label || ' ' || amount::numeric(19,2) from public.sales_by(pg_temp.get('a'), '2026-01-01', '2026-03-31', 'customer', 'cash')),
  'Acme Retail 5000.00', 'sales by customer on the cash basis');
select is(
  (select coalesce(label, 'none') || ' ' || quantity::numeric(19,2) || ' ' || amount::numeric(19,2)
   from public.sales_by(pg_temp.get('a'), '2026-01-01', '2026-03-31', 'item')),
  'none 1.00 10000.00', 'sales by item agrees with the ledger');
select is(
  (select string_agg(label || ' ' || amount::numeric(19,2), ', ' order by group_key) from public.sales_by(pg_temp.get('a'), '2026-01-01', '2026-03-31', 'month')),
  '2026-01-01 10000.00', 'sales by month');
select is(
  (select string_agg(coalesce(label, 'none') || ' ' || amount::numeric(19,2), ', ' order by amount desc)
   from public.expenses_by(pg_temp.get('a'), '2026-01-01', '2026-03-31', 'vendor')),
  'Lex Partners 20000.00, none 3000.00', 'expenses by vendor; journals have none');
select is(
  (select string_agg(label || ' ' || amount::numeric(19,2), ', ' order by amount desc)
   from public.expenses_by(pg_temp.get('a'), '2026-01-01', '2026-03-31', 'account')),
  '6160 Professional Fees 20000.00, 6100 Rent Expense 3000.00', 'expenses by account');
select throws_ok(format($q$ select * from public.expenses_by(%L, '2026-01-01', '2026-03-31', 'colour') $q$, pg_temp.get('a')),
                 'LF005', null, 'an unknown grouping is refused');

-- ---------------------------------------------------------------- tax reports
select is(
  (select string_agg(side || ' ' || code || ' ' || base::numeric(19,2) || '/' || tax::numeric(19,2), ', ' order by side desc)
   from public.vat_summary(pg_temp.get('a'), '2026-01-01', '2026-03-31')),
  'sales VAT12 10000.00/1200.00, purchase VAT12 20000.00/2400.00', 'VAT summary: output and input VAT with their bases');
select is(
  (select contact_name || ' ' || taxable::numeric(19,2) || ' ' || tax::numeric(19,2) || ' ' || gross::numeric(19,2)
   from public.vat_by_contact(pg_temp.get('a'), '2026-01-01', '2026-03-31', 'purchase')),
  'Lex Partners 20000.00 2400.00 22400.00', 'summary list of purchases per vendor');
select is(
  (select contact_name || ' ' || atc || ' ' || income_payment::numeric(19,2) || '/' || tax_withheld::numeric(19,2)
   from public.withholding_summary(pg_temp.get('a'), '2026-01-01', '2026-03-31', 'issued')),
  'Lex Partners WC010 20000.00/2000.00', 'EWT issued per payee and ATC, from the 2307 lines');

-- ---------------------------------------------------------------- global search
select is(
  (select string_agg(kind, ',' order by kind) from public.global_search(pg_temp.get('a'), 'acme')),
  'customer,document,document', 'search finds the customer and the documents under its name');
select is((select count(*)::int from public.global_search(pg_temp.get('a'), 'a')), 0, 'one character searches nothing');
select pg_temp.logout();

-- ---------------------------------------------------------------- fiscal year not starting in January
update public.organizations set fiscal_year_start_month = 2 where id = pg_temp.get('a');
select pg_temp.login(pg_temp.uid('accountant_a'));
select is(
  (select balance from public.account_balances_at(pg_temp.get('a'), '2026-03-31') where line_kind = 'prior_years_earnings'),
  10000.0000::numeric, 'January is a prior fiscal year when the year starts in February: a 10,000 loss in retained earnings');
select pg_temp.logout();

-- ---------------------------------------------------------------- non-VAT organization with percentage tax
select pg_temp.put('bcust', pg_temp.customer(pg_temp.get('b'), 'Bea Cafe'));
select pg_temp.login(pg_temp.uid('admin_b'));
select pg_temp.put('binv', (public.save_sales_document(pg_temp.get('b'), null, 'invoice',
  pg_temp.sales_header(pg_temp.get('bcust'), '2026-01-15'),
  jsonb_build_array(pg_temp.sales_line(pg_temp.account_by_code(pg_temp.get('b'), '4000'), '10000')), true)).id);
select public.save_customer_payment(pg_temp.get('b'), null,
  jsonb_build_object('contact_id', pg_temp.get('bcust'), 'document_date', '2026-02-10', 'cash_account_id', pg_temp.account(pg_temp.get('b'), 'default_bank'), 'amount', '4000'),
  jsonb_build_array(jsonb_build_object('target_document_id', pg_temp.get('binv'), 'amount', '4000')));
select is(
  (select string_agg(to_char(month, 'MM') || ' ' || gross_sales::numeric(19,2) || '/' || receipts::numeric(19,2) || ' '
                     || tax_on_sales::numeric(19,2) || '/' || tax_on_receipts::numeric(19,2) || ' accrued ' || tax_accrued::numeric(19,2), ', ' order by month)
   from public.percentage_tax_summary(pg_temp.get('b'), '2026-01-01', '2026-02-28')),
  '01 10000.00/0.00 300.00/0.00 accrued 300.00, 02 0.00/4000.00 0.00/120.00 accrued 0.00',
  'percentage tax on sales and on receipts at 3%, beside what the books accrued');
select is(
  (select registration_type || ' ' || threshold::numeric(19,0) || ' ' || warning_ratio || ' ' || sales_12m::numeric(19,2)
   from public.vat_threshold_status(pg_temp.get('b'), '2026-03-31')),
  'non_vat 3000000 0.8 10000.00', 'VAT threshold check for a non-VAT organization');
select is(
  (select count(*)::int from public.profit_and_loss(pg_temp.get('a'), '2026-01-01', '2026-12-31')), 0,
  'another organization sees nothing of org A');
select pg_temp.logout();

select * from finish();
rollback;
