-- Attachments on any document: at most 5 per document, who may attach, tenant paths.
begin;
\ir _helpers.psql
select plan(6);

select pg_temp.setup_two_orgs();
select pg_temp.put('a', pg_temp.org('org-a'));

create function pg_temp.attach(p_doc uuid, p_name text) returns void language sql as $$
  insert into public.attachments (organization_id, document_id, storage_path, file_name, content_type, size_bytes)
  values (pg_temp.get('a'), p_doc, pg_temp.get('a')::text || '/' || p_doc::text || '/' || p_name, p_name, 'application/pdf', 1000);
$$;

-- A draft manual journal (accountants attach to journals now, not only sales/purchases staff).
select pg_temp.login(pg_temp.uid('accountant_a'));
select pg_temp.put('j', (select id from public.save_journal_document(pg_temp.get('a'), null, 'journal', '2026-03-01', 'ATT', 'memo',
  jsonb_build_array(
    jsonb_build_object('account_id', pg_temp.account(pg_temp.get('a'), 'cash_on_hand'), 'debit', '100.00', 'credit', '0'),
    jsonb_build_object('account_id', pg_temp.account(pg_temp.get('a'), 'owners_capital'), 'debit', '0', 'credit', '100.00')),
  false)));
select lives_ok(format($q$ select pg_temp.attach(%L, 'one.pdf'), pg_temp.attach(%L, 'two.pdf'), pg_temp.attach(%L, 'three.pdf'),
                                  pg_temp.attach(%L, 'four.pdf'), pg_temp.attach(%L, 'five.pdf') $q$,
                        pg_temp.get('j'), pg_temp.get('j'), pg_temp.get('j'), pg_temp.get('j'), pg_temp.get('j')),
                 'an accountant attaches five files to a journal');
select throws_ok(format($q$ select pg_temp.attach(%L, 'six.pdf') $q$, pg_temp.get('j')), 'LF005', null, 'a sixth file is refused');
select is((select count(*)::int from public.attachments where document_id = pg_temp.get('j')), 5, 'five are kept');
select lives_ok(format($q$ delete from public.attachments where document_id = %L and file_name = 'one.pdf' $q$, pg_temp.get('j')), 'one is removed');
select pg_temp.logout();

select pg_temp.login(pg_temp.uid('reader_a'));
select throws_ok(format($q$ select pg_temp.attach(%L, 'seven.pdf') $q$, pg_temp.get('j')), '42501', null, 'read-only members cannot attach');
select pg_temp.logout();

select pg_temp.login(pg_temp.uid('staff_a'));
select lives_ok(format($q$ select pg_temp.attach(%L, 'six.pdf') $q$, pg_temp.get('j')), 'staff attach the fifth again');
select pg_temp.logout();

select * from finish();
rollback;
