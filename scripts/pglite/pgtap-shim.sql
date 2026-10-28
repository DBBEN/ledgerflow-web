-- A small subset of pgTAP (plan, ok, is, isnt, throws_ok, lives_ok, finish) with the same
-- signatures and TAP output, so supabase/tests/*.sql run unchanged on PGlite. The real
-- pgTAP is used by `supabase test db`.

create table extensions._tap_state (id integer primary key default 1, planned integer, failed integer default 0, ran integer default 0);
grant select on extensions._tap_state to public;

create function extensions._tap_record(p_ok boolean, p_description text, p_diag text default null)
returns text language plpgsql security definer set search_path = '' as $$
declare v_n integer;
begin
  update extensions._tap_state set ran = ran + 1, failed = failed + case when p_ok then 0 else 1 end
  returning ran into v_n;
  return case when p_ok then 'ok ' else 'not ok ' end || v_n || ' - ' || coalesce(p_description, '')
    || case when not p_ok and p_diag is not null then E'\n# ' || replace(p_diag, E'\n', E'\n# ') else '' end;
end $$;

create function extensions.plan(p_count integer) returns setof text language plpgsql security definer set search_path = '' as $$
begin
  delete from extensions._tap_state;
  insert into extensions._tap_state (planned) values (p_count);
  return next '1..' || p_count;
end $$;

create function extensions.ok(p_value boolean, p_description text default '')
returns text language sql as $$ select extensions._tap_record(coalesce(p_value, false), p_description) $$;

create function extensions.is(p_have anyelement, p_want anyelement, p_description text default '')
returns text language sql as $$
  select extensions._tap_record(p_have is not distinct from p_want, p_description,
    'have: ' || coalesce(p_have::text, 'NULL') || E'\nwant: ' || coalesce(p_want::text, 'NULL'))
$$;

create function extensions.isnt(p_have anyelement, p_want anyelement, p_description text default '')
returns text language sql as $$
  select extensions._tap_record(p_have is distinct from p_want, p_description,
    'have and want are both: ' || coalesce(p_have::text, 'NULL'))
$$;

create function extensions.throws_ok(p_sql text, p_errcode char(5), p_errmsg text default null, p_description text default null)
returns text language plpgsql as $$
begin
  execute p_sql;
  return extensions._tap_record(false, p_description, 'no exception raised; expected ' || p_errcode);
exception when others then
  if sqlstate = p_errcode and (p_errmsg is null or sqlerrm = p_errmsg) then
    return extensions._tap_record(true, p_description);
  end if;
  return extensions._tap_record(false, p_description,
    'caught ' || sqlstate || ': ' || sqlerrm || E'\nwanted ' || p_errcode || coalesce(': ' || p_errmsg, ''));
end $$;

create function extensions.lives_ok(p_sql text, p_description text default null)
returns text language plpgsql as $$
begin
  execute p_sql;
  return extensions._tap_record(true, p_description);
exception when others then
  return extensions._tap_record(false, p_description, 'died: ' || sqlstate || ': ' || sqlerrm);
end $$;

create function extensions.finish() returns setof text language plpgsql security definer set search_path = '' as $$
declare s extensions._tap_state;
begin
  select * into s from extensions._tap_state;
  if s.ran <> s.planned then
    return next '# Looks like you planned ' || s.planned || ' tests but ran ' || s.ran;
  end if;
  if s.failed > 0 then
    return next '# Looks like you failed ' || s.failed || ' test(s) of ' || s.ran;
  end if;
end $$;

grant execute on all functions in schema extensions to public;
