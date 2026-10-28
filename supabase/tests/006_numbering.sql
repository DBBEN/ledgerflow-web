-- Document numbering (ADR-0007): per-org sequences, prefix changes, rollback returns the
-- number, numbers already taken are skipped, and only the right role can change sequences.
begin;
\ir _helpers.psql
select plan(7);

select pg_temp.setup_two_orgs();

create function pg_temp.next(p_org text) returns text language sql security definer as $$
  select private.next_document_number(pg_temp.org(p_org), 'journal');
$$;

select is(pg_temp.next('org-a'), 'JV-00001', 'the first journal number uses the default prefix');
select is(pg_temp.next('org-a'), 'JV-00002', 'numbers increase by one');
select is(pg_temp.next('org-b'), 'JV-00001', 'each organization has its own sequence');

-- A number taken inside a rolled-back subtransaction is given back.
select throws_ok(
  $q$ do $d$ begin perform pg_temp.next('org-a'); raise exception 'boom' using errcode = 'P0099'; end $d$ $q$,
  'P0099', null, 'a failing transaction after taking a number rolls back'
);
select is(pg_temp.next('org-a'), 'JV-00003', 'the rolled-back number is reused, so there is no gap');

-- Admin changes the prefix; a number that already exists is skipped.
select pg_temp.login(pg_temp.uid('admin_a'));
update public.document_sequences set prefix = 'GJ-', padding = 3, next_value = 7
where organization_id = pg_temp.org('org-a') and document_type = 'journal';
select pg_temp.logout();
insert into public.documents (organization_id, document_type, status, number, document_date, currency_code, posted_at)
values (pg_temp.org('org-a'), 'journal', 'posted', 'GJ-007', date '2026-03-01', 'PHP', now());
select is(pg_temp.next('org-a'), 'GJ-008', 'prefix and padding changes apply, and taken numbers are skipped');

-- Staff can't change numbering (update silently matches no rows under RLS).
select pg_temp.login(pg_temp.uid('staff_a'));
update public.document_sequences set next_value = 1 where organization_id = pg_temp.org('org-a');
select pg_temp.logout();
select is(
  (select next_value from public.document_sequences where organization_id = pg_temp.org('org-a') and document_type = 'journal'),
  9::bigint, 'Staff cannot change sequences'
);

select * from finish();
rollback;
