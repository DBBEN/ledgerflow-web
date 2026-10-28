-- Tax registration history (ADR-0004): non-overlapping ranges, profile-by-date lookup,
-- VAT setup on registration change, lock date and permission rules.
begin;
\ir _helpers.psql
select plan(10);

select pg_temp.setup_two_orgs();
select pg_temp.add_member(pg_temp.org('org-b'), pg_temp.uid('staff_a'), 'staff');

-- Org B (non-VAT) becomes VAT-registered from 1 July 2026.
select pg_temp.login(pg_temp.uid('admin_b'));
select public.change_tax_registration(pg_temp.org('org-b'), date '2026-07-01', 'vat_registered');

select is(
  (select string_agg(registration_type::text || ' ' || effective_during::text, ' | ' order by lower(effective_during))
   from public.tax_profiles where organization_id = pg_temp.org('org-b')),
  'non_vat [2026-01-01,2026-07-01) | vat_registered [2026-07-01,)',
  'the old period is closed the day before the new one starts'
);
select is((public.tax_profile_on(pg_temp.org('org-b'), date '2026-06-30')).registration_type, 'non_vat'::public.registration_type,
          'a June document uses the non-VAT profile');
select is((public.tax_profile_on(pg_temp.org('org-b'), date '2026-07-01')).registration_type, 'vat_registered'::public.registration_type,
          'a July document uses the VAT profile');
select is((public.tax_profile_on(pg_temp.org('org-b'), date '2026-07-01')).tin, '123-456-789',
          'identity details carry over to the new period');
select is((public.tax_profile_on(pg_temp.org('org-b'), date '2026-07-01')).percentage_tax_enabled, false,
          'percentage tax is off once VAT-registered');
select ok(pg_temp.account(pg_temp.org('org-b'), 'output_vat') is not null
          and exists (select 1 from public.tax_codes where organization_id = pg_temp.org('org-b') and code = 'VAT12'),
          'becoming VAT-registered installs the VAT accounts and codes');

select throws_ok(
  format($q$ select public.change_tax_registration(%L, date '2026-03-01', 'non_vat') $q$, pg_temp.org('org-b')),
  'LF005', null, 'a new period must start after the current one'
);

select public.set_lock_date(pg_temp.org('org-b'), date '2026-09-30');
select throws_ok(
  format($q$ select public.change_tax_registration(%L, date '2026-09-30', 'non_vat') $q$, pg_temp.org('org-b')),
  'LF001', null, 'a new period cannot start on or before the lock date'
);
select pg_temp.logout();

-- Overlapping ranges are impossible even for the table owner.
select throws_ok(
  format($q$ insert into public.tax_profiles (organization_id, effective_during, country_code, registered_name, registration_type)
            values (%L, daterange('2026-05-01', '2026-08-01'), 'PH', 'Overlap', 'non_vat') $q$, pg_temp.org('org-b')),
  '23P01', null, 'the exclusion constraint rejects overlapping periods'
);

select pg_temp.login(pg_temp.uid('staff_a'));
select throws_ok(
  format($q$ select public.change_tax_registration(%L, date '2026-12-01', 'non_vat') $q$, pg_temp.org('org-b')),
  '42501', null, 'Staff cannot change the tax registration'
);
select pg_temp.logout();

select * from finish();
rollback;
