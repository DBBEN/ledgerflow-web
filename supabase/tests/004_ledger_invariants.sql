-- Database-level ledger invariants, tested with direct writes as the table owner (so app
-- code can't be what's keeping them true): balance, line shape, immutability, lock date.
begin;
\ir _helpers.psql
select plan(11);

select pg_temp.setup_two_orgs();

-- A draft journal document to hang raw entries on.
insert into public.documents (id, organization_id, document_type, document_date, currency_code)
values ('dddddddd-0000-4000-8000-000000000001', pg_temp.org('org-a'), 'journal', date '2026-03-01', 'PHP');

create function pg_temp.raw_entry(p_id uuid, p_date date, p_lines jsonb) returns void language plpgsql as $$
begin
  insert into public.journal_entries (id, organization_id, document_id, entry_date, currency_code)
  values (p_id, pg_temp.org('org-a'), 'dddddddd-0000-4000-8000-000000000001', p_date, 'PHP');
  insert into public.journal_lines (organization_id, journal_entry_id, line_no, account_id, debit, credit, fc_debit, fc_credit)
  select pg_temp.org('org-a'), p_id, ord, (l ->> 'account')::uuid, (l ->> 'debit')::numeric, (l ->> 'credit')::numeric,
         (l ->> 'debit')::numeric, (l ->> 'credit')::numeric
  from jsonb_array_elements(p_lines) with ordinality as e (l, ord);
  set constraints all immediate;
  set constraints all deferred;
end $$;

create function pg_temp.lines(p_debit numeric, p_credit numeric) returns jsonb language sql as $$
  select jsonb_build_array(
    jsonb_build_object('account', pg_temp.account(pg_temp.org('org-a'), 'cash_on_hand'), 'debit', p_debit, 'credit', 0),
    jsonb_build_object('account', pg_temp.account(pg_temp.org('org-a'), 'owners_capital'), 'debit', 0, 'credit', p_credit)
  );
$$;

select lives_ok(
  $q$ select pg_temp.raw_entry('eeeeeeee-0000-4000-8000-000000000001', date '2026-03-01', pg_temp.lines(100, 100)) $q$,
  'a balanced entry is accepted'
);
select throws_ok(
  $q$ select pg_temp.raw_entry('eeeeeeee-0000-4000-8000-000000000002', date '2026-03-01', pg_temp.lines(100, 99.99)) $q$,
  'LF002', null, 'an unbalanced entry is rejected at commit'
);
select throws_ok(
  $q$ select pg_temp.raw_entry('eeeeeeee-0000-4000-8000-000000000003', date '2026-03-01',
        jsonb_build_array(jsonb_build_object('account', pg_temp.account(pg_temp.org('org-a'), 'cash_on_hand'), 'debit', 0, 'credit', 0))) $q$,
  '23514', null, 'a line with neither debit nor credit is rejected'
);
select throws_ok(
  $q$ do $d$ begin
        insert into public.journal_entries (id, organization_id, document_id, entry_date, currency_code)
        values ('eeeeeeee-0000-4000-8000-000000000004', pg_temp.org('org-a'), 'dddddddd-0000-4000-8000-000000000001', date '2026-03-01', 'PHP');
        set constraints all immediate;
      end $d$ $q$,
  'LF002', null, 'an entry without lines is rejected at commit'
);
select throws_ok(
  $q$ insert into public.journal_lines (organization_id, journal_entry_id, line_no, account_id, debit, credit)
      values (pg_temp.org('org-a'), 'eeeeeeee-0000-4000-8000-000000000001', 9, pg_temp.account(pg_temp.org('org-a'), 'cash_on_hand'), 5, 5) $q$,
  '23514', null, 'a line with both debit and credit is rejected'
);
select throws_ok(
  $q$ update public.journal_lines set debit = 200 where journal_entry_id = 'eeeeeeee-0000-4000-8000-000000000001' and line_no = 1 $q$,
  'LF003', null, 'posted journal lines cannot be updated'
);
select throws_ok(
  $q$ delete from public.journal_lines where journal_entry_id = 'eeeeeeee-0000-4000-8000-000000000001' $q$,
  'LF003', null, 'posted journal lines cannot be deleted'
);
select throws_ok(
  $q$ update public.journal_entries set memo = 'changed' where id = 'eeeeeeee-0000-4000-8000-000000000001' $q$,
  'LF003', null, 'posted journal entries cannot be updated'
);
select throws_ok(
  $q$ delete from public.journal_entries where id = 'eeeeeeee-0000-4000-8000-000000000001' $q$,
  'LF003', null, 'posted journal entries cannot be deleted'
);

update public.organizations set lock_date = date '2026-03-31' where id = pg_temp.org('org-a');
select throws_ok(
  $q$ select pg_temp.raw_entry('eeeeeeee-0000-4000-8000-000000000005', date '2026-03-31', pg_temp.lines(10, 10)) $q$,
  'LF001', null, 'entries dated on the lock date are rejected'
);
select lives_ok(
  $q$ select pg_temp.raw_entry('eeeeeeee-0000-4000-8000-000000000006', date '2026-04-01', pg_temp.lines(10, 10)) $q$,
  'entries dated after the lock date are accepted'
);

select * from finish();
rollback;
