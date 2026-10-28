-- Sales documents: the Phase 2 columns of documents / document_lines (ADR-0003), AR
-- open-item tagging on journal lines (ADR-0008), document relations, allocations,
-- withholding certificates (BIR 2307 received) and the email log.

-- ---------------------------------------------------------------------------
-- documents / document_lines / journal_lines: Phase 2 columns
-- ---------------------------------------------------------------------------

alter table public.documents
  add column contact_id uuid,
  add column due_date date,
  add column expiry_date date,
  add column payment_terms_id uuid,
  add column prices_include_tax boolean not null default false,
  add column cash_account_id uuid,
  add column payment_method text,
  add column subtotal numeric(19, 4) not null default 0,
  add column discount_total numeric(19, 4) not null default 0,
  add column vatable_amount numeric(19, 4) not null default 0,
  add column vat_exempt_amount numeric(19, 4) not null default 0,
  add column zero_rated_amount numeric(19, 4) not null default 0,
  add column tax_total numeric(19, 4) not null default 0,
  add column withholding_total numeric(19, 4) not null default 0,
  add column percentage_tax_total numeric(19, 4) not null default 0,
  add column balance_due numeric(19, 4) not null default 0,
  add column contact_snapshot jsonb,
  add column terms_text text,
  add column sent_at timestamptz,
  add constraint documents_contact_fk foreign key (contact_id, organization_id) references public.contacts (id, organization_id),
  add constraint documents_payment_terms_fk foreign key (payment_terms_id, organization_id) references public.payment_terms (id, organization_id),
  add constraint documents_cash_account_fk foreign key (cash_account_id, organization_id) references public.accounts (id, organization_id),
  add constraint documents_sales_contact_chk check (
    document_type not in ('quote', 'invoice', 'credit_note', 'customer_payment', 'customer_refund') or contact_id is not null
  );
create index documents_contact_idx on public.documents (contact_id, organization_id);

alter table public.document_lines
  add column item_id uuid,
  add column quantity numeric(19, 6),
  add column unit_price numeric(19, 4),
  add column discount_rate numeric(9, 6) not null default 0 check (discount_rate >= 0 and discount_rate < 1),
  add column line_amount numeric(19, 4) not null default 0,
  add column vat_treatment public.vat_treatment,
  add column tax_rate numeric(9, 6) not null default 0,
  add column net_amount numeric(19, 4) not null default 0,
  add column tax_amount numeric(19, 4) not null default 0,
  add column gross_amount numeric(19, 4) not null default 0,
  add column withholding_code_id uuid,
  add column withholding_rate numeric(9, 6) not null default 0,
  add column withholding_amount numeric(19, 4) not null default 0,
  add constraint document_lines_item_fk foreign key (item_id, organization_id) references public.items (id, organization_id),
  add constraint document_lines_withholding_fk foreign key (withholding_code_id, organization_id) references public.tax_codes (id, organization_id),
  add constraint document_lines_quantity_chk check (quantity is null or quantity > 0),
  add constraint document_lines_price_chk check (unit_price is null or unit_price >= 0);

alter table public.journal_lines
  add column contact_id uuid,
  add column open_item_document_id uuid,
  add constraint journal_lines_contact_fk foreign key (contact_id, organization_id) references public.contacts (id, organization_id),
  add constraint journal_lines_open_item_fk foreign key (open_item_document_id, organization_id) references public.documents (id, organization_id);
create index journal_lines_open_item_idx on public.journal_lines (open_item_document_id, organization_id) where open_item_document_id is not null;
create index journal_lines_contact_idx on public.journal_lines (contact_id, organization_id) where contact_id is not null;

-- Reversals must carry the subledger tags too, or reversing a payment would not reopen the
-- invoice it settled.
create or replace function private.reverse_entry(p_entry_id uuid)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_entry public.journal_entries;
  v_reversal uuid;
begin
  select * into v_entry from public.journal_entries where id = p_entry_id;
  if v_entry.reversed_by_entry_id is not null then
    raise exception 'Journal entry % is already reversed', p_entry_id using errcode = 'LF004';
  end if;

  insert into public.journal_entries
    (organization_id, document_id, entry_kind, entry_date, currency_code, exchange_rate, reverses_entry_id, memo)
  values (v_entry.organization_id, v_entry.document_id, 'reversal', v_entry.entry_date, v_entry.currency_code,
          v_entry.exchange_rate, v_entry.id, v_entry.memo)
  returning id into v_reversal;

  insert into public.journal_lines
    (organization_id, journal_entry_id, line_no, account_id, debit, credit, fc_debit, fc_credit, description,
     tax_code_id, branch_id, contact_id, open_item_document_id)
  select organization_id, v_reversal, line_no, account_id, credit, debit, fc_credit, fc_debit, description,
         tax_code_id, branch_id, contact_id, open_item_document_id
  from public.journal_lines where journal_entry_id = v_entry.id;

  update public.journal_entries set reversed_by_entry_id = v_reversal where id = v_entry.id;
  return v_reversal;
end;
$$;

-- Payments, credit notes and refunds track open credit in balance_due; settlement updates of a
-- document in a locked period touch only these cache columns.
create or replace function private.enforce_lock_date_document()
returns trigger
language plpgsql
set search_path = ''
as $$
declare
  v_lock date;
  v_org uuid := coalesce(new.organization_id, old.organization_id);
  v_changed text[];
begin
  select lock_date into v_lock from public.organizations where id = v_org;
  if v_lock is null then
    return coalesce(new, old);
  end if;

  if tg_op = 'INSERT' and new.document_date <= v_lock then
    raise exception 'Transactions dated on or before the lock date (%) cannot be created or changed', v_lock
      using errcode = 'LF001';
  end if;

  if tg_op = 'UPDATE' and old.status = 'draft' and new.status = 'draft' and new.document_date > v_lock then
    return new;
  end if;
  if tg_op = 'DELETE' and old.status = 'draft' then
    return old;
  end if;

  if tg_op = 'UPDATE' and (old.document_date <= v_lock or new.document_date <= v_lock) then
    v_changed := private.changed_columns(to_jsonb(old), to_jsonb(new));
    if not (v_changed <@ array['status', 'balance_due', 'sent_at', 'updated_at', 'updated_by']
            and new.status in ('open', 'partially_paid', 'paid', 'closed', 'posted', 'accepted', 'declined')) then
      raise exception 'Transactions dated on or before the lock date (%) cannot be created or changed', v_lock
        using errcode = 'LF001';
    end if;
  end if;

  if tg_op = 'DELETE' and old.document_date <= v_lock then
    raise exception 'Transactions dated on or before the lock date (%) cannot be created or changed', v_lock
      using errcode = 'LF001';
  end if;

  return coalesce(new, old);
end;
$$;

-- ---------------------------------------------------------------------------
-- Document relations, allocations
-- ---------------------------------------------------------------------------

create table public.document_relations (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null,
  from_document_id uuid not null,
  to_document_id uuid not null,
  relation text not null check (relation in ('converted_to', 'credit_for', 'copied_from', 'recurring_instance')),
  created_at timestamptz not null default now(),
  unique (id, organization_id),
  unique (from_document_id, to_document_id, relation),
  foreign key (from_document_id, organization_id) references public.documents (id, organization_id) on delete cascade,
  foreign key (to_document_id, organization_id) references public.documents (id, organization_id) on delete cascade
);

-- One row per settlement: a payment, credit note or unapplied payment (source) settling an
-- invoice (target), or a credit refunded (source = credit, target = refund).
create table public.allocations (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null,
  source_document_id uuid not null,
  target_document_id uuid not null,
  allocation_date date not null,
  amount numeric(19, 4) not null check (amount > 0),
  withholding_amount numeric(19, 4) not null default 0 check (withholding_amount >= 0 and withholding_amount <= amount),
  withholding_code_id uuid,
  journal_entry_id uuid not null,
  created_at timestamptz not null default now(),
  created_by uuid default auth.uid(),
  reversed_at timestamptz,
  unique (id, organization_id),
  foreign key (source_document_id, organization_id) references public.documents (id, organization_id),
  foreign key (target_document_id, organization_id) references public.documents (id, organization_id),
  foreign key (withholding_code_id, organization_id) references public.tax_codes (id, organization_id),
  foreign key (journal_entry_id, organization_id) references public.journal_entries (id, organization_id),
  check (source_document_id <> target_document_id)
);
create index allocations_source_idx on public.allocations (source_document_id) where reversed_at is null;
create index allocations_target_idx on public.allocations (target_document_id) where reversed_at is null;

-- ---------------------------------------------------------------------------
-- Withholding certificates (BIR 2307 received from customers). Lines are created when a
-- payment records creditable withholding; the certificate is marked received later.
-- ---------------------------------------------------------------------------

create table public.withholding_certificates (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations (id) on delete cascade,
  direction text not null default 'received' check (direction in ('received', 'issued')),
  form_code text not null default '2307',
  contact_id uuid not null,
  period_from date not null,
  period_to date not null,
  status text not null default 'expected' check (status in ('expected', 'received')),
  certificate_no text,
  received_date date,
  notes text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  updated_by uuid,
  unique (id, organization_id),
  unique (organization_id, direction, contact_id, period_from),
  foreign key (contact_id, organization_id) references public.contacts (id, organization_id),
  check (period_to >= period_from),
  check (status = 'expected' or received_date is not null)
);

create table public.withholding_certificate_lines (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null,
  certificate_id uuid not null,
  allocation_id uuid not null unique,
  tax_code_id uuid not null,
  income_payment numeric(19, 4) not null,
  tax_withheld numeric(19, 4) not null,
  unique (id, organization_id),
  foreign key (certificate_id, organization_id) references public.withholding_certificates (id, organization_id) on delete cascade,
  foreign key (allocation_id, organization_id) references public.allocations (id, organization_id),
  foreign key (tax_code_id, organization_id) references public.tax_codes (id, organization_id)
);

create trigger withholding_certificates_set_updated before update on public.withholding_certificates
  for each row execute function private.set_updated();

-- ---------------------------------------------------------------------------
-- Email log
-- ---------------------------------------------------------------------------

create table public.email_messages (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations (id) on delete cascade,
  document_id uuid,
  to_addresses text[] not null,
  subject text not null,
  provider text not null,
  provider_message_id text,
  status text not null check (status in ('sent', 'failed', 'logged')),
  error text,
  sent_by uuid default auth.uid(),
  created_at timestamptz not null default now(),
  unique (id, organization_id),
  foreign key (document_id, organization_id) references public.documents (id, organization_id) on delete cascade
);
create index email_messages_document_idx on public.email_messages (document_id) where document_id is not null;

-- ---------------------------------------------------------------------------
-- RLS
-- ---------------------------------------------------------------------------

alter table public.document_relations enable row level security;
alter table public.allocations enable row level security;
alter table public.withholding_certificates enable row level security;
alter table public.withholding_certificate_lines enable row level security;
alter table public.email_messages enable row level security;

create policy document_relations_select on public.document_relations for select to authenticated
  using (organization_id in (select private.user_org_ids()));
create policy allocations_select on public.allocations for select to authenticated
  using (organization_id in (select private.user_org_ids()));
create policy withholding_certificates_select on public.withholding_certificates for select to authenticated
  using (organization_id in (select private.user_org_ids()));
-- Marking a certificate received (number, date, notes) is a direct update.
create policy withholding_certificates_update on public.withholding_certificates for update to authenticated
  using (organization_id in (select private.user_org_ids_with('sales.documents.post')))
  with check (organization_id in (select private.user_org_ids_with('sales.documents.post')));
create policy withholding_certificate_lines_select on public.withholding_certificate_lines for select to authenticated
  using (organization_id in (select private.user_org_ids()));
create policy email_messages_select on public.email_messages for select to authenticated
  using (organization_id in (select private.user_org_ids()));
create policy email_messages_insert on public.email_messages for insert to authenticated
  with check (organization_id in (select private.user_org_ids_with('sales.documents.post')));

revoke insert, update, delete, truncate on public.document_relations, public.allocations,
  public.withholding_certificate_lines from authenticated;
revoke insert, delete, truncate on public.withholding_certificates from authenticated;
revoke update, delete, truncate on public.email_messages from authenticated;

-- Only the receipt details of a certificate may change through the API.
create function private.withholding_certificates_guard()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if (to_jsonb(new) - array['status', 'certificate_no', 'received_date', 'notes', 'updated_at', 'updated_by'])
     <> (to_jsonb(old) - array['status', 'certificate_no', 'received_date', 'notes', 'updated_at', 'updated_by'])
     and (select auth.uid()) is not null and current_user = 'authenticated' then
    raise exception 'Only the receipt details of a certificate can be changed' using errcode = 'LF005';
  end if;
  return new;
end;
$$;

create trigger withholding_certificates_guard before update on public.withholding_certificates
  for each row execute function private.withholding_certificates_guard();

select private.enable_audit('public.allocations');
select private.enable_audit('public.withholding_certificates');
