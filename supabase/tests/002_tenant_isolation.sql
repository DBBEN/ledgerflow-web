-- A member of org A can never read or write org B's data, directly or through RPCs.
begin;
\ir _helpers.psql
select plan(16);

select pg_temp.setup_two_orgs();

-- Give org B some ledger data to try to reach.
select pg_temp.login(pg_temp.uid('admin_b'));
select public.save_journal_document(
  pg_temp.org('org-b'), null, 'journal', date '2026-02-01', 'B-1', 'Org B journal',
  pg_temp.two_lines(pg_temp.account(pg_temp.org('org-b'), 'cash_on_hand'),
                    pg_temp.account(pg_temp.org('org-b'), 'owners_capital'), '1000.00'),
  true
);
select pg_temp.logout();

select pg_temp.login(pg_temp.uid('admin_a'));

select is((select count(*)::int from public.organizations), 1, 'A sees only its own organization');
select is((select count(*)::int from public.accounts where organization_id = pg_temp.org('org-b')), 0, 'A sees none of B''s accounts');
select is((select count(*)::int from public.tax_profiles where organization_id = pg_temp.org('org-b')), 0, 'A sees none of B''s tax profiles');
select is((select count(*)::int from public.documents where organization_id = pg_temp.org('org-b')), 0, 'A sees none of B''s documents');
select is((select count(*)::int from public.journal_lines where organization_id = pg_temp.org('org-b')), 0, 'A sees none of B''s journal lines');
select is((select count(*)::int from public.account_balances where organization_id = pg_temp.org('org-b')), 0, 'A sees none of B''s balances through the view');
select is((select count(*)::int from public.audit_log where organization_id = pg_temp.org('org-b')), 0, 'A sees none of B''s audit log');
select is((select count(*)::int from public.organization_members where organization_id = pg_temp.org('org-b')), 0, 'A sees none of B''s members');
select is((select count(*)::int from public.profiles where id = pg_temp.uid('admin_b')), 0, 'A cannot see the profile of a user it shares no org with');

update public.organizations set name = 'hijacked' where id = pg_temp.org('org-b');
select pg_temp.logout();
select is((select name from public.organizations where slug = 'org-b'), 'Org B', 'A cannot update B''s organization');
select pg_temp.login(pg_temp.uid('admin_a'));

select throws_ok(
  format($q$ insert into public.accounts (organization_id, code, name, account_type, account_subtype)
            values (%L, '9999', 'Intruder', 'asset', 'cash') $q$, pg_temp.org('org-b')),
  '42501', null,
  'A cannot insert an account into B'
);

select throws_ok(
  format($q$ select public.save_journal_document(%L, null, 'journal', date '2026-02-02', null, null, '[]', false) $q$,
         pg_temp.org('org-b')),
  '42501', null,
  'A cannot create a journal in B through the RPC'
);

select throws_ok(
  format($q$ select public.void_document(%L) $q$, pg_temp.document_by_reference(pg_temp.org('org-b'), 'B-1')),
  'LF005', null,
  'A cannot void B''s journal (reported as not found)'
);

select throws_ok(
  format($q$ select public.set_lock_date(%L, date '2026-12-31') $q$, pg_temp.org('org-b')),
  '42501', null,
  'A cannot set B''s lock date'
);

-- A's own account can't be pointed at B's account as parent (composite FK).
select throws_ok(
  format($q$ update public.accounts set parent_id = %L where id = %L $q$,
         pg_temp.account(pg_temp.org('org-b'), 'cash_on_hand'), pg_temp.account(pg_temp.org('org-a'), 'cash_on_hand')),
  '23503', null,
  'composite foreign keys block cross-tenant references'
);

select pg_temp.logout();
select pg_temp.login(pg_temp.uid('outsider'));
select is(
  (select count(*)::int from public.organizations) + (select count(*)::int from public.accounts)
    + (select count(*)::int from public.documents),
  0,
  'a user with no membership sees nothing'
);
select pg_temp.logout();

select * from finish();
rollback;
