-- Audit log: written by triggers with the acting user, readable per permission, never
-- writable by clients.
begin;
\ir _helpers.psql
select plan(7);

select pg_temp.setup_two_orgs();

select pg_temp.login(pg_temp.uid('accountant_a'));
select public.save_journal_document(
  pg_temp.org('org-a'), null, 'journal', date '2026-02-01', 'AUD', null,
  pg_temp.two_lines(pg_temp.account(pg_temp.org('org-a'), 'cash_on_hand'),
                    pg_temp.account(pg_temp.org('org-a'), 'owners_capital'), '10.00'),
  true
);
update public.accounts set name = 'Cash Drawer' where id = pg_temp.account(pg_temp.org('org-a'), 'cash_on_hand');
select pg_temp.logout();

select is(
  (select actor_id from public.audit_log where table_name = 'documents' and action = 'insert'
   and organization_id = pg_temp.org('org-a') order by id limit 1),
  pg_temp.uid('accountant_a'), 'document inserts are logged with the acting user'
);
select is(
  (select changed_columns from public.audit_log where table_name = 'accounts' and action = 'update'
   and record_id = pg_temp.account(pg_temp.org('org-a'), 'cash_on_hand')),
  array['name'], 'updates record which columns changed (ignoring updated_at/updated_by)'
);
select is(
  (select old_data ->> 'name' || ' -> ' || (new_data ->> 'name') from public.audit_log where table_name = 'accounts'
   and action = 'update' and record_id = pg_temp.account(pg_temp.org('org-a'), 'cash_on_hand')),
  'Cash on Hand -> Cash Drawer', 'before and after images are stored'
);

select pg_temp.login(pg_temp.uid('staff_a'));
select ok(
  (select count(*) from public.audit_log where table_name = 'documents') > 0
  and (select count(*) from public.audit_log where table_name = 'accounts') = 0,
  'Staff sees document history but not the rest of the audit log'
);
select throws_ok(
  $q$ insert into public.audit_log (table_name, action) values ('x', 'insert') $q$,
  '42501', null, 'clients cannot write to the audit log'
);
select pg_temp.logout();

select pg_temp.login(pg_temp.uid('admin_a'));
select ok((select count(*) from public.audit_log where table_name = 'accounts') > 0, 'Admin sees the full audit log');
select throws_ok($q$ delete from public.audit_log $q$, '42501', null, 'clients cannot delete audit log rows');
select pg_temp.logout();

select * from finish();
rollback;
