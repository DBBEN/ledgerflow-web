-- Phase 8: point of sale (ROADMAP Phase 8, product owner note 2026-10-29).
--
--   * Registers (tills): a warehouse the goods leave from, the cash drawer's money account and
--     an optional card account. Payment options at the till: cash, card, and the organization's
--     active payment methods (GCash, Maya, bank; their deposit accounts, QR codes shown on screen).
--   * Sessions: a cashier opens a register with a counted float and closes it with a cash count.
--     Expected cash = float + cash sales of the session; a difference posts a journal against
--     Cash Over and Short.
--   * pos_sale: one call per sale. It posts a sales receipt (walk-in or a chosen customer) at the
--     items' selling prices, from the register's warehouse (stock and COGS follow, Phase 7), paid
--     into the account of the payment option, and records the cash tendered and change.
--     Approvals don't apply to till sales.
--   * Cashier: a system role that can use the till and nothing else; items get a barcode.
--   * Out of scope (ARCHITECTURE §10, Q3): BIR permit-to-use, Z-readings, e-receipts.

-- ---------------------------------------------------------------------------
-- Permissions and the cashier role
-- ---------------------------------------------------------------------------
insert into public.permissions (key, module, description) values
  ('pos.sales.create', 'pos', 'Open and close till sessions and sell at the point of sale'),
  ('pos.registers.manage', 'pos', 'Set up point-of-sale registers')
on conflict (key) do nothing;

alter table public.roles drop constraint roles_system_key_check;
alter table public.roles add constraint roles_system_key_check
  check (system_key in ('admin', 'accountant', 'staff', 'read_only', 'cashier'));
alter table public.system_role_permissions drop constraint system_role_permissions_system_key_check;
alter table public.system_role_permissions add constraint system_role_permissions_system_key_check
  check (system_key in ('admin', 'accountant', 'staff', 'read_only', 'cashier'));

insert into public.system_role_permissions (system_key, permission_key) values
  ('admin', 'pos.sales.create'), ('admin', 'pos.registers.manage'),
  ('accountant', 'pos.sales.create'), ('accountant', 'pos.registers.manage'),
  ('staff', 'pos.sales.create'),
  ('cashier', 'pos.sales.create')
on conflict do nothing;

insert into public.roles (organization_id, name, system_key, description)
select id, 'Cashier', 'cashier', 'Sells at the point of sale; no access to the books' from public.organizations
on conflict do nothing;

create function private.create_cashier_role()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public.roles (organization_id, name, system_key, description)
  values (new.id, 'Cashier', 'cashier', 'Sells at the point of sale; no access to the books');
  return new;
end;
$$;
create trigger organizations_cashier_role after insert on public.organizations
  for each row execute function private.create_cashier_role();

select private.sync_system_role_permissions(id) from public.organizations;

-- ---------------------------------------------------------------------------
-- Cash Over and Short (in every chart from now on, added to existing ones)
-- ---------------------------------------------------------------------------
insert into public.coa_template_accounts
  (coa_template_id, code, name, account_type, account_subtype, system_key, allow_manual_posting, requires_feature)
select t.id, '6250', 'Cash Over and Short', 'expense', 'expense', 'cash_over_short', true, null
from public.coa_templates t where t.key = 'ph_standard_sme'
on conflict do nothing;

do $$
declare
  r record;
  v_code text;
begin
  for r in
    select o.id from public.organizations o
    where not exists (select 1 from public.accounts a where a.organization_id = o.id and a.system_key = 'cash_over_short')
  loop
    v_code := '6250';
    if exists (select 1 from public.accounts where organization_id = r.id and code = v_code) then
      v_code := private.next_account_code(r.id, 6250);
    end if;
    insert into public.accounts (organization_id, code, name, account_type, account_subtype, system_key, allow_manual_posting)
    values (r.id, v_code, 'Cash Over and Short', 'expense', 'expense', 'cash_over_short', true);
  end loop;
end;
$$;

-- ---------------------------------------------------------------------------
-- Items: a barcode (scanned at the till; SKU also matches)
-- ---------------------------------------------------------------------------
alter table public.items add column barcode text check (barcode is null or length(trim(barcode)) between 1 and 64);
create unique index items_org_barcode_idx on public.items (organization_id, barcode) where barcode is not null;

-- ---------------------------------------------------------------------------
-- Registers and sessions
-- ---------------------------------------------------------------------------
create table public.pos_registers (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations (id) on delete cascade,
  name text not null check (length(trim(name)) > 0),
  warehouse_id uuid not null,
  cash_account_id uuid not null,
  card_account_id uuid,
  receipt_footer text check (length(receipt_footer) <= 500),
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  created_by uuid default auth.uid(),
  updated_at timestamptz not null default now(),
  updated_by uuid,
  unique (id, organization_id),
  foreign key (warehouse_id, organization_id) references public.warehouses (id, organization_id),
  foreign key (cash_account_id, organization_id) references public.accounts (id, organization_id),
  foreign key (card_account_id, organization_id) references public.accounts (id, organization_id)
);
create unique index pos_registers_name_idx on public.pos_registers (organization_id, lower(name));
create trigger pos_registers_set_updated before update on public.pos_registers
  for each row execute function private.set_updated();

create table public.pos_sessions (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null,
  register_id uuid not null,
  status text not null default 'open' check (status in ('open', 'closed')),
  opened_by uuid not null default auth.uid(),
  opened_at timestamptz not null default now(),
  opening_float numeric(19, 4) not null default 0 check (opening_float >= 0),
  closed_by uuid,
  closed_at timestamptz,
  expected_cash numeric(19, 4),
  counted_cash numeric(19, 4) check (counted_cash is null or counted_cash >= 0),
  difference numeric(19, 4),
  over_short_document_id uuid,
  closing_notes text,
  unique (id, organization_id),
  foreign key (register_id, organization_id) references public.pos_registers (id, organization_id),
  foreign key (over_short_document_id, organization_id) references public.documents (id, organization_id),
  check ((status = 'open') = (closed_at is null))
);
create unique index pos_sessions_open_idx on public.pos_sessions (register_id) where status = 'open';
create index pos_sessions_register_idx on public.pos_sessions (register_id, opened_at desc);

alter table public.documents
  add column pos_session_id uuid,
  add column pos_tendered numeric(19, 4),
  add column pos_change numeric(19, 4),
  add constraint documents_pos_session_fk foreign key (pos_session_id, organization_id) references public.pos_sessions (id, organization_id);
create index documents_pos_session_idx on public.documents (pos_session_id) where pos_session_id is not null;

alter table public.pos_registers enable row level security;
alter table public.pos_sessions enable row level security;
create policy pos_registers_select on public.pos_registers for select to authenticated
  using (organization_id in (select private.user_org_ids()));
create policy pos_sessions_select on public.pos_sessions for select to authenticated
  using (organization_id in (select private.user_org_ids()));
revoke insert, update, delete, truncate on public.pos_registers, public.pos_sessions from authenticated;
select private.enable_audit('public.pos_registers');
select private.enable_audit('public.pos_sessions');

--   p_register: { name, warehouse_id, cash_account_id, card_account_id, receipt_footer, is_active }
create function public.save_pos_register(p_organization_id uuid, p_register_id uuid, p_register jsonb)
returns public.pos_registers
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_reg public.pos_registers;
  v_wh uuid := nullif(p_register ->> 'warehouse_id', '')::uuid;
  v_cash public.accounts;
  v_card uuid := nullif(p_register ->> 'card_account_id', '')::uuid;
begin
  perform private.require_permission(p_organization_id, 'pos.registers.manage');
  if nullif(trim(p_register ->> 'name'), '') is null then
    raise exception 'Enter a name for the register' using errcode = 'LF005';
  end if;
  if exists (select 1 from public.pos_registers where organization_id = p_organization_id
             and lower(name) = lower(trim(p_register ->> 'name')) and id is distinct from p_register_id) then
    raise exception 'There is already a register named %', trim(p_register ->> 'name') using errcode = 'LF005';
  end if;
  if not exists (select 1 from public.warehouses where id = v_wh and organization_id = p_organization_id and is_active) then
    raise exception 'Choose the warehouse the register sells from' using errcode = 'LF005';
  end if;
  v_cash := private.require_money_account(p_organization_id, nullif(p_register ->> 'cash_account_id', '')::uuid);
  if v_cash.account_subtype <> 'cash' then
    raise exception 'The cash drawer must be a cash account' using errcode = 'LF005';
  end if;
  if v_card is not null then
    perform private.require_money_account(p_organization_id, v_card);
  end if;
  if p_register_id is null then
    insert into public.pos_registers (organization_id, name, warehouse_id, cash_account_id)
    values (p_organization_id, trim(p_register ->> 'name'), v_wh, v_cash.id)
    returning * into v_reg;
  else
    select * into v_reg from public.pos_registers where id = p_register_id and organization_id = p_organization_id for update;
    if not found then
      raise exception 'Register not found' using errcode = 'LF005';
    end if;
    if not coalesce((p_register ->> 'is_active')::boolean, true)
       and exists (select 1 from public.pos_sessions where register_id = v_reg.id and status = 'open') then
      raise exception 'Close the open session before archiving the register' using errcode = 'LF005';
    end if;
  end if;
  update public.pos_registers set
    name = trim(p_register ->> 'name'),
    warehouse_id = v_wh,
    cash_account_id = v_cash.id,
    card_account_id = v_card,
    receipt_footer = nullif(trim(p_register ->> 'receipt_footer'), ''),
    is_active = coalesce((p_register ->> 'is_active')::boolean, true)
  where id = v_reg.id
  returning * into v_reg;
  return v_reg;
end;
$$;

create function public.open_pos_session(p_register_id uuid, p_opening_float numeric)
returns public.pos_sessions
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_reg public.pos_registers;
  v_session public.pos_sessions;
begin
  select * into v_reg from public.pos_registers where id = p_register_id;
  if not found or not private.is_member(v_reg.organization_id) then
    raise exception 'Register not found' using errcode = 'LF005';
  end if;
  perform private.require_permission(v_reg.organization_id, 'pos.sales.create');
  if not v_reg.is_active then
    raise exception 'This register is archived' using errcode = 'LF005';
  end if;
  if coalesce(p_opening_float, -1) < 0 then
    raise exception 'Count the cash in the drawer (zero or more)' using errcode = 'LF005';
  end if;
  if exists (select 1 from public.pos_sessions where register_id = v_reg.id and status = 'open') then
    raise exception 'This register is already open' using errcode = 'LF004';
  end if;
  insert into public.pos_sessions (organization_id, register_id, opening_float, opened_by)
  values (v_reg.organization_id, v_reg.id, round(p_opening_float, 2), (select auth.uid()))
  returning * into v_session;
  return v_session;
end;
$$;

-- The open session the current user may sell on: their own, or any for register managers.
create function private.require_pos_session(p_session_id uuid)
returns public.pos_sessions
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_session public.pos_sessions;
begin
  select * into v_session from public.pos_sessions where id = p_session_id for update;
  if not found or not private.is_member(v_session.organization_id) then
    raise exception 'Session not found' using errcode = 'LF005';
  end if;
  perform private.require_permission(v_session.organization_id, 'pos.sales.create');
  if v_session.status <> 'open' then
    raise exception 'This session is closed; open the register again' using errcode = 'LF004';
  end if;
  if v_session.opened_by <> (select auth.uid()) and not private.has_permission(v_session.organization_id, 'pos.registers.manage') then
    raise exception 'This register was opened by someone else' using errcode = '42501';
  end if;
  return v_session;
end;
$$;

-- Cash the session should hold: the float plus cash sales not voided.
create function private.pos_expected_cash(p_session public.pos_sessions)
returns numeric
language sql
stable
security definer
set search_path = ''
as $$
  select p_session.opening_float + coalesce(sum(d.total), 0)
  from public.documents d join public.pos_registers r on r.id = p_session.register_id
  where d.pos_session_id = p_session.id and d.status <> 'void' and d.cash_account_id = r.cash_account_id;
$$;

-- ---------------------------------------------------------------------------
-- A sale
--   p_sale: { contact_id, notes, lines: [{ item_id, quantity, discount_rate }],
--             payment: { option: cash | card | <payment method id>, tendered, reference } }
-- ---------------------------------------------------------------------------
create function public.pos_sale(p_session_id uuid, p_sale jsonb)
returns public.documents
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_session public.pos_sessions;
  v_reg public.pos_registers;
  v_org public.organizations;
  v_settings public.organization_settings;
  v_doc public.documents;
  v_contact uuid := nullif(p_sale ->> 'contact_id', '')::uuid;
  v_option text := coalesce(nullif(p_sale #>> '{payment,option}', ''), 'cash');
  v_tendered numeric := nullif(p_sale #>> '{payment,tendered}', '')::numeric;
  v_account uuid;
  v_method_name text;
  v_is_vat boolean;
  r record;
begin
  v_session := private.require_pos_session(p_session_id);
  select * into v_reg from public.pos_registers where id = v_session.register_id;
  select * into v_org from public.organizations where id = v_session.organization_id;
  select * into v_settings from public.organization_settings where organization_id = v_org.id;

  if v_contact is not null then
    perform private.require_customer(v_org.id, v_contact);
  end if;
  if jsonb_typeof(p_sale -> 'lines') is distinct from 'array' or jsonb_array_length(p_sale -> 'lines') = 0 then
    raise exception 'Add at least one item' using errcode = 'LF005';
  end if;

  -- Payment option → the money account it lands in.
  if v_option = 'cash' then
    v_account := v_reg.cash_account_id;
    v_method_name := 'Cash';
  elsif v_option = 'card' then
    if v_reg.card_account_id is null then
      raise exception 'This register does not take cards' using errcode = 'LF005';
    end if;
    v_account := v_reg.card_account_id;
    v_method_name := 'Card';
  else
    select pm.deposit_account_id, pm.name into v_account, v_method_name from public.payment_methods pm
    where pm.id::text = v_option and pm.organization_id = v_org.id and pm.is_active;
    if v_account is null then
      raise exception 'Choose how the customer pays' using errcode = 'LF005';
    end if;
  end if;

  v_is_vat := exists (select 1 from public.tax_profiles where organization_id = v_org.id and branch_id is null
                      and registration_type = 'vat_registered'
                      and effective_during @> (now() at time zone v_org.timezone)::date);
  for r in
    select e.ord, x.quantity, x.discount_rate, i.id as item_id, i.name, i.is_active, i.can_sell, i.show_in_pos,
           i.sales_price, i.sales_tax_code_id
    from jsonb_array_elements(p_sale -> 'lines') with ordinality as e (value, ord)
    cross join lateral jsonb_to_record(e.value) as x (item_id uuid, quantity numeric, discount_rate numeric)
    left join public.items i on i.id = x.item_id and i.organization_id = v_org.id
  loop
    if r.item_id is null or not r.is_active or not r.can_sell or not r.show_in_pos then
      raise exception 'Line %: this item is not sold at the point of sale', r.ord using errcode = 'LF005';
    end if;
    if r.sales_price is null then
      raise exception '% has no selling price', r.name using errcode = 'LF005';
    end if;
    if v_is_vat and r.sales_tax_code_id is null then
      raise exception 'Set the sales tax of % before selling it at the till', r.name using errcode = 'LF005';
    end if;
    if coalesce(r.quantity, 0) <= 0 then
      raise exception 'Line %: quantity must be more than zero', r.ord using errcode = 'LF005';
    end if;
    if coalesce(r.discount_rate, 0) < 0 or coalesce(r.discount_rate, 0) >= 1 then
      raise exception 'Line %: discount must be between 0%% and 100%%', r.ord using errcode = 'LF005';
    end if;
  end loop;

  insert into public.documents
    (organization_id, document_type, status, document_date, contact_id, branch_id, currency_code, exchange_rate,
     cash_account_id, payment_method, reference, notes, prices_include_tax, pos_session_id)
  select v_org.id, 'sales_receipt', 'draft', (now() at time zone v_org.timezone)::date, v_contact, b.id, v_org.base_currency, 1,
         v_account, v_method_name, nullif(trim(p_sale #>> '{payment,reference}'), ''), nullif(trim(p_sale ->> 'notes'), ''),
         v_is_vat and coalesce(v_settings.prices_include_tax_default, false), v_session.id
  from (select 1) x left join public.branches b on b.organization_id = v_org.id and b.is_head_office
  returning * into v_doc;

  insert into public.document_lines
    (organization_id, document_id, line_no, item_id, description, quantity, unit_price, discount_rate, account_id, tax_code_id, warehouse_id)
  select v_org.id, v_doc.id, e.ord, i.id, coalesce(i.description, i.name), x.quantity, i.sales_price, coalesce(x.discount_rate, 0),
         coalesce(i.sales_account_id, private.system_account(v_org.id, 'sales')), case when v_is_vat then i.sales_tax_code_id end,
         v_reg.warehouse_id
  from jsonb_array_elements(p_sale -> 'lines') with ordinality as e (value, ord)
  cross join lateral jsonb_to_record(e.value) as x (item_id uuid, quantity numeric, discount_rate numeric)
  join public.items i on i.id = x.item_id;

  v_doc := private.calculate_document(v_doc.id);
  if v_option = 'cash' then
    if v_tendered is null or v_tendered < v_doc.total then
      raise exception 'Cash received (%) is less than the total (%)', coalesce(v_tendered, 0), v_doc.total using errcode = 'LF005';
    end if;
  else
    v_tendered := v_doc.total;
  end if;
  update public.documents set pos_tendered = round(v_tendered, 2), pos_change = round(v_tendered - total, 2) where id = v_doc.id;

  -- Till sales post at once; approvals are for documents raised in the back office.
  perform set_config('ledgerflow.approving', v_doc.id::text, true);
  v_doc := private.post_sales_document(v_doc.id);
  perform set_config('ledgerflow.approving', '', true);
  return v_doc;
end;
$$;

-- Closing: count the drawer; a difference posts a journal against Cash Over and Short.
create function public.close_pos_session(p_session_id uuid, p_counted_cash numeric, p_notes text default null)
returns public.pos_sessions
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_session public.pos_sessions;
  v_reg public.pos_registers;
  v_org public.organizations;
  v_expected numeric;
  v_diff numeric;
  v_doc public.documents;
  v_entry uuid;
  v_n integer := 0;
  v_date date;
  v_over_short uuid;
begin
  v_session := private.require_pos_session(p_session_id);
  if coalesce(p_counted_cash, -1) < 0 then
    raise exception 'Count the cash in the drawer (zero or more)' using errcode = 'LF005';
  end if;
  select * into v_reg from public.pos_registers where id = v_session.register_id;
  select * into v_org from public.organizations where id = v_session.organization_id;
  v_expected := private.pos_expected_cash(v_session);
  v_diff := round(p_counted_cash, 2) - v_expected;
  v_date := (now() at time zone v_org.timezone)::date;

  if v_diff <> 0 then
    v_over_short := private.system_account(v_org.id, 'cash_over_short');
    insert into public.documents (organization_id, document_type, status, document_date, currency_code, branch_id, reference, notes)
    select v_org.id, 'journal', 'draft', v_date, v_org.base_currency, b.id, v_reg.name || ' cash count',
           case when v_diff > 0 then 'Cash over' else 'Cash short' end || ' at closing'
    from (select 1) x left join public.branches b on b.organization_id = v_org.id and b.is_head_office
    returning * into v_doc;
    insert into public.document_lines (organization_id, document_id, line_no, account_id, description, debit, credit)
    values (v_org.id, v_doc.id, 1, v_reg.cash_account_id, v_doc.notes, greatest(v_diff, 0), greatest(-v_diff, 0)),
           (v_org.id, v_doc.id, 2, v_over_short, v_doc.notes, greatest(-v_diff, 0), greatest(v_diff, 0));
    update public.documents
    set status = 'posted', number = private.next_document_number(organization_id, 'journal'),
        posted_at = now(), posted_by = (select auth.uid())
    where id = v_doc.id
    returning * into v_doc;
    v_entry := private.new_entry(v_doc, 'original', v_date, v_doc.reference);
    v_n := private.add_line(v_entry, v_org.id, v_n, v_reg.cash_account_id, v_diff, v_doc.notes);
    v_n := private.add_line(v_entry, v_org.id, v_n, v_over_short, -v_diff, v_doc.notes);
    update public.documents set current_entry_id = v_entry where id = v_doc.id;
  end if;

  update public.pos_sessions set
    status = 'closed', closed_at = now(), closed_by = (select auth.uid()),
    expected_cash = v_expected, counted_cash = round(p_counted_cash, 2), difference = v_diff,
    over_short_document_id = v_doc.id, closing_notes = nullif(trim(p_notes), '')
  where id = v_session.id
  returning * into v_session;
  return v_session;
end;
$$;

-- Totals of a session by payment option, for the till and the closing screen (RLS applies).
create function public.pos_session_summary(p_session_id uuid)
returns table (payment_method text, sales integer, total numeric)
language sql
stable
security invoker
set search_path = ''
as $$
  select coalesce(d.payment_method, 'Other'), count(*)::integer, coalesce(sum(d.total), 0)
  from public.documents d
  where d.pos_session_id = p_session_id and d.status <> 'void'
  group by 1
  order by 3 desc;
$$;

revoke execute on function
  public.save_pos_register(uuid, uuid, jsonb), public.open_pos_session(uuid, numeric), public.pos_sale(uuid, jsonb),
  public.close_pos_session(uuid, numeric, text), public.pos_session_summary(uuid)
from public, anon;
grant execute on function
  public.save_pos_register(uuid, uuid, jsonb), public.open_pos_session(uuid, numeric), public.pos_sale(uuid, jsonb),
  public.close_pos_session(uuid, numeric, text), public.pos_session_summary(uuid)
to authenticated;

-- save_item keeps the barcode (p_item.barcode).
create or replace function public.save_item(p_organization_id uuid, p_item_id uuid, p_item jsonb, p_process_ids jsonb default '[]')
returns public.items
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_item public.items;
  v_type public.item_type := coalesce(p_item ->> 'item_type', 'service')::public.item_type;
  v_sell boolean := coalesce((p_item ->> 'can_sell')::boolean, true);
  v_purchase boolean := coalesce((p_item ->> 'can_purchase')::boolean, false);
  v_make boolean := coalesce((p_item ->> 'can_make')::boolean, false);
  v_sales_account uuid := case when v_sell then nullif(p_item ->> 'sales_account_id', '')::uuid end;
  v_purchase_account uuid := case when v_purchase then nullif(p_item ->> 'purchase_account_id', '')::uuid end;
  v_vendor uuid := case when v_purchase then nullif(p_item ->> 'preferred_vendor_id', '')::uuid end;
begin
  perform private.require_permission(p_organization_id, 'items.records.manage');
  if not (v_sell or v_purchase or v_make) then
    raise exception 'Choose what the item is for: sell, purchase or make' using errcode = 'LF005';
  end if;
  if v_type = 'service' and v_make then
    v_type := 'non_inventory';
  end if;
  perform private.require_item_account(p_organization_id, v_sales_account, array['income']::public.account_type[], 'income');
  if v_type <> 'inventory' then
    perform private.require_item_account(p_organization_id, v_purchase_account, array['expense', 'asset']::public.account_type[], 'expense or asset');
  end if;
  if v_vendor is not null and not exists (select 1 from public.contacts where id = v_vendor and organization_id = p_organization_id and is_vendor) then
    raise exception 'The preferred vendor must be a vendor' using errcode = 'LF005';
  end if;
  if p_item_id is not null then
    select * into v_item from public.items where id = p_item_id and organization_id = p_organization_id for update;
    if not found then
      raise exception 'Item not found' using errcode = 'LF005';
    end if;
    if v_item.item_type = 'inventory' and v_type <> 'inventory' and to_regclass('public.stock_movements') is not null
       and private.item_has_stock_movements(p_item_id) then
      raise exception 'This item already has stock movements; it stays tracked' using errcode = 'LF005';
    end if;
  else
    insert into public.items (organization_id, name, can_sell, can_purchase, can_make)
    values (p_organization_id, coalesce(nullif(trim(p_item ->> 'name'), ''), '?'), v_sell, v_purchase, v_make)
    returning * into v_item;
  end if;

  update public.items set
    name = trim(p_item ->> 'name'),
    sku = nullif(trim(p_item ->> 'sku'), ''),
    barcode = nullif(trim(p_item ->> 'barcode'), ''),
    item_type = v_type,
    unit = nullif(trim(p_item ->> 'unit'), ''),
    image_path = nullif(p_item ->> 'image_path', ''),
    can_sell = v_sell,
    can_purchase = v_purchase,
    can_make = v_make,
    show_in_pos = v_sell and coalesce((p_item ->> 'show_in_pos')::boolean, false),
    description = case when v_sell then nullif(trim(p_item ->> 'description'), '') end,
    sales_price = case when v_sell then nullif(p_item ->> 'sales_price', '')::numeric end,
    sales_account_id = v_sales_account,
    sales_tax_code_id = case when v_sell then nullif(p_item ->> 'sales_tax_code_id', '')::uuid end,
    purchase_description = case when v_purchase then nullif(trim(p_item ->> 'purchase_description'), '') end,
    purchase_price = case when v_purchase then nullif(p_item ->> 'purchase_price', '')::numeric end,
    purchase_account_id = case when v_type = 'inventory' then null else v_purchase_account end,
    purchase_tax_code_id = case when v_purchase then nullif(p_item ->> 'purchase_tax_code_id', '')::uuid end,
    preferred_vendor_id = v_vendor,
    inventory_account_id = case when v_type = 'inventory' then coalesce(inventory_account_id, private.system_account(p_organization_id, 'inventory_asset')) end,
    cogs_account_id = case when v_type = 'inventory' then coalesce(cogs_account_id, private.system_account(p_organization_id, 'cogs')) end
  where id = v_item.id
  returning * into v_item;

  delete from public.item_processes where item_id = v_item.id;
  if v_make then
    insert into public.item_processes (organization_id, item_id, process_id)
    select p_organization_id, v_item.id, p.id
    from public.processes p
    where p.organization_id = p_organization_id
      and p.id in (select (jsonb_array_elements_text(coalesce(p_process_ids, '[]')))::uuid);
  end if;
  return v_item;
end;
$$;
