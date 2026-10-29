-- Budgets: saving (replacing lines), validation, permissions, isolation; budget vs actual for
-- whole and partial months.
begin;
\ir _helpers.psql
select plan(11);

select pg_temp.setup_two_orgs();
select pg_temp.put('a', pg_temp.org('org-a'));
select pg_temp.put('cust', pg_temp.customer(pg_temp.get('a'), 'Acme Retail'));
select pg_temp.put('sales', pg_temp.account_by_code(pg_temp.get('a'), '4000'));
select pg_temp.put('rent', pg_temp.account_by_code(pg_temp.get('a'), '6100'));
select pg_temp.put('vat12', pg_temp.tax_code(pg_temp.get('a'), 'VAT12'));

create function pg_temp.lines(p_sales_jan text, p_sales_feb text, p_rent_jan text) returns jsonb language sql as $$
  select jsonb_build_array(
    jsonb_build_object('account_id', pg_temp.get('sales'), 'period_start', '2026-01-01', 'amount', p_sales_jan),
    jsonb_build_object('account_id', pg_temp.get('sales'), 'period_start', '2026-02-01', 'amount', p_sales_feb),
    jsonb_build_object('account_id', pg_temp.get('rent'), 'period_start', '2026-01-01', 'amount', p_rent_jan));
$$;

select pg_temp.login(pg_temp.uid('accountant_a'));
select pg_temp.put('b', (public.save_budget(pg_temp.get('a'), null,
  jsonb_build_object('name', 'FY2026 plan', 'fiscal_year_start', '2026-01-01'), pg_temp.lines('10000', '10000', '5000'))).id);
select is((select count(*)::int || ' ' || sum(amount)::numeric(19,2) from public.budget_lines where budget_id = pg_temp.get('b')),
          '3 25000.00', 'a budget keeps an amount per account and month');

select throws_ok(format($q$ select public.save_budget(%L, null, %L, %L) $q$, pg_temp.get('a'),
                        jsonb_build_object('name', 'Bad', 'fiscal_year_start', '2026-01-01'),
                        jsonb_build_array(jsonb_build_object('account_id', pg_temp.account(pg_temp.get('a'), 'default_bank'),
                                                             'period_start', '2026-01-01', 'amount', '1'))),
                 'LF005', null, 'only income and expense accounts');
select throws_ok(format($q$ select public.save_budget(%L, null, %L, %L) $q$, pg_temp.get('a'),
                        jsonb_build_object('name', 'Bad', 'fiscal_year_start', '2026-01-01'),
                        jsonb_build_array(jsonb_build_object('account_id', pg_temp.get('sales'), 'period_start', '2027-01-01', 'amount', '1'))),
                 'LF005', null, 'only months of its fiscal year');
select throws_ok(format($q$ select public.save_budget(%L, null, %L, '[]') $q$, pg_temp.get('a'),
                        jsonb_build_object('name', 'FY2026 plan', 'fiscal_year_start', '2026-01-01')),
                 '23505', null, 'names are unique in an organization');

-- Actuals: an invoice of 8,000 net in January
select public.save_sales_document(pg_temp.get('a'), null, 'invoice', pg_temp.sales_header(pg_temp.get('cust'), '2026-01-15'),
  jsonb_build_array(pg_temp.sales_line(pg_temp.get('sales'), '8000', pg_temp.get('vat12'))), true);
select is((select string_agg(code || ' ' || budget::numeric(19,2) || '/' || actual::numeric(19,2), ', ' order by code)
           from public.budget_vs_actual(pg_temp.get('a'), pg_temp.get('b'), '2026-01-01', '2026-01-31')),
          '4000 10000.00/8000.00, 6100 5000.00/0.00', 'January: sales under budget, rent not yet booked');
select is((select budget::numeric(19,2) from public.budget_vs_actual(pg_temp.get('a'), pg_temp.get('b'), '2026-01-20', '2026-02-10') where code = '4000'),
          20000.00, 'a period inside two months counts both months of budget');
select is((select amount::numeric(19,2) from public.account_monthly_actuals(pg_temp.get('a'), '2026-01-01', '2026-12-31')
           where account_id = pg_temp.get('sales') and period_start = '2026-01-01'),
          8000.00, 'monthly actuals (used to start a budget from last year) have the budget''s sign');

select public.save_budget(pg_temp.get('a'), pg_temp.get('b'), jsonb_build_object('name', 'FY2026 plan', 'fiscal_year_start', '2026-01-01'),
  pg_temp.lines('12000', '0', '5000'));
select is((select count(*)::int || ' ' || sum(amount)::numeric(19,2) from public.budget_lines where budget_id = pg_temp.get('b')),
          '2 17000.00', 'saving replaces every line; zero months are dropped');
select pg_temp.logout();

select pg_temp.login(pg_temp.uid('staff_a'));
select throws_ok(format($q$ select public.save_budget(%L, %L, %L, '[]') $q$, pg_temp.get('a'), pg_temp.get('b'),
                        jsonb_build_object('name', 'Mine', 'fiscal_year_start', '2026-01-01')),
                 '42501', null, 'staff cannot change budgets');
select pg_temp.logout();

select pg_temp.login(pg_temp.uid('admin_b'));
select is((select count(*)::int from public.budget_lines), 0, 'other organizations see none of them');
select pg_temp.logout();

select pg_temp.login(pg_temp.uid('accountant_a'));
select public.delete_budget(pg_temp.get('b'));
select is((select count(*)::int from public.budget_lines where budget_id = pg_temp.get('b')), 0, 'deleting a budget removes its lines');
select pg_temp.logout();

select * from finish();
rollback;
