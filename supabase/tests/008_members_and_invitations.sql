-- Invitations, membership changes and the last-Admin guard.
begin;
\ir _helpers.psql
select plan(10);

select pg_temp.setup_two_orgs();

create function pg_temp.role(p_org uuid, p_key text) returns uuid language sql security definer as $$
  select id from public.roles where organization_id = p_org and system_key = p_key;
$$;

create temp table invite (token text);
grant all on invite to authenticated;

select pg_temp.login(pg_temp.uid('admin_a'));
insert into invite select public.create_invitation(pg_temp.org('org-a'), 'Outsider@Example.test', pg_temp.role(pg_temp.org('org-a'), 'staff'));
select is((select count(*)::int from public.organization_invitations where email = 'outsider@example.test'), 1,
          'an Admin can invite by email (stored lower-case)');
select is((select token_hash from public.organization_invitations where email = 'outsider@example.test') = (select token from invite),
          false, 'only a hash of the token is stored');
select throws_ok(
  format($q$ select public.create_invitation(%L, 'staff.a@example.test', %L) $q$,
         pg_temp.org('org-a'), pg_temp.role(pg_temp.org('org-a'), 'staff')),
  'LF005', null, 'existing members cannot be invited again'
);
select pg_temp.logout();

-- Wrong person can't use the link; the invited person can.
select pg_temp.login(pg_temp.uid('admin_b'));
select throws_ok(
  format($q$ select public.accept_invitation(%L) $q$, (select token from invite)),
  '42501', null, 'an invitation can only be accepted by the invited email address'
);
select pg_temp.logout();

select pg_temp.login(pg_temp.uid('outsider'));
select is((select organization_name from public.get_invitation((select token from invite))), 'Org A',
          'the invitee can preview the invitation');
select is((public.accept_invitation((select token from invite))).slug, 'org-a', 'the invitee joins the organization');
select is((select count(*)::int from public.organizations), 1, 'the new member now sees the organization');
select pg_temp.logout();

-- Staff can't invite.
select pg_temp.login(pg_temp.uid('staff_a'));
select throws_ok(
  format($q$ select public.create_invitation(%L, 'x@example.test', %L) $q$,
         pg_temp.org('org-a'), pg_temp.role(pg_temp.org('org-a'), 'staff')),
  '42501', null, 'Staff cannot invite users'
);
select pg_temp.logout();

-- The only Admin can't demote or remove themselves.
select pg_temp.login(pg_temp.uid('admin_a'));
select throws_ok(
  format($q$ update public.organization_members set role_id = %L where organization_id = %L and user_id = %L $q$,
         pg_temp.role(pg_temp.org('org-a'), 'staff'), pg_temp.org('org-a'), pg_temp.uid('admin_a')),
  'P0001', null, 'the last Admin cannot be demoted'
);
select throws_ok(
  format($q$ delete from public.organization_members where organization_id = %L and user_id = %L $q$,
         pg_temp.org('org-a'), pg_temp.uid('admin_a')),
  'P0001', null, 'the last Admin cannot be removed'
);
select pg_temp.logout();

select * from finish();
rollback;
