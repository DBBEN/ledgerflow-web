-- Fleet: vehicles and machines, their fields, names and permissions.
begin;
\ir _helpers.psql
select plan(7);

select pg_temp.setup_two_orgs();
select pg_temp.put('a', pg_temp.org('org-a'));

select pg_temp.login(pg_temp.uid('accountant_a'));
select pg_temp.put('cnc', (select id from public.save_process(pg_temp.get('a'), null, '{"name": "CNC cutting", "rate": "300"}')));
select pg_temp.put('van', (select id from public.save_fleet_asset(pg_temp.get('a'), null, jsonb_build_object(
  'kind', 'vehicle', 'name', 'L300 van', 'plate_number', 'nbc 1234', 'driver_name', 'Jun', 'capacity', '1 ton',
  'hourly_rate', '99', 'process_id', pg_temp.get('cnc')))));
select is((select plate_number || ' ' || driver_name || ' ' || capacity || ' ' || coalesce(hourly_rate::text, 'none') from public.fleet_assets where id = pg_temp.get('van')),
          'NBC 1234 Jun 1 ton none', 'a vehicle keeps plate (upper case), driver and capacity, not machine fields');
select pg_temp.put('router', (select id from public.save_fleet_asset(pg_temp.get('a'), null, jsonb_build_object(
  'kind', 'machine', 'name', 'CNC router 1', 'process_id', pg_temp.get('cnc'), 'hourly_rate', '350', 'plate_number', 'X'))));
select is((select (process_id = pg_temp.get('cnc'))::text || ' ' || hourly_rate::text || ' ' || coalesce(plate_number, 'none') from public.fleet_assets where id = pg_temp.get('router')),
          'true 350.0000 none', 'a machine keeps its process and hourly rate');
select lives_ok(format($q$ select public.save_fleet_asset(%L, %L, '{"kind": "machine", "name": "CNC router 1", "status": "maintenance"}') $q$,
                       pg_temp.get('a'), pg_temp.get('router')), 'a machine goes into maintenance');
select is((select status::text from public.fleet_assets where id = pg_temp.get('router')), 'maintenance', 'its status changes');
select throws_ok(format($q$ select public.save_fleet_asset(%L, null, '{"kind": "vehicle", "name": "l300 VAN"}') $q$, pg_temp.get('a')),
                 'LF005', null, 'vehicle names are unique');
select throws_ok(format($q$ select public.save_fleet_asset(%L, %L, '{"kind": "machine", "name": "L300 van"}') $q$, pg_temp.get('a'), pg_temp.get('van')),
                 'LF005', null, 'a vehicle cannot become a machine');
select pg_temp.logout();

select pg_temp.login(pg_temp.uid('staff_a'));
select throws_ok(format($q$ select public.save_fleet_asset(%L, null, '{"kind": "vehicle", "name": "Bike"}') $q$, pg_temp.get('a')),
                 '42501', null, 'staff cannot manage the fleet');
select pg_temp.logout();

select * from finish();
rollback;
