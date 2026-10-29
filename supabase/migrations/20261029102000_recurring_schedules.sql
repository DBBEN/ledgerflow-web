-- Recurring invoices, bills and expenses (Phase 6). A schedule keeps a template (the header and
-- lines the save RPCs take, copied from an existing document) and creates the next document on
-- each due date through save_sales_document / save_purchase_document, so tax, numbering, the
-- lock date and every validation apply exactly as on screen. Runs happen as the member who
-- last saved or resumed the schedule (run_as), with that member's permissions.
-- Emails that leave without a person pressing Send (auto-sent recurring invoices, payment
-- reminders) wait in email_outbox until the scheduled job delivers them (ADR-0014).

-- ---------------------------------------------------------------------------
-- Tables
-- ---------------------------------------------------------------------------

create table public.recurring_schedules (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations (id) on delete cascade,
  name text not null check (length(trim(name)) between 1 and 120),
  document_type public.document_type not null check (document_type in ('invoice', 'bill', 'expense')),
  contact_id uuid,
  -- { header: {...}, lines: [...] } in the shape save_sales_document / save_purchase_document take,
  -- without the dates (set on each run).
  template jsonb not null,
  frequency text not null check (frequency in ('weekly', 'monthly', 'yearly')),
  interval_count integer not null default 1 check (interval_count between 1 and 52),
  start_date date not null,
  end_date date,
  max_occurrences integer check (max_occurrences between 1 and 1000),
  -- The n-th date of the series is start_date + n × interval; next_index is n of the next run.
  next_index integer not null default 0 check (next_index >= 0),
  next_run_date date,
  occurrences integer not null default 0 check (occurrences >= 0),
  last_document_date date,
  auto_post boolean not null default false,
  auto_send boolean not null default false,
  status text not null default 'active' check (status in ('active', 'paused', 'ended')),
  run_as uuid not null default auth.uid() references auth.users (id),
  last_run_at timestamptz,
  last_error text,
  created_at timestamptz not null default now(),
  created_by uuid default auth.uid(),
  updated_at timestamptz not null default now(),
  updated_by uuid,
  unique (id, organization_id),
  foreign key (contact_id, organization_id) references public.contacts (id, organization_id),
  check (end_date is null or end_date >= start_date),
  check (not auto_send or (auto_post and document_type = 'invoice')),
  check ((status = 'ended') = (next_run_date is null))
);
create index recurring_schedules_due_idx on public.recurring_schedules (next_run_date) where status = 'active';
create index recurring_schedules_org_idx on public.recurring_schedules (organization_id);

alter table public.documents
  add column recurring_schedule_id uuid,
  add constraint documents_recurring_schedule_fk foreign key (recurring_schedule_id, organization_id)
    references public.recurring_schedules (id, organization_id);
create index documents_recurring_schedule_idx on public.documents (recurring_schedule_id) where recurring_schedule_id is not null;

-- Emails waiting for the scheduled job. Written by SECURITY DEFINER functions only; the job
-- (service role) claims and completes them.
create table public.email_outbox (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations (id) on delete cascade,
  document_id uuid not null,
  kind text not null check (kind in ('document', 'reminder')),
  to_addresses text[] not null,
  status text not null default 'pending' check (status in ('pending', 'processing', 'done', 'failed')),
  attempts integer not null default 0,
  last_attempt_at timestamptz,
  error text,
  created_at timestamptz not null default now(),
  unique (id, organization_id),
  foreign key (document_id, organization_id) references public.documents (id, organization_id) on delete cascade
);
create index email_outbox_pending_idx on public.email_outbox (created_at) where status in ('pending', 'processing');

create trigger recurring_schedules_set_updated before update on public.recurring_schedules
  for each row execute function private.set_updated();

alter table public.recurring_schedules enable row level security;
alter table public.email_outbox enable row level security;

create policy recurring_schedules_select on public.recurring_schedules for select to authenticated
  using (organization_id in (select private.user_org_ids()));
create policy email_outbox_select on public.email_outbox for select to authenticated
  using (organization_id in (select private.user_org_ids()));

revoke insert, update, delete, truncate on public.recurring_schedules, public.email_outbox from authenticated, anon;

select private.enable_audit('public.recurring_schedules');

-- ---------------------------------------------------------------------------
-- Helpers
-- ---------------------------------------------------------------------------

create function private.recurring_date(p_start date, p_frequency text, p_interval integer, p_n integer)
returns date
language sql
immutable
set search_path = ''
as $$
  select (p_start + case p_frequency
    when 'weekly' then make_interval(weeks => p_interval * p_n)
    when 'monthly' then make_interval(months => p_interval * p_n)
    else make_interval(years => p_interval * p_n)
  end)::date;
$$;

-- Today in the organization's own calendar.
create function private.org_today(p_organization_id uuid)
returns date
language sql
stable
security definer
set search_path = ''
as $$
  select (now() at time zone coalesce((select timezone from public.organizations where id = p_organization_id), 'Asia/Manila'))::date;
$$;

-- The header and lines of a document in the shape its save RPC takes (no dates).
create function private.recurring_template(p_document public.documents)
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select jsonb_build_object(
    'header', jsonb_strip_nulls(jsonb_build_object(
      'payment_terms_id', p_document.payment_terms_id,
      'reference', p_document.reference,
      'notes', p_document.notes,
      'terms_text', p_document.terms_text,
      'prices_include_tax', p_document.prices_include_tax,
      'cash_account_id', p_document.cash_account_id,
      'payment_method', p_document.payment_method
    )),
    'lines', coalesce((
      select jsonb_agg(jsonb_build_object(
        'item_id', l.item_id, 'description', l.description, 'quantity', l.quantity, 'unit_price', l.unit_price,
        'discount_rate', l.discount_rate, 'account_id', l.account_id, 'tax_code_id', l.tax_code_id,
        'withholding_code_id', l.withholding_code_id
      ) order by l.line_no)
      from public.document_lines l where l.document_id = p_document.id
    ), '[]'::jsonb)
  );
$$;

create function private.recurring_module(p_document_type public.document_type)
returns text
language sql
immutable
set search_path = ''
as $$
  select case when p_document_type = 'invoice' then 'sales' else 'purchases' end;
$$;

-- Creates one document from the template, dated p_date. Raises like the save RPC would.
create function private.create_recurring_document(p_schedule public.recurring_schedules, p_date date, p_post boolean)
returns public.documents
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_header jsonb := coalesce(p_schedule.template -> 'header', '{}')
                    || jsonb_build_object('document_date', p_date, 'contact_id', p_schedule.contact_id);
  v_doc public.documents;
begin
  if p_schedule.document_type = 'invoice' then
    v_doc := public.save_sales_document(p_schedule.organization_id, null, 'invoice', v_header,
                                        p_schedule.template -> 'lines', p_post);
  else
    v_doc := public.save_purchase_document(p_schedule.organization_id, null, p_schedule.document_type, v_header,
                                           p_schedule.template -> 'lines', p_post);
  end if;
  return v_doc;
end;
$$;

-- Where a schedule stands after n runs: next date, or ended.
create function private.recurring_next(p_schedule public.recurring_schedules)
returns public.recurring_schedules
language plpgsql
stable
set search_path = ''
as $$
declare
  v_next date := private.recurring_date(p_schedule.start_date, p_schedule.frequency, p_schedule.interval_count, p_schedule.next_index);
begin
  if (p_schedule.end_date is not null and v_next > p_schedule.end_date)
     or (p_schedule.max_occurrences is not null and p_schedule.occurrences >= p_schedule.max_occurrences) then
    p_schedule.status := 'ended';
    p_schedule.next_run_date := null;
  else
    p_schedule.next_run_date := v_next;
    if p_schedule.status = 'ended' then
      p_schedule.status := 'active';
    end if;
  end if;
  return p_schedule;
end;
$$;

-- Acts as p_user for the rest of the transaction (or until restored), so auth.uid() and every
-- permission check inside the save RPCs see that member. Returns the previous claims.
create function private.act_as(p_user uuid)
returns text
language plpgsql
set search_path = ''
as $$
declare
  v_previous text := coalesce(current_setting('request.jwt.claims', true), '');
begin
  perform set_config('request.jwt.claims', json_build_object('sub', p_user, 'role', 'authenticated')::text, true);
  perform set_config('request.jwt.claim.sub', coalesce(p_user::text, ''), true);
  return v_previous;
end;
$$;

create function private.restore_claims(p_claims text)
returns void
language plpgsql
set search_path = ''
as $$
begin
  perform set_config('request.jwt.claims', coalesce(p_claims, ''), true);
  perform set_config('request.jwt.claim.sub', coalesce(nullif(p_claims, '')::jsonb ->> 'sub', ''), true);
end;
$$;

-- ---------------------------------------------------------------------------
-- save_recurring_schedule
--   p_settings: { name, frequency, interval_count, start_date, end_date, max_occurrences,
--                 auto_post, auto_send }
--   p_source_document_id: the invoice, bill or expense the template is copied from (required
--   when creating; when editing, replaces the template).
-- The template is checked by creating the first document as a draft and rolling it back.
-- ---------------------------------------------------------------------------

create function public.save_recurring_schedule(
  p_organization_id uuid,
  p_schedule_id uuid,
  p_settings jsonb,
  p_source_document_id uuid default null
)
returns public.recurring_schedules
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_schedule public.recurring_schedules;
  v_source public.documents;
  v_type public.document_type;
  v_start date := nullif(p_settings ->> 'start_date', '')::date;
  v_end date := nullif(p_settings ->> 'end_date', '')::date;
  v_interval integer := coalesce(nullif(p_settings ->> 'interval_count', '')::integer, 1);
  v_max integer := nullif(p_settings ->> 'max_occurrences', '')::integer;
  v_auto_post boolean := coalesce((p_settings ->> 'auto_post')::boolean, false);
  v_auto_send boolean := coalesce((p_settings ->> 'auto_send')::boolean, false);
  v_after date;
begin
  if not private.is_member(p_organization_id) then
    raise exception 'Organization not found' using errcode = 'LF005';
  end if;

  if p_schedule_id is not null then
    select * into v_schedule from public.recurring_schedules where id = p_schedule_id for update;
    if not found or v_schedule.organization_id <> p_organization_id then
      raise exception 'Schedule not found' using errcode = 'LF005';
    end if;
  end if;

  if p_source_document_id is not null then
    select * into v_source from public.documents where id = p_source_document_id and organization_id = p_organization_id;
    if not found or v_source.document_type not in ('invoice', 'bill', 'expense') or v_source.is_opening then
      raise exception 'Choose an invoice, bill or expense to repeat' using errcode = 'LF005';
    end if;
    if v_schedule.id is not null and v_source.document_type <> v_schedule.document_type then
      raise exception 'The template must be a % like the schedule', v_schedule.document_type using errcode = 'LF005';
    end if;
  elsif v_schedule.id is null then
    raise exception 'Choose the document to repeat' using errcode = 'LF005';
  end if;

  v_type := coalesce(v_schedule.document_type, v_source.document_type);
  perform private.require_permission(p_organization_id, private.recurring_module(v_type) || '.documents.create');
  if v_auto_post then
    perform private.require_permission(p_organization_id, private.recurring_module(v_type) || '.documents.post');
  end if;

  if v_start is null then
    raise exception 'Choose the first date' using errcode = 'LF005';
  end if;
  if v_end is not null and v_end < v_start then
    raise exception 'The end date must be on or after the first date' using errcode = 'LF005';
  end if;
  if coalesce(p_settings ->> 'frequency', '') not in ('weekly', 'monthly', 'yearly') then
    raise exception 'Choose how often it repeats' using errcode = 'LF005';
  end if;
  if v_interval not between 1 and 52 then
    raise exception 'Repeat every 1 to 52 periods' using errcode = 'LF005';
  end if;
  if v_auto_send and (v_type <> 'invoice' or not v_auto_post) then
    raise exception 'Only invoices that are posted automatically can be sent automatically' using errcode = 'LF005';
  end if;

  if v_schedule.id is null then
    insert into public.recurring_schedules
      (organization_id, name, document_type, contact_id, template, frequency, interval_count, start_date, next_run_date)
    values (p_organization_id, coalesce(nullif(trim(p_settings ->> 'name'), ''), 'Recurring ' || v_type), v_type,
            v_source.contact_id, private.recurring_template(v_source), p_settings ->> 'frequency', v_interval, v_start, v_start)
    returning * into v_schedule;
  elsif v_source.id is not null then
    v_schedule.template := private.recurring_template(v_source);
    v_schedule.contact_id := v_source.contact_id;
  end if;

  v_schedule.name := coalesce(nullif(trim(p_settings ->> 'name'), ''), v_schedule.name);
  v_schedule.frequency := p_settings ->> 'frequency';
  v_schedule.interval_count := v_interval;
  v_schedule.start_date := v_start;
  v_schedule.end_date := v_end;
  v_schedule.max_occurrences := v_max;
  v_schedule.auto_post := v_auto_post;
  v_schedule.auto_send := v_auto_send;
  v_schedule.run_as := (select auth.uid());
  v_schedule.last_error := null;

  -- The next date is the first one of the (possibly new) series after the last document made.
  v_after := coalesce(v_schedule.last_document_date, v_start - 1);
  v_schedule.next_index := 0;
  while private.recurring_date(v_start, v_schedule.frequency, v_interval, v_schedule.next_index) <= v_after
        and v_schedule.next_index < 10000 loop
    v_schedule.next_index := v_schedule.next_index + 1;
  end loop;
  if v_schedule.status = 'ended' then
    v_schedule.status := 'active';
  end if;
  v_schedule := private.recurring_next(v_schedule);

  -- Check the template: the next document must save (as a draft) on its date.
  if v_schedule.next_run_date is not null then
    begin
      perform private.create_recurring_document(v_schedule, v_schedule.next_run_date, false);
      raise exception 'template ok' using errcode = 'LF900';
    exception when sqlstate 'LF900' then
      null;
    end;
  end if;

  update public.recurring_schedules set
    name = v_schedule.name, contact_id = v_schedule.contact_id, template = v_schedule.template,
    frequency = v_schedule.frequency, interval_count = v_schedule.interval_count, start_date = v_schedule.start_date,
    end_date = v_schedule.end_date, max_occurrences = v_schedule.max_occurrences, next_index = v_schedule.next_index,
    next_run_date = v_schedule.next_run_date, auto_post = v_schedule.auto_post, auto_send = v_schedule.auto_send,
    status = v_schedule.status, run_as = v_schedule.run_as, last_error = null
  where id = v_schedule.id
  returning * into v_schedule;
  return v_schedule;
end;
$$;

-- Pause, resume or end a schedule. Resuming a schedule you paused skips the dates it missed;
-- resuming one paused by an error retries from the date that failed. Ending is final unless
-- the schedule is edited again.
create function public.set_recurring_schedule_status(p_schedule_id uuid, p_status text)
returns public.recurring_schedules
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_schedule public.recurring_schedules;
  v_today date;
begin
  select * into v_schedule from public.recurring_schedules where id = p_schedule_id for update;
  if not found or not private.is_member(v_schedule.organization_id) then
    raise exception 'Schedule not found' using errcode = 'LF005';
  end if;
  perform private.require_permission(v_schedule.organization_id, private.recurring_module(v_schedule.document_type) || '.documents.create');
  if v_schedule.auto_post then
    perform private.require_permission(v_schedule.organization_id, private.recurring_module(v_schedule.document_type) || '.documents.post');
  end if;
  v_today := private.org_today(v_schedule.organization_id);

  if p_status = 'paused' and v_schedule.status = 'active' then
    v_schedule.status := 'paused';
  elsif p_status = 'active' and v_schedule.status = 'paused' then
    v_schedule.status := 'active';
    if v_schedule.last_error is null then
      while v_schedule.next_run_date is not null and v_schedule.next_run_date < v_today and v_schedule.next_index < 10000 loop
        v_schedule.next_index := v_schedule.next_index + 1;
        v_schedule := private.recurring_next(v_schedule);
      end loop;
    end if;
    v_schedule.run_as := (select auth.uid());
    v_schedule.last_error := null;
  elsif p_status = 'ended' and v_schedule.status <> 'ended' then
    v_schedule.status := 'ended';
    v_schedule.next_run_date := null;
  else
    raise exception 'A % schedule cannot be marked %', v_schedule.status, p_status using errcode = 'LF004';
  end if;

  update public.recurring_schedules set
    status = v_schedule.status, next_index = v_schedule.next_index, next_run_date = v_schedule.next_run_date,
    run_as = v_schedule.run_as, last_error = v_schedule.last_error
  where id = v_schedule.id
  returning * into v_schedule;
  return v_schedule;
end;
$$;

-- A schedule that never made a document can be deleted; otherwise end it.
create function public.delete_recurring_schedule(p_schedule_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_schedule public.recurring_schedules;
begin
  select * into v_schedule from public.recurring_schedules where id = p_schedule_id for update;
  if not found or not private.is_member(v_schedule.organization_id) then
    raise exception 'Schedule not found' using errcode = 'LF005';
  end if;
  perform private.require_permission(v_schedule.organization_id, private.recurring_module(v_schedule.document_type) || '.documents.create');
  if exists (select 1 from public.documents where recurring_schedule_id = p_schedule_id) then
    raise exception 'This schedule has created documents; end it instead' using errcode = 'LF004';
  end if;
  delete from public.recurring_schedules where id = p_schedule_id;
end;
$$;

-- ---------------------------------------------------------------------------
-- Running schedules
-- ---------------------------------------------------------------------------

-- Creates every document a schedule owes up to p_today (at most 24 per run, so a long gap
-- catches up over a few days), as the schedule's run_as member. Auto-sent invoices are queued
-- in email_outbox, or logged as failed when the customer has no email address.
create function private.run_recurring_schedule(p_schedule_id uuid, p_today date)
returns uuid[]
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_schedule public.recurring_schedules;
  v_doc public.documents;
  v_claims text;
  v_ids uuid[] := '{}';
  v_email text;
begin
  select * into v_schedule from public.recurring_schedules where id = p_schedule_id for update;
  v_claims := private.act_as(v_schedule.run_as);
  select email into v_email from public.contacts where id = v_schedule.contact_id;

  while v_schedule.status = 'active' and v_schedule.next_run_date <= p_today and cardinality(v_ids) < 24 loop
    v_doc := private.create_recurring_document(v_schedule, v_schedule.next_run_date, v_schedule.auto_post);
    update public.documents set recurring_schedule_id = v_schedule.id where id = v_doc.id;
    v_ids := v_ids || v_doc.id;

    if v_schedule.auto_send and v_doc.status <> 'draft' then
      if nullif(trim(v_email), '') is null then
        insert into public.email_messages (organization_id, document_id, to_addresses, subject, provider, status, error, sent_by)
        values (v_doc.organization_id, v_doc.id, '{}', coalesce(v_doc.number, ''), 'none', 'failed',
                'Not sent automatically: the customer has no email address', v_schedule.run_as);
      else
        insert into public.email_outbox (organization_id, document_id, kind, to_addresses)
        values (v_doc.organization_id, v_doc.id, 'document', array[lower(trim(v_email))]);
      end if;
    end if;

    v_schedule.occurrences := v_schedule.occurrences + 1;
    v_schedule.last_document_date := v_schedule.next_run_date;
    v_schedule.next_index := v_schedule.next_index + 1;
    v_schedule := private.recurring_next(v_schedule);
  end loop;

  update public.recurring_schedules set
    occurrences = v_schedule.occurrences, last_document_date = v_schedule.last_document_date,
    next_index = v_schedule.next_index, next_run_date = v_schedule.next_run_date, status = v_schedule.status,
    last_run_at = now(), last_error = null
  where id = v_schedule.id;
  perform private.restore_claims(v_claims);
  return v_ids;
end;
$$;

-- Runs the given due schedules one by one; a schedule that fails is paused with the error and
-- the others carry on.
create function private.run_recurring_schedules(p_schedule_ids uuid[])
returns table (schedule_id uuid, document_id uuid)
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_id uuid;
  v_created uuid[];
  v_message text;
  v_today date;
begin
  foreach v_id in array coalesce(p_schedule_ids, '{}') loop
    select private.org_today(organization_id) into v_today from public.recurring_schedules where id = v_id;
    begin
      v_created := private.run_recurring_schedule(v_id, v_today);
    exception when others then
      get stacked diagnostics v_message = message_text;
      update public.recurring_schedules set status = 'paused', last_error = v_message, last_run_at = now() where id = v_id;
      v_created := '{}';
    end;
    return query select v_id, unnest(v_created);
  end loop;
end;
$$;

-- "Run now" for a member: the organization's schedules that are due today.
create function public.run_recurring_schedules(p_organization_id uuid)
returns table (schedule_id uuid, document_id uuid)
language plpgsql
security definer
set search_path = ''
as $$
begin
  if not (private.has_permission(p_organization_id, 'sales.documents.create')
          or private.has_permission(p_organization_id, 'purchases.documents.create')) then
    raise exception 'Missing permission to run schedules' using errcode = '42501';
  end if;
  return query select * from private.run_recurring_schedules(array(
    select id from public.recurring_schedules
    where organization_id = p_organization_id and status = 'active'
      and next_run_date <= private.org_today(p_organization_id)
    order by next_run_date, created_at
  ));
end;
$$;

-- The scheduled job (service role only): every organization's due schedules.
create function public.run_due_recurring_schedules()
returns table (schedule_id uuid, document_id uuid)
language plpgsql
security definer
set search_path = ''
as $$
begin
  return query select * from private.run_recurring_schedules(array(
    select id from public.recurring_schedules
    where status = 'active' and next_run_date <= private.org_today(organization_id)
    order by next_run_date, created_at
  ));
end;
$$;

-- ---------------------------------------------------------------------------
-- Email outbox (service role only): the job claims pending emails, sends them, completes them.
-- ---------------------------------------------------------------------------

create function public.claim_outbox_emails(p_limit integer default 50)
returns setof public.email_outbox
language sql
security definer
set search_path = ''
as $$
  update public.email_outbox o set status = 'processing', attempts = attempts + 1, last_attempt_at = now()
  where o.id in (
    select id from public.email_outbox
    where status = 'pending' or (status = 'processing' and last_attempt_at < now() - interval '15 minutes' and attempts < 3)
    order by created_at
    limit greatest(p_limit, 1)
    for update skip locked
  )
  returning o.*;
$$;

-- Logs the delivery on the document like a manual send (email_messages, sent_at).
create function public.complete_outbox_email(
  p_outbox_id uuid, p_subject text, p_provider text, p_status text, p_provider_message_id text default null,
  p_error text default null
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_outbox public.email_outbox;
begin
  select * into v_outbox from public.email_outbox where id = p_outbox_id for update;
  if not found then
    raise exception 'Outbox email not found' using errcode = 'LF005';
  end if;
  if p_status not in ('sent', 'failed', 'logged') then
    raise exception 'Unknown delivery status %', p_status using errcode = 'LF005';
  end if;
  insert into public.email_messages (organization_id, document_id, to_addresses, subject, provider, provider_message_id, status, error, sent_by)
  values (v_outbox.organization_id, v_outbox.document_id, v_outbox.to_addresses, p_subject, p_provider, p_provider_message_id,
          p_status, p_error, null);
  update public.email_outbox set status = case when p_status = 'failed' then 'failed' else 'done' end, error = p_error
  where id = p_outbox_id;
  if p_status <> 'failed' and v_outbox.kind = 'document' then
    update public.documents set sent_at = now() where id = v_outbox.document_id;
  end if;
end;
$$;

revoke execute on function
  public.save_recurring_schedule(uuid, uuid, jsonb, uuid),
  public.set_recurring_schedule_status(uuid, text),
  public.delete_recurring_schedule(uuid),
  public.run_recurring_schedules(uuid),
  public.run_due_recurring_schedules(),
  public.claim_outbox_emails(integer),
  public.complete_outbox_email(uuid, text, text, text, text, text)
from public, anon;
revoke execute on function
  public.run_due_recurring_schedules(),
  public.claim_outbox_emails(integer),
  public.complete_outbox_email(uuid, text, text, text, text, text)
from authenticated;

grant execute on function
  public.save_recurring_schedule(uuid, uuid, jsonb, uuid),
  public.set_recurring_schedule_status(uuid, text),
  public.delete_recurring_schedule(uuid),
  public.run_recurring_schedules(uuid)
to authenticated;
grant execute on function
  public.run_due_recurring_schedules(),
  public.claim_outbox_emails(integer),
  public.complete_outbox_email(uuid, text, text, text, text, text)
to service_role;
