-- Money accounts at setup: the main bank renamed, other accounts added with free codes,
-- duplicates refused, permissions.
begin;
\ir _helpers.psql
select plan(5);

select pg_temp.setup_two_orgs();
select pg_temp.put('a', pg_temp.org('org-a'));

select pg_temp.login(pg_temp.uid('admin_a'));
select public.setup_money_accounts(pg_temp.get('a'),
  jsonb_build_object('name', 'BPI Current Account', 'institution', 'BPI', 'account_number_last4', '4321'),
  jsonb_build_array(
    jsonb_build_object('kind', 'bank', 'name', 'BDO Savings', 'institution', 'BDO'),
    jsonb_build_object('kind', 'e_wallet', 'name', 'Maya', 'institution', 'Maya'),
    jsonb_build_object('kind', 'cash', 'name', 'Cash register'),
    jsonb_build_object('kind', 'credit_card', 'name', 'BPI Mastercard', 'institution', 'BPI')));
select is((select a.name || ' ' || b.institution || ' ' || b.account_number_last4 from public.accounts a join public.bank_accounts b on b.account_id = a.id
           where a.organization_id = pg_temp.get('a') and a.system_key = 'default_bank'),
          'BPI Current Account BPI 4321', 'the default bank becomes the main bank');
select is((select string_agg(code || ' ' || name || ' ' || account_subtype, ', ' order by code) from public.accounts
           where organization_id = pg_temp.get('a') and name in ('BDO Savings', 'Maya', 'Cash register', 'BPI Mastercard')),
          '1050 BDO Savings bank, 1060 Maya e_wallet, 1070 Cash register cash, 2050 BPI Mastercard credit_card',
          'the others are added with the next free codes');
select throws_ok(format($q$ select public.setup_money_accounts(%L, null, %L) $q$, pg_temp.get('a'),
                        jsonb_build_array(jsonb_build_object('kind', 'e_wallet', 'name', 'maya'))),
                 'LF005', null, 'a name already in the chart is refused (case ignored)');
select is((select count(*)::int from public.accounts where organization_id = pg_temp.get('a') and lower(name) = 'maya'), 1, 'and nothing is added');
select pg_temp.logout();

select pg_temp.login(pg_temp.uid('staff_a'));
select throws_ok(format($q$ select public.setup_money_accounts(%L, null, '[]') $q$, pg_temp.get('a')), '42501', null, 'staff cannot set up accounts');
select pg_temp.logout();

select * from finish();
rollback;
