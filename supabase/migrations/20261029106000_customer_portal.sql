-- Customer portal and online payments (Phase 6, ADR-0016). A customer opens a private link
-- (token, stored hashed) to see their invoices, download PDFs and pay online through a
-- payment gateway. The portal has no sign-in: Next.js server routes pass the token to the
-- portal_* functions below, which are granted to service_role only and check the token
-- themselves (anon still executes nothing). A paid gateway event records a customer payment
-- through save_customer_payment, acting as the member who turned online payments on.

alter table public.organization_settings
  add column online_payments jsonb not null default '{"enabled": false}';

create table public.customer_portal_links (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations (id) on delete cascade,
  contact_id uuid not null,
  token_hash text not null unique,
  created_at timestamptz not null default now(),
  created_by uuid default auth.uid(),
  revoked_at timestamptz,
  last_viewed_at timestamptz,
  unique (id, organization_id),
  foreign key (contact_id, organization_id) references public.contacts (id, organization_id) on delete cascade
);
create unique index customer_portal_links_active_idx on public.customer_portal_links (contact_id) where revoked_at is null;

create table public.payment_intents (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations (id) on delete cascade,
  contact_id uuid not null,
  document_id uuid not null,
  amount numeric(19, 4) not null check (amount > 0),
  currency_code text not null references public.currencies (code),
  provider text not null,
  provider_reference text,
  checkout_url text,
  status text not null default 'pending' check (status in ('pending', 'paid', 'failed', 'cancelled')),
  -- The customer payment recorded for it; null while pending, or when recording failed (error).
  payment_document_id uuid,
  error text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  updated_by uuid,
  paid_at timestamptz,
  unique (id, organization_id),
  unique (provider, provider_reference),
  foreign key (contact_id, organization_id) references public.contacts (id, organization_id),
  foreign key (document_id, organization_id) references public.documents (id, organization_id),
  foreign key (payment_document_id, organization_id) references public.documents (id, organization_id)
);
create index payment_intents_org_idx on public.payment_intents (organization_id, created_at desc);

create trigger payment_intents_set_updated before update on public.payment_intents
  for each row execute function private.set_updated();

alter table public.customer_portal_links enable row level security;
alter table public.payment_intents enable row level security;
create policy customer_portal_links_select on public.customer_portal_links for select to authenticated
  using (organization_id in (select private.user_org_ids()));
create policy payment_intents_select on public.payment_intents for select to authenticated
  using (organization_id in (select private.user_org_ids()));
revoke insert, update, delete, truncate on public.customer_portal_links, public.payment_intents from authenticated, anon;
select private.enable_audit('public.customer_portal_links');
select private.enable_audit('public.payment_intents');

-- ---------------------------------------------------------------------------
-- Staff: portal links and online payment settings
-- ---------------------------------------------------------------------------

-- Creates a customer's portal link (revoking the previous one) and returns its token, shown once.
create function public.create_portal_link(p_contact_id uuid)
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_contact public.contacts;
  v_token text := replace(gen_random_uuid()::text || gen_random_uuid()::text, '-', '');
begin
  select * into v_contact from public.contacts where id = p_contact_id;
  if not found or not private.is_member(v_contact.organization_id) or not v_contact.is_customer then
    raise exception 'Customer not found' using errcode = 'LF005';
  end if;
  perform private.require_permission(v_contact.organization_id, 'sales.documents.post');
  update public.customer_portal_links set revoked_at = now() where contact_id = p_contact_id and revoked_at is null;
  insert into public.customer_portal_links (organization_id, contact_id, token_hash)
  values (v_contact.organization_id, p_contact_id, private.hash_token(v_token));
  return v_token;
end;
$$;

create function public.revoke_portal_link(p_contact_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_contact public.contacts;
begin
  select * into v_contact from public.contacts where id = p_contact_id;
  if not found or not private.is_member(v_contact.organization_id) then
    raise exception 'Customer not found' using errcode = 'LF005';
  end if;
  perform private.require_permission(v_contact.organization_id, 'sales.documents.post');
  update public.customer_portal_links set revoked_at = now() where contact_id = p_contact_id and revoked_at is null;
end;
$$;

-- p_settings: { enabled, provider, account_id }. Payments are recorded into account_id (a cash,
-- bank or e-wallet account, or Undeposited Funds) as the member who saves the settings.
create function public.save_online_payment_settings(p_organization_id uuid, p_settings jsonb)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_enabled boolean := coalesce((p_settings ->> 'enabled')::boolean, false);
  v_provider text := nullif(trim(p_settings ->> 'provider'), '');
  v_account uuid := nullif(p_settings ->> 'account_id', '')::uuid;
  v_value jsonb;
begin
  perform private.require_permission(p_organization_id, 'settings.organization.manage');
  if v_enabled then
    perform private.require_permission(p_organization_id, 'sales.documents.post');
    if v_provider is null or v_provider !~ '^[a-z][a-z0-9_]{1,30}$' then
      raise exception 'Choose a payment provider' using errcode = 'LF005';
    end if;
    perform private.require_cash_account(p_organization_id, v_account);
  end if;
  v_value := jsonb_build_object('enabled', v_enabled, 'provider', v_provider, 'account_id', v_account,
                                'run_as', (select auth.uid()));
  update public.organization_settings set online_payments = v_value where organization_id = p_organization_id;
  return v_value;
end;
$$;

-- ---------------------------------------------------------------------------
-- Portal (service role only; every function checks the token)
-- ---------------------------------------------------------------------------

create function private.portal_link(p_token text)
returns public.customer_portal_links
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_link public.customer_portal_links;
begin
  select * into v_link from public.customer_portal_links
  where token_hash = private.hash_token(coalesce(p_token, '')) and revoked_at is null;
  if not found then
    raise exception 'This link is no longer valid' using errcode = 'LF005';
  end if;
  return v_link;
end;
$$;

-- What the portal page shows: the organization, the customer, open invoices and credits, the
-- latest paid invoices, and whether online payment is available.
create function public.portal_summary(p_token text)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_link public.customer_portal_links := private.portal_link(p_token);
  v_settings jsonb;
begin
  update public.customer_portal_links set last_viewed_at = now() where id = v_link.id;
  select online_payments into v_settings from public.organization_settings where organization_id = v_link.organization_id;
  return jsonb_build_object(
    'organization', (
      select jsonb_build_object('name', coalesce(p.registered_name, o.name), 'email', null)
      from public.organizations o
      left join lateral public.tax_profile_on(o.id, private.org_today(o.id), null) p on true
      where o.id = v_link.organization_id
    ),
    'customer', (select jsonb_build_object('name', display_name, 'currency', currency_code) from public.contacts where id = v_link.contact_id),
    'online_payments', coalesce((v_settings ->> 'enabled')::boolean, false),
    'provider', v_settings ->> 'provider',
    'documents', coalesce((
      select jsonb_agg(jsonb_build_object(
        'id', d.id, 'type', d.document_type, 'number', d.number, 'date', d.document_date, 'due_date', d.due_date,
        'status', d.status, 'currency', d.currency_code, 'total', d.total, 'balance', d.balance_due)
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

-- The organization of a document the link may show (a posted invoice or credit note of its
-- customer), for rendering its PDF; raises otherwise.
create function public.portal_document(p_token text, p_document_id uuid)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_link public.customer_portal_links := private.portal_link(p_token);
  v_doc public.documents;
begin
  select * into v_doc from public.documents where id = p_document_id;
  if not found or v_doc.contact_id <> v_link.contact_id or v_doc.document_type not in ('invoice', 'credit_note')
     or v_doc.status in ('draft', 'void') then
    raise exception 'Document not found' using errcode = 'LF005';
  end if;
  return v_doc.organization_id;
end;
$$;

-- Starts paying an invoice's open balance online: a pending intent for the gateway.
create function public.portal_start_payment(p_token text, p_document_id uuid)
returns public.payment_intents
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_link public.customer_portal_links := private.portal_link(p_token);
  v_settings jsonb;
  v_doc public.documents;
  v_intent public.payment_intents;
begin
  select online_payments into v_settings from public.organization_settings where organization_id = v_link.organization_id;
  if not coalesce((v_settings ->> 'enabled')::boolean, false) then
    raise exception 'Online payment is not available' using errcode = 'LF004';
  end if;
  select * into v_doc from public.documents where id = p_document_id for update;
  if not found or v_doc.contact_id <> v_link.contact_id or v_doc.document_type <> 'invoice'
     or v_doc.status not in ('open', 'partially_paid') or v_doc.balance_due <= 0 then
    raise exception 'This invoice has nothing to pay' using errcode = 'LF004';
  end if;
  insert into public.payment_intents (organization_id, contact_id, document_id, amount, currency_code, provider)
  values (v_link.organization_id, v_link.contact_id, v_doc.id, v_doc.balance_due, v_doc.currency_code, v_settings ->> 'provider')
  returning * into v_intent;
  return v_intent;
end;
$$;

-- The gateway's checkout session for an intent.
create function public.attach_payment_checkout(p_intent_id uuid, p_reference text, p_checkout_url text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  update public.payment_intents set provider_reference = p_reference, checkout_url = p_checkout_url
  where id = p_intent_id and status = 'pending' and provider_reference is null;
  if not found then
    raise exception 'Payment not found' using errcode = 'LF005';
  end if;
end;
$$;

-- The intent the test checkout page shows, checked against the link it was started from.
create function public.portal_payment_intent(p_token text, p_intent_id uuid)
returns public.payment_intents
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_link public.customer_portal_links := private.portal_link(p_token);
  v_intent public.payment_intents;
begin
  select * into v_intent from public.payment_intents where id = p_intent_id and contact_id = v_link.contact_id;
  if not found then
    raise exception 'Payment not found' using errcode = 'LF005';
  end if;
  return v_intent;
end;
$$;

-- A gateway event (from its verified webhook, or the test gateway). Paid: records a customer
-- payment of the amount into the settings' account, as the settings' member, applied to the
-- invoice (any excess stays as the customer's credit). Repeats of an event change nothing.
-- If recording fails (closed period, missing rate, lost permission) the intent is kept as paid
-- with the error, for someone to record by hand.
create function public.record_gateway_payment(p_provider text, p_reference text, p_status text, p_amount numeric)
returns public.payment_intents
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_intent public.payment_intents;
  v_settings jsonb;
  v_claims text;
  v_doc public.documents;
  v_payment public.documents;
  v_apply numeric;
  v_message text;
begin
  select * into v_intent from public.payment_intents where provider = p_provider and provider_reference = p_reference for update;
  if not found then
    raise exception 'Payment % % not found', p_provider, p_reference using errcode = 'LF005';
  end if;
  if v_intent.status <> 'pending' then
    return v_intent;
  end if;
  if p_status in ('failed', 'cancelled') then
    update public.payment_intents set status = p_status where id = v_intent.id returning * into v_intent;
    return v_intent;
  end if;
  if p_status <> 'paid' then
    raise exception 'Unknown payment status %', p_status using errcode = 'LF005';
  end if;
  if p_amount is distinct from v_intent.amount then
    update public.payment_intents set status = 'paid', paid_at = now(),
      error = format('Paid %s but %s was expected; record it by hand', p_amount, v_intent.amount)
    where id = v_intent.id returning * into v_intent;
    return v_intent;
  end if;

  select online_payments into v_settings from public.organization_settings where organization_id = v_intent.organization_id;
  begin
    v_claims := private.act_as(nullif(v_settings ->> 'run_as', '')::uuid);
    select * into v_doc from public.documents where id = v_intent.document_id;
    v_apply := least(v_intent.amount, greatest(private.open_balance(v_doc.id), 0));
    v_payment := public.save_customer_payment(v_intent.organization_id, null,
      jsonb_build_object('contact_id', v_intent.contact_id, 'document_date', private.org_today(v_intent.organization_id),
                         'cash_account_id', v_settings ->> 'account_id', 'amount', v_intent.amount,
                         'reference', v_intent.provider || ' ' || p_reference, 'payment_method', 'Online payment'),
      case when v_apply > 0 then jsonb_build_array(jsonb_build_object('target_document_id', v_doc.id, 'amount', v_apply)) else '[]'::jsonb end);
    perform private.restore_claims(v_claims);
    update public.payment_intents set status = 'paid', paid_at = now(), payment_document_id = v_payment.id, error = null
    where id = v_intent.id returning * into v_intent;
  exception when others then
    get stacked diagnostics v_message = message_text;
    update public.payment_intents set status = 'paid', paid_at = now(), error = v_message
    where id = v_intent.id returning * into v_intent;
  end;
  return v_intent;
end;
$$;

revoke execute on function
  public.create_portal_link(uuid),
  public.revoke_portal_link(uuid),
  public.save_online_payment_settings(uuid, jsonb),
  public.portal_summary(text),
  public.portal_document(text, uuid),
  public.portal_start_payment(text, uuid),
  public.attach_payment_checkout(uuid, text, text),
  public.portal_payment_intent(text, uuid),
  public.record_gateway_payment(text, text, text, numeric)
from public, anon;
revoke execute on function
  public.portal_summary(text),
  public.portal_document(text, uuid),
  public.portal_start_payment(text, uuid),
  public.attach_payment_checkout(uuid, text, text),
  public.portal_payment_intent(text, uuid),
  public.record_gateway_payment(text, text, text, numeric)
from authenticated;
grant execute on function
  public.create_portal_link(uuid),
  public.revoke_portal_link(uuid),
  public.save_online_payment_settings(uuid, jsonb)
to authenticated;
grant execute on function
  public.portal_summary(text),
  public.portal_document(text, uuid),
  public.portal_start_payment(text, uuid),
  public.attach_payment_checkout(uuid, text, text),
  public.portal_payment_intent(text, uuid),
  public.record_gateway_payment(text, text, text, numeric)
to service_role;
