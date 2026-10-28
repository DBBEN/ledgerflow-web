-- Audit log written by triggers on every business table (who, what, when, before/after).
-- No client can insert, update or delete rows here.

create table public.audit_log (
  id bigint generated always as identity primary key,
  organization_id uuid references public.organizations (id) on delete cascade,
  table_name text not null,
  record_id uuid,
  action text not null check (action in ('insert', 'update', 'delete')),
  actor_id uuid,
  occurred_at timestamptz not null default now(),
  old_data jsonb,
  new_data jsonb,
  changed_columns text[] not null default '{}'
);
create index audit_log_record_idx on public.audit_log (organization_id, table_name, record_id, occurred_at desc);
create index audit_log_org_time_idx on public.audit_log (organization_id, occurred_at desc);

-- Generic row audit. organization_id comes from the row (or the row's own id for
-- organizations); record_id from `id`, falling back to the first argument column name.
create function private.audit_row()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_old jsonb := case when tg_op in ('UPDATE', 'DELETE') then to_jsonb(old) end;
  v_new jsonb := case when tg_op in ('INSERT', 'UPDATE') then to_jsonb(new) end;
  v_row jsonb := coalesce(v_new, v_old);
  v_changed text[];
  v_org uuid;
  v_record uuid;
begin
  v_changed := private.changed_columns(v_old, v_new);
  if tg_op = 'UPDATE' then
    v_changed := array(select c from unnest(v_changed) c where c not in ('updated_at', 'updated_by'));
    if cardinality(v_changed) = 0 then
      return new;
    end if;
  end if;

  v_org := case when tg_table_name = 'organizations' then (v_row ->> 'id')::uuid
                else (v_row ->> 'organization_id')::uuid end;
  v_record := coalesce((v_row ->> coalesce(tg_argv[0], 'id'))::uuid, v_org);

  -- On org deletion the cascade removes the log anyway; skip rows for orgs already gone.
  if tg_op = 'DELETE' and not exists (select 1 from public.organizations o where o.id = v_org) then
    return old;
  end if;

  insert into public.audit_log (organization_id, table_name, record_id, action, actor_id, old_data, new_data, changed_columns)
  values (v_org, tg_table_name, v_record, lower(tg_op), (select auth.uid()), v_old, v_new,
          case when tg_op = 'UPDATE' then v_changed else '{}' end);
  return coalesce(new, old);
end;
$$;

-- Attaches the audit trigger to a table. Used by this and later migrations.
create function private.enable_audit(p_table regclass, p_record_column text default 'id')
returns void
language plpgsql
set search_path = ''
as $$
begin
  execute format(
    'create trigger audit_row after insert or update or delete on %s for each row execute function private.audit_row(%L)',
    p_table, p_record_column
  );
end;
$$;

select private.enable_audit('public.organizations');
select private.enable_audit('public.organization_settings', 'organization_id');
select private.enable_audit('public.branches');
select private.enable_audit('public.roles');
select private.enable_audit('public.role_permissions', 'role_id');
select private.enable_audit('public.organization_members');
select private.enable_audit('public.organization_invitations');

alter table public.audit_log enable row level security;

-- Full log needs audit.log.view. Document history is visible to every member so the
-- per-document timeline works for all roles.
create policy audit_log_select on public.audit_log for select to authenticated
  using (
    organization_id in (select private.user_org_ids_with('audit.log.view'))
    or (
      table_name in ('documents', 'document_lines')
      and organization_id in (select private.user_org_ids())
    )
  );

revoke insert, update, delete, truncate on public.audit_log from authenticated;
