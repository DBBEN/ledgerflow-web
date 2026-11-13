-- create_organization sets up everything atomically, and the tax profile decides which
-- accounts and tax codes exist (VAT vs non-VAT, percentage tax, withholding).
begin;
\ir _helpers.psql
select plan(20);

select pg_temp.setup_two_orgs();

-- VAT-registered org A
select is((select count(*)::int from public.roles where organization_id = pg_temp.org('org-a')), 5, 'five system roles are created (with Cashier)');
select is(
  (select count(*)::int from public.role_permissions rp join public.roles r on r.id = rp.role_id
   where r.organization_id = pg_temp.org('org-a') and r.system_key = 'admin'),
  (select count(*)::int from public.permissions),
  'Admin holds every permission'
);
select is(
  (select array_agg(rp.permission_key order by rp.permission_key) from public.role_permissions rp
   join public.roles r on r.id = rp.role_id where r.organization_id = pg_temp.org('org-a') and r.system_key = 'read_only'),
  array['reports.financial.view'],
  'Read-only can only view reports'
);
select is(
  (select r.system_key from public.organization_members m join public.roles r on r.id = m.role_id
   where m.organization_id = pg_temp.org('org-a') and m.user_id = pg_temp.uid('admin_a')),
  'admin', 'the creator is an Admin member'
);
select is(
  (select branch_code from public.branches where organization_id = pg_temp.org('org-a') and is_head_office),
  '000', 'a head office branch is created'
);
select is(
  (select effective_during::text || ' ' || vat_rate::text from public.tax_profiles where organization_id = pg_temp.org('org-a')),
  '[2026-01-01,) 0.120000', 'the VAT tax profile starts on the books start date with 12% VAT'
);
select ok(pg_temp.account(pg_temp.org('org-a'), 'output_vat') is not null
          and pg_temp.account(pg_temp.org('org-a'), 'input_vat') is not null,
          'VAT org gets Output VAT and Input VAT accounts');
select ok(pg_temp.account(pg_temp.org('org-a'), 'percentage_tax_payable') is null,
          'VAT org gets no percentage tax account');
select ok(pg_temp.account(pg_temp.org('org-a'), 'ewt_payable') is null,
          'withholding accounts are not created while withholding is off');
select is(
  (select sales_account_id from public.tax_codes where organization_id = pg_temp.org('org-a') and code = 'VAT12'),
  pg_temp.account(pg_temp.org('org-a'), 'output_vat'),
  'VAT12 posts sales VAT to Output VAT'
);
select is(
  (select default_bank from (select pg_temp.account(pg_temp.org('org-a'), 'default_bank') as default_bank) x) is not null,
  true, 'standard accounts are installed from the PH template'
);
select is((select last_organization_id from public.profiles where id = pg_temp.uid('admin_a')), pg_temp.org('org-a'),
          'the creator''s profile remembers the new org');

-- Non-VAT org B with percentage tax
select ok(pg_temp.account(pg_temp.org('org-b'), 'output_vat') is null
          and pg_temp.account(pg_temp.org('org-b'), 'input_vat') is null,
          'non-VAT org gets no VAT accounts');
select ok(pg_temp.account(pg_temp.org('org-b'), 'percentage_tax_payable') is not null
          and pg_temp.account(pg_temp.org('org-b'), 'percentage_tax_expense') is not null,
          'non-VAT org with percentage tax gets its payable and expense accounts');
select is(
  (select string_agg(code, ',' order by code) from public.tax_codes where organization_id = pg_temp.org('org-b')),
  'PT3', 'non-VAT org gets only the percentage tax code'
);
select is(
  (select vat_rate::text || '/' || percentage_tax_rate::text from public.tax_profiles where organization_id = pg_temp.org('org-b')),
  null, 'non-VAT profile has no VAT rate'
);

-- Turning withholding on later installs its accounts and codes.
select pg_temp.login(pg_temp.uid('admin_b'));
update public.organization_settings set withholding_enabled = true where organization_id = pg_temp.org('org-b');
select pg_temp.logout();
select ok(pg_temp.account(pg_temp.org('org-b'), 'ewt_payable') is not null
          and pg_temp.account(pg_temp.org('org-b'), 'cwt_receivable') is not null,
          'enabling withholding creates EWT payable and CWT receivable');
select ok(exists (select 1 from public.tax_codes where organization_id = pg_temp.org('org-b') and code = 'WC160'),
          'enabling withholding creates the withholding tax codes');

-- Failure cases
select pg_temp.login(pg_temp.uid('outsider'));
select throws_ok(
  $q$ select public.create_organization('Dup', 'org-a', date '2026-01-01', 'Dup Inc.', 'non_vat') $q$,
  '23505', null, 'slugs are unique'
);
select pg_temp.logout();
select throws_ok(
  $q$ select public.create_organization('Anon', 'anon-org', date '2026-01-01', 'Anon Inc.', 'non_vat') $q$,
  '42501', null, 'creating an organization requires a signed-in user'
);

select * from finish();
rollback;
