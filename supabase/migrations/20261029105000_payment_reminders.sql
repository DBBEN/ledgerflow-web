-- Payment reminders (Phase 6). An organization chooses the days, relative to an invoice's due
-- date, on which customers get a reminder of what is still unpaid (e.g. 3 days before, 7 and 30
-- days after). The daily job (ADR-0014) queues them in email_outbox; payment_reminders records
-- each one so it is sent once. Customers can be opted out. Reminders are never sent for drafts,
-- paid, void or opening-balance invoices, or to customers without an email address.

alter table public.organization_settings
  add column payment_reminders jsonb not null default '{"enabled": false, "days": [-3, 1, 7, 30]}';

-- {enabled: boolean, days: up to 6 distinct whole numbers from -30 (before due) to 365 (after)}.
create function private.valid_reminder_settings(p_settings jsonb)
returns boolean
language sql
immutable
set search_path = ''
as $$
  select jsonb_typeof(p_settings -> 'enabled') = 'boolean'
     and jsonb_typeof(p_settings -> 'days') = 'array'
     and jsonb_array_length(p_settings -> 'days') <= 6
     and not exists (
       select 1 from jsonb_array_elements(p_settings -> 'days') d
       where jsonb_typeof(d) <> 'number' or d::text !~ '^-?\d+$' or d::text::integer not between -30 and 365
     )
     and (select count(distinct d) = count(*) from jsonb_array_elements(p_settings -> 'days') d);
$$;

alter table public.organization_settings
  add constraint organization_settings_payment_reminders_chk check (private.valid_reminder_settings(payment_reminders));

alter table public.contacts add column send_reminders boolean not null default true;

create table public.payment_reminders (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null,
  document_id uuid not null,
  -- Days from the due date (negative = before) this reminder was for.
  offset_days integer not null,
  outbox_id uuid,
  queued_at timestamptz not null default now(),
  unique (id, organization_id),
  unique (document_id, offset_days),
  foreign key (document_id, organization_id) references public.documents (id, organization_id) on delete cascade
);

alter table public.payment_reminders enable row level security;
create policy payment_reminders_select on public.payment_reminders for select to authenticated
  using (organization_id in (select private.user_org_ids()));
revoke insert, update, delete, truncate on public.payment_reminders from authenticated, anon;

-- Contacts: whether the customer gets payment reminders.
create or replace function public.save_contact(
  p_organization_id uuid,
  p_contact_id uuid,
  p_contact jsonb,
  p_persons jsonb default '[]',
  p_addresses jsonb default '[]'
)
returns public.contacts
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_contact public.contacts;
  v_base text;
  v_currency text;
begin
  perform private.require_permission(p_organization_id, 'contacts.records.manage');
  select base_currency into v_base from public.organizations where id = p_organization_id;
  v_currency := coalesce(nullif(trim(p_contact ->> 'currency_code'), ''), v_base);
  if not exists (select 1 from public.currencies where code = v_currency) then
    raise exception 'Unknown currency %', v_currency using errcode = 'LF005';
  end if;

  if p_contact_id is null then
    insert into public.contacts (organization_id, display_name, currency_code)
    values (p_organization_id, coalesce(nullif(trim(p_contact ->> 'display_name'), ''), '?'), v_currency)
    returning * into v_contact;
  else
    select * into v_contact from public.contacts where id = p_contact_id and organization_id = p_organization_id for update;
    if not found then
      raise exception 'Contact not found' using errcode = 'LF005';
    end if;
    if v_contact.currency_code <> v_currency and exists (
      select 1 from public.documents where contact_id = v_contact.id and status <> 'draft'
    ) then
      raise exception 'The currency can''t change once the contact has documents' using errcode = 'LF004';
    end if;
  end if;

  update public.contacts set
    display_name = trim(p_contact ->> 'display_name'),
    company_name = nullif(trim(p_contact ->> 'company_name'), ''),
    entity_type = coalesce(p_contact ->> 'entity_type', 'corporation'),
    is_customer = coalesce((p_contact ->> 'is_customer')::boolean, true),
    is_vendor = coalesce((p_contact ->> 'is_vendor')::boolean, false),
    tin = nullif(trim(p_contact ->> 'tin'), ''),
    tin_branch_code = nullif(trim(p_contact ->> 'tin_branch_code'), ''),
    vat_status = coalesce(p_contact ->> 'vat_status', 'unknown'),
    currency_code = v_currency,
    email = nullif(lower(trim(p_contact ->> 'email')), ''),
    phone = nullif(trim(p_contact ->> 'phone'), ''),
    website = nullif(trim(p_contact ->> 'website'), ''),
    payment_terms_id = nullif(p_contact ->> 'payment_terms_id', '')::uuid,
    credit_limit = nullif(p_contact ->> 'credit_limit', '')::numeric,
    is_withholding_agent = coalesce((p_contact ->> 'is_withholding_agent')::boolean, false),
    send_reminders = coalesce((p_contact ->> 'send_reminders')::boolean, true),
    default_sales_withholding_code_id = nullif(p_contact ->> 'default_sales_withholding_code_id', '')::uuid,
    default_purchase_withholding_code_id = nullif(p_contact ->> 'default_purchase_withholding_code_id', '')::uuid,
    notes = nullif(trim(p_contact ->> 'notes'), ''),
    is_active = coalesce((p_contact ->> 'is_active')::boolean, true)
  where id = v_contact.id
  returning * into v_contact;

  delete from public.contact_persons where contact_id = v_contact.id;
  insert into public.contact_persons (organization_id, contact_id, name, email, phone, position, is_primary)
  select p_organization_id, v_contact.id, trim(x.name), nullif(lower(trim(x.email)), ''), nullif(trim(x.phone), ''),
         nullif(trim(x.position), ''), coalesce(x.is_primary, false)
  from jsonb_to_recordset(coalesce(p_persons, '[]')) as x (name text, email text, phone text, position text, is_primary boolean)
  where nullif(trim(x.name), '') is not null;

  delete from public.contact_addresses where contact_id = v_contact.id;
  insert into public.contact_addresses (organization_id, contact_id, kind, line1, city, province, postal_code, is_default)
  select p_organization_id, v_contact.id, x.kind, coalesce(x.line1, ''), coalesce(x.city, ''), coalesce(x.province, ''),
         coalesce(x.postal_code, ''), coalesce(x.is_default, false)
  from jsonb_to_recordset(coalesce(p_addresses, '[]')) as x (kind text, line1 text, city text, province text, postal_code text, is_default boolean);

  return v_contact;
end;
$$;

-- The scheduled job (service role only): queues the reminders due today in every organization
-- that has them on. A reminder whose day was missed (the job didn't run) is still sent up to 3
-- days late; when several are due for one invoice, only the latest goes. Returns how many.
create function public.queue_payment_reminders()
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_count integer := 0;
  r record;
  v_outbox uuid;
begin
  for r in
    with candidates as (
      select d.id as document_id, d.organization_id, lower(trim(c.email)) as email, x.offset_days,
             row_number() over (partition by d.id order by x.offset_days desc) as rn
      from public.documents d
      join public.contacts c on c.id = d.contact_id
      join public.organization_settings s on s.organization_id = d.organization_id
      cross join lateral (select value::text::integer as offset_days from jsonb_array_elements(s.payment_reminders -> 'days')) x
      where (s.payment_reminders ->> 'enabled')::boolean
        and d.document_type = 'invoice' and d.status in ('open', 'partially_paid') and d.balance_due > 0
        and not d.is_opening and d.due_date is not null
        and c.send_reminders and nullif(trim(c.email), '') is not null
        and d.due_date + x.offset_days between private.org_today(d.organization_id) - 3 and private.org_today(d.organization_id)
        and not exists (select 1 from public.payment_reminders p where p.document_id = d.id and p.offset_days = x.offset_days)
    )
    select * from candidates where rn = 1
  loop
    insert into public.email_outbox (organization_id, document_id, kind, to_addresses)
    values (r.organization_id, r.document_id, 'reminder', array[r.email])
    returning id into v_outbox;
    insert into public.payment_reminders (organization_id, document_id, offset_days, outbox_id)
    values (r.organization_id, r.document_id, r.offset_days, v_outbox);
    v_count := v_count + 1;
  end loop;
  return v_count;
end;
$$;

revoke execute on function public.queue_payment_reminders() from public, anon, authenticated;
grant execute on function public.queue_payment_reminders() to service_role;
