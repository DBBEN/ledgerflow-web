-- Payment methods and customer-reported payments (Phase 6 follow-up, ADR-0017). Replaces the
-- online payment gateway: the portal's Pay shows the organization's accepted payment methods
-- (bank and e-wallet details, QR codes, instructions); the customer reports a payment they made
-- (amount, date, reference, screenshot) and staff confirm it, which records the customer
-- payment, or decline it. Files live in the private attachments bucket under
-- <organization_id>/payment-methods/... (QR codes) and <organization_id>/payment-reports/...
-- (proofs). As before, the portal calls service_role-only functions that check the link token.

-- ---------------------------------------------------------------------------
-- Remove the gateway (ADR-0016's payment part)
-- ---------------------------------------------------------------------------

drop function public.portal_start_payment(text, uuid);
drop function public.attach_payment_checkout(uuid, text, text);
drop function public.portal_payment_intent(text, uuid);
drop function public.record_gateway_payment(text, text, text, numeric);
drop function public.save_online_payment_settings(uuid, jsonb);
drop table public.payment_intents;
alter table public.organization_settings drop column online_payments;

-- ---------------------------------------------------------------------------
-- Tables
-- ---------------------------------------------------------------------------

create table public.payment_methods (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations (id) on delete cascade,
  kind text not null check (kind in ('bank', 'e_wallet', 'qr', 'other')),
  name text not null check (length(trim(name)) between 1 and 80),
  account_name text,
  account_number text,
  instructions text check (length(instructions) <= 1000),
  -- Storage path of a QR code image (attachments bucket).
  qr_path text,
  -- Where confirmed payments by this method are recorded (a money account).
  deposit_account_id uuid not null,
  is_active boolean not null default true,
  sort_order integer not null default 0,
  created_at timestamptz not null default now(),
  created_by uuid default auth.uid(),
  updated_at timestamptz not null default now(),
  updated_by uuid,
  unique (id, organization_id),
  foreign key (deposit_account_id, organization_id) references public.accounts (id, organization_id),
  check (qr_path is null or qr_path like organization_id::text || '/payment-methods/%')
);

create table public.payment_reports (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations (id) on delete cascade,
  contact_id uuid not null,
  document_id uuid not null,
  payment_method_id uuid,
  amount numeric(19, 4) not null check (amount > 0),
  currency_code text not null references public.currencies (code),
  paid_on date not null,
  reference text check (length(reference) <= 100),
  note text check (length(note) <= 1000),
  proof_path text,
  status text not null default 'pending' check (status in ('pending', 'confirmed', 'declined')),
  payment_document_id uuid,
  reviewed_at timestamptz,
  reviewed_by uuid,
  decline_reason text,
  created_at timestamptz not null default now(),
  unique (id, organization_id),
  foreign key (contact_id, organization_id) references public.contacts (id, organization_id),
  foreign key (document_id, organization_id) references public.documents (id, organization_id) on delete cascade,
  foreign key (payment_method_id, organization_id) references public.payment_methods (id, organization_id) on delete set null (payment_method_id),
  foreign key (payment_document_id, organization_id) references public.documents (id, organization_id),
  check (proof_path is null or proof_path like organization_id::text || '/payment-reports/%'),
  check ((status = 'confirmed') = (payment_document_id is not null))
);
create index payment_reports_pending_idx on public.payment_reports (organization_id, created_at) where status = 'pending';
create index payment_reports_document_idx on public.payment_reports (document_id);

create trigger payment_methods_set_updated before update on public.payment_methods
  for each row execute function private.set_updated();

alter table public.payment_methods enable row level security;
alter table public.payment_reports enable row level security;
create policy payment_methods_select on public.payment_methods for select to authenticated
  using (organization_id in (select private.user_org_ids()));
create policy payment_reports_select on public.payment_reports for select to authenticated
  using (organization_id in (select private.user_org_ids()));
revoke insert, update, delete, truncate on public.payment_methods, public.payment_reports from authenticated, anon;
select private.enable_audit('public.payment_methods');
select private.enable_audit('public.payment_reports');

-- ---------------------------------------------------------------------------
-- Staff: payment methods
--   p_method: { kind, name, account_name, account_number, instructions, deposit_account_id,
--               qr_path (or null to remove), is_active, sort_order }
-- ---------------------------------------------------------------------------

create function public.save_payment_method(p_organization_id uuid, p_method_id uuid, p_method jsonb)
returns public.payment_methods
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_method public.payment_methods;
  v_kind text := p_method ->> 'kind';
  v_account uuid := nullif(p_method ->> 'deposit_account_id', '')::uuid;
  v_qr text := nullif(p_method ->> 'qr_path', '');
begin
  perform private.require_permission(p_organization_id, 'settings.organization.manage');
  if v_kind is null or v_kind not in ('bank', 'e_wallet', 'qr', 'other') then
    raise exception 'Choose the kind of payment method' using errcode = 'LF005';
  end if;
  if nullif(trim(p_method ->> 'name'), '') is null then
    raise exception 'Enter a name, e.g. BPI Savings or GCash' using errcode = 'LF005';
  end if;
  perform private.require_cash_account(p_organization_id, v_account);
  if v_qr is not null and v_qr not like p_organization_id::text || '/payment-methods/%' then
    raise exception 'The QR image must be uploaded for this organization' using errcode = 'LF005';
  end if;

  if p_method_id is null then
    insert into public.payment_methods (organization_id, kind, name, deposit_account_id)
    values (p_organization_id, v_kind, trim(p_method ->> 'name'), v_account)
    returning * into v_method;
  else
    select * into v_method from public.payment_methods where id = p_method_id and organization_id = p_organization_id for update;
    if not found then
      raise exception 'Payment method not found' using errcode = 'LF005';
    end if;
  end if;

  update public.payment_methods set
    kind = v_kind,
    name = trim(p_method ->> 'name'),
    account_name = nullif(trim(p_method ->> 'account_name'), ''),
    account_number = nullif(trim(p_method ->> 'account_number'), ''),
    instructions = nullif(trim(p_method ->> 'instructions'), ''),
    deposit_account_id = v_account,
    qr_path = v_qr,
    is_active = coalesce((p_method ->> 'is_active')::boolean, true),
    sort_order = coalesce(nullif(p_method ->> 'sort_order', '')::integer, 0)
  where id = v_method.id
  returning * into v_method;
  return v_method;
end;
$$;

-- A method no report refers to can be deleted; otherwise turn it off.
create function public.delete_payment_method(p_method_id uuid)
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_method public.payment_methods;
begin
  select * into v_method from public.payment_methods where id = p_method_id for update;
  if not found or not private.is_member(v_method.organization_id) then
    raise exception 'Payment method not found' using errcode = 'LF005';
  end if;
  perform private.require_permission(v_method.organization_id, 'settings.organization.manage');
  if exists (select 1 from public.payment_reports where payment_method_id = p_method_id) then
    raise exception 'Customers reported payments by this method; turn it off instead' using errcode = 'LF004';
  end if;
  delete from public.payment_methods where id = p_method_id;
  return v_method.qr_path;
end;
$$;

-- ---------------------------------------------------------------------------
-- Staff: confirm or decline a reported payment
--   p_header: { document_date (default the date paid), cash_account_id (default the method's
--               deposit account), exchange_rate (foreign currency; default the recorded rate) }
-- ---------------------------------------------------------------------------

create function public.confirm_payment_report(p_report_id uuid, p_header jsonb default '{}')
returns public.payment_reports
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_report public.payment_reports;
  v_method public.payment_methods;
  v_apply numeric;
  v_payment public.documents;
begin
  select * into v_report from public.payment_reports where id = p_report_id for update;
  if not found or not private.is_member(v_report.organization_id) then
    raise exception 'Reported payment not found' using errcode = 'LF005';
  end if;
  perform private.require_permission(v_report.organization_id, 'sales.documents.post');
  if v_report.status <> 'pending' then
    raise exception 'This report is already %', v_report.status using errcode = 'LF004';
  end if;
  select * into v_method from public.payment_methods where id = v_report.payment_method_id;
  v_apply := least(v_report.amount, greatest(private.open_balance(v_report.document_id), 0));

  v_payment := public.save_customer_payment(v_report.organization_id, null,
    jsonb_build_object(
      'contact_id', v_report.contact_id,
      'document_date', coalesce(nullif(p_header ->> 'document_date', ''), v_report.paid_on::text),
      'cash_account_id', coalesce(nullif(p_header ->> 'cash_account_id', ''), v_method.deposit_account_id::text),
      'exchange_rate', p_header ->> 'exchange_rate',
      'amount', v_report.amount,
      'reference', v_report.reference,
      'payment_method', coalesce(v_method.name, 'Reported by customer'),
      'notes', nullif(concat_ws(E'\n', 'Reported by the customer on ' || to_char(v_report.created_at, 'YYYY-MM-DD'), v_report.note), '')),
    case when v_apply > 0
      then jsonb_build_array(jsonb_build_object('target_document_id', v_report.document_id, 'amount', v_apply))
      else '[]'::jsonb end);

  update public.payment_reports set status = 'confirmed', payment_document_id = v_payment.id,
    reviewed_at = now(), reviewed_by = (select auth.uid())
  where id = v_report.id returning * into v_report;
  return v_report;
end;
$$;

create function public.decline_payment_report(p_report_id uuid, p_reason text)
returns public.payment_reports
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_report public.payment_reports;
begin
  select * into v_report from public.payment_reports where id = p_report_id for update;
  if not found or not private.is_member(v_report.organization_id) then
    raise exception 'Reported payment not found' using errcode = 'LF005';
  end if;
  perform private.require_permission(v_report.organization_id, 'sales.documents.post');
  if v_report.status <> 'pending' then
    raise exception 'This report is already %', v_report.status using errcode = 'LF004';
  end if;
  if nullif(trim(p_reason), '') is null then
    raise exception 'Say why, e.g. no payment received' using errcode = 'LF005';
  end if;
  update public.payment_reports set status = 'declined', decline_reason = trim(p_reason),
    reviewed_at = now(), reviewed_by = (select auth.uid())
  where id = v_report.id returning * into v_report;
  return v_report;
end;
$$;

-- ---------------------------------------------------------------------------
-- Portal (service role only; every function checks the token)
-- ---------------------------------------------------------------------------

create or replace function public.portal_summary(p_token text)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_link public.customer_portal_links := private.portal_link(p_token);
begin
  update public.customer_portal_links set last_viewed_at = now() where id = v_link.id;
  return jsonb_build_object(
    'organization', (
      select jsonb_build_object('name', coalesce(p.registered_name, o.name))
      from public.organizations o
      left join lateral public.tax_profile_on(o.id, private.org_today(o.id), null) p on true
      where o.id = v_link.organization_id
    ),
    'customer', (select jsonb_build_object('name', display_name, 'currency', currency_code) from public.contacts where id = v_link.contact_id),
    'payment_methods', coalesce((
      select jsonb_agg(jsonb_build_object('id', m.id, 'kind', m.kind, 'name', m.name, 'account_name', m.account_name,
                                          'account_number', m.account_number, 'instructions', m.instructions,
                                          'has_qr', m.qr_path is not null)
                       order by m.sort_order, m.name)
      from public.payment_methods m where m.organization_id = v_link.organization_id and m.is_active
    ), '[]'),
    'documents', coalesce((
      select jsonb_agg(jsonb_build_object(
        'id', d.id, 'type', d.document_type, 'number', d.number, 'date', d.document_date, 'due_date', d.due_date,
        'status', d.status, 'currency', d.currency_code, 'total', d.total, 'balance', d.balance_due,
        'reported', (select coalesce(sum(r.amount), 0) from public.payment_reports r where r.document_id = d.id and r.status = 'pending'))
        order by (d.status in ('paid', 'closed')), d.document_date desc)
      from (
        select * from public.documents
        where contact_id = v_link.contact_id and document_type in ('invoice', 'credit_note')
          and status in ('open', 'partially_paid')
        union all
        (select * from public.documents
         where contact_id = v_link.contact_id and document_type = 'invoice' and status = 'paid'
         order by document_date desc limit 10)
      ) d
    ), '[]')
  );
end;
$$;

-- The QR image of an active payment method of the link's organization.
create function public.portal_payment_method_qr(p_token text, p_method_id uuid)
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_link public.customer_portal_links := private.portal_link(p_token);
  v_path text;
begin
  select qr_path into v_path from public.payment_methods
  where id = p_method_id and organization_id = v_link.organization_id and is_active and qr_path is not null;
  if v_path is null then
    raise exception 'Not found' using errcode = 'LF005';
  end if;
  return v_path;
end;
$$;

-- The customer reports a payment they made on one of their open invoices.
--   p_report: { amount, paid_on, payment_method_id, reference, note, proof_path }
create function public.portal_report_payment(p_token text, p_document_id uuid, p_report jsonb)
returns public.payment_reports
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_link public.customer_portal_links := private.portal_link(p_token);
  v_doc public.documents;
  v_amount numeric := nullif(p_report ->> 'amount', '')::numeric;
  v_paid date := nullif(p_report ->> 'paid_on', '')::date;
  v_method uuid := nullif(p_report ->> 'payment_method_id', '')::uuid;
  v_proof text := nullif(p_report ->> 'proof_path', '');
  v_report public.payment_reports;
begin
  select * into v_doc from public.documents where id = p_document_id;
  if not found or v_doc.contact_id <> v_link.contact_id or v_doc.document_type <> 'invoice'
     or v_doc.status not in ('open', 'partially_paid') then
    raise exception 'This invoice has nothing to pay' using errcode = 'LF004';
  end if;
  if v_amount is null or v_amount <= 0 or v_amount <> round(v_amount, 2) or v_amount > v_doc.balance_due then
    raise exception 'Enter the amount you paid, up to the balance of %', v_doc.balance_due using errcode = 'LF005';
  end if;
  if v_paid is null or v_paid > private.org_today(v_link.organization_id) or v_paid < v_doc.document_date then
    raise exception 'Enter the date you paid' using errcode = 'LF005';
  end if;
  if v_method is not null and not exists (
    select 1 from public.payment_methods where id = v_method and organization_id = v_link.organization_id and is_active
  ) then
    raise exception 'Choose how you paid' using errcode = 'LF005';
  end if;
  if v_proof is not null and v_proof not like v_link.organization_id::text || '/payment-reports/%' then
    raise exception 'The screenshot was not uploaded' using errcode = 'LF005';
  end if;
  if (select count(*) from public.payment_reports where document_id = v_doc.id and status = 'pending') >= 5 then
    raise exception 'Payments reported for this invoice are still being checked' using errcode = 'LF004';
  end if;

  insert into public.payment_reports
    (organization_id, contact_id, document_id, payment_method_id, amount, currency_code, paid_on, reference, note, proof_path)
  values (v_link.organization_id, v_link.contact_id, v_doc.id, v_method, v_amount, v_doc.currency_code, v_paid,
          nullif(trim(p_report ->> 'reference'), ''), nullif(trim(p_report ->> 'note'), ''), v_proof)
  returning * into v_report;
  return v_report;
end;
$$;

-- What the link's organization is (for the server to place an uploaded proof).
create function public.portal_organization(p_token text)
returns uuid
language sql
security definer
set search_path = ''
as $$
  select (private.portal_link(p_token)).organization_id;
$$;

revoke execute on function
  public.save_payment_method(uuid, uuid, jsonb),
  public.delete_payment_method(uuid),
  public.confirm_payment_report(uuid, jsonb),
  public.decline_payment_report(uuid, text),
  public.portal_payment_method_qr(text, uuid),
  public.portal_report_payment(text, uuid, jsonb),
  public.portal_organization(text)
from public, anon;
revoke execute on function
  public.portal_payment_method_qr(text, uuid),
  public.portal_report_payment(text, uuid, jsonb),
  public.portal_organization(text)
from authenticated;
grant execute on function
  public.save_payment_method(uuid, uuid, jsonb),
  public.delete_payment_method(uuid),
  public.confirm_payment_report(uuid, jsonb),
  public.decline_payment_report(uuid, text)
to authenticated;
grant execute on function
  public.portal_payment_method_qr(text, uuid),
  public.portal_report_payment(text, uuid, jsonb),
  public.portal_organization(text)
to service_role;
