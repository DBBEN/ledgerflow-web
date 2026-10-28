-- Schema-wide security properties: RLS everywhere, nothing for anon, pinned search_path.
begin;
\ir _helpers.psql
select plan(6);

select is(
  (select string_agg(tablename, ', ') from pg_tables where schemaname = 'public' and not rowsecurity),
  null,
  'every table in public has row level security enabled'
);

select is(
  (select string_agg(c.relname, ', ') from pg_class c join pg_namespace n on n.oid = c.relnamespace
   where n.nspname = 'public' and c.relkind in ('r', 'v', 'p') and has_table_privilege('anon', c.oid, 'select')),
  null,
  'anon has no SELECT privilege on any public table'
);

select is(
  (select string_agg(p.proname, ', ') from pg_proc p join pg_namespace n on n.oid = p.pronamespace
   where n.nspname = 'public' and has_function_privilege('anon', p.oid, 'execute')),
  null,
  'anon cannot execute any public function'
);

select is(
  (select string_agg(n.nspname || '.' || p.proname, ', ') from pg_proc p join pg_namespace n on n.oid = p.pronamespace
   where n.nspname in ('public', 'private') and p.prosecdef
     and not exists (select 1 from unnest(p.proconfig) c where c like 'search_path=%')),
  null,
  'every security definer function pins search_path'
);

select ok(
  not has_table_privilege('authenticated', 'public.journal_lines', 'insert')
  and not has_table_privilege('authenticated', 'public.journal_entries', 'update')
  and not has_table_privilege('authenticated', 'public.documents', 'insert')
  and not has_table_privilege('authenticated', 'public.audit_log', 'insert'),
  'authenticated has no direct write privileges on ledger, documents or audit_log'
);

select is(
  (select string_agg(c.relname, ', ') from pg_class c join pg_namespace n on n.oid = c.relnamespace
   where n.nspname = 'public' and c.relkind = 'v'
     and not coalesce(c.reloptions @> array['security_invoker=true'], false)),
  null,
  'every public view uses security_invoker so RLS applies'
);

select * from finish();
rollback;
