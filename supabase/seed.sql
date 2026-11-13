-- Demo data for local development (`supabase db reset`). Never run against production.
--
-- Two demo organizations so both tax paths can be shown:
--   bayani-trading  Bayani Trading Corp.   VAT-registered, withholding on
--   lakbay-design   Lakbay Design Studio   non-VAT, 3% percentage tax
--
-- Demo users (all share the password below, local only):
--   owner@ledgerflow.test       Admin of both orgs (shows the org switcher)
--   accountant@ledgerflow.test  Accountant at Bayani Trading
--   staff@ledgerflow.test       Staff at Bayani Trading
--   viewer@ledgerflow.test      Read-only at Lakbay Design
--   cashier@ledgerflow.test     Cashier at Bayani Trading (point of sale only)
-- Password: LedgerFlow-demo-2026
--
-- Inventory (Bayani Trading): Main warehouse and Quezon City store, wireless earbuds and PLA
-- filament in stock, a van and two 3D printers, processes, the custom drone frame's BOM, one
-- completed production order and one planned.
--
-- Customer portal (local only): http://localhost:3000/portal/demo-sari-sari-hub-portal shows
-- Sari-Sari Hub's invoices of Bayani Trading, where payments can be reported.

create function pg_temp.seed_user(p_id uuid, p_email text, p_name text) returns void language sql as $$
  insert into auth.users (
    instance_id, id, aud, role, email, encrypted_password, email_confirmed_at,
    raw_app_meta_data, raw_user_meta_data, created_at, updated_at,
    confirmation_token, recovery_token, email_change, email_change_token_new
  ) values (
    '00000000-0000-0000-0000-000000000000', p_id, 'authenticated', 'authenticated', p_email,
    extensions.crypt('LedgerFlow-demo-2026', extensions.gen_salt('bf')), now(),
    '{"provider": "email", "providers": ["email"]}', jsonb_build_object('full_name', p_name), now(), now(),
    '', '', '', ''
  );
  insert into auth.identities (id, user_id, provider_id, identity_data, provider, last_sign_in_at, created_at, updated_at)
  values (gen_random_uuid(), p_id, p_id::text,
          jsonb_build_object('sub', p_id::text, 'email', p_email, 'email_verified', true),
          'email', now(), now(), now());
$$;

create function pg_temp.act_as(p_user uuid) returns void language sql as $$
  select set_config('request.jwt.claims', json_build_object('sub', p_user, 'role', 'authenticated')::text, true);
$$;

create function pg_temp.acct(p_org uuid, p_code text) returns uuid language sql as $$
  select id from public.accounts where organization_id = p_org and code = p_code;
$$;

create function pg_temp.line(p_org uuid, p_code text, p_debit text, p_credit text, p_description text default null)
returns jsonb language sql as $$
  select jsonb_build_object('account_id', pg_temp.acct(p_org, p_code), 'debit', p_debit, 'credit', p_credit,
                            'description', p_description);
$$;

do $$
declare
  v_owner uuid := '11111111-1111-4111-8111-111111111111';
  v_accountant uuid := '22222222-2222-4222-8222-222222222222';
  v_staff uuid := '33333333-3333-4333-8333-333333333333';
  v_viewer uuid := '44444444-4444-4444-8444-444444444444';
  v_cashier uuid := '55555555-5555-4555-8555-555555555555';
  v_vat uuid;
  v_nonvat uuid;
begin
  perform pg_temp.seed_user(v_owner, 'owner@ledgerflow.test', 'Andrea Reyes');
  perform pg_temp.seed_user(v_accountant, 'accountant@ledgerflow.test', 'Paolo Mendoza');
  perform pg_temp.seed_user(v_staff, 'staff@ledgerflow.test', 'Jessa Villanueva');
  perform pg_temp.seed_user(v_viewer, 'viewer@ledgerflow.test', 'Carlo Bautista');
  perform pg_temp.seed_user(v_cashier, 'cashier@ledgerflow.test', 'Mika Santos');

  perform pg_temp.act_as(v_owner);

  select id into v_vat from public.create_organization(
    p_name => 'Bayani Trading',
    p_slug => 'bayani-trading',
    p_books_start_date => date '2026-01-01',
    p_registered_name => 'Bayani Trading Corp.',
    p_registration_type => 'vat_registered',
    p_tin => '201-555-101',
    p_business_style => 'Wholesale of office supplies',
    p_registered_address => '{"line1": "12 Mabini St.", "city": "Makati City", "province": "Metro Manila", "postal_code": "1200"}',
    p_withholding_enabled => true
  );

  select id into v_nonvat from public.create_organization(
    p_name => 'Lakbay Design',
    p_slug => 'lakbay-design',
    p_books_start_date => date '2026-01-01',
    p_registered_name => 'Lakbay Design Studio',
    p_registration_type => 'non_vat',
    p_tin => '305-555-202',
    p_business_style => 'Graphic design services',
    p_registered_address => '{"line1": "4F Lacson Bldg., Gorordo Ave.", "city": "Cebu City", "province": "Cebu", "postal_code": "6000"}',
    p_percentage_tax_enabled => true
  );

  insert into public.organization_members (organization_id, user_id, role_id)
  select v_vat, v_accountant, id from public.roles where organization_id = v_vat and system_key = 'accountant'
  union all
  select v_vat, v_staff, id from public.roles where organization_id = v_vat and system_key = 'staff'
  union all
  select v_vat, v_cashier, id from public.roles where organization_id = v_vat and system_key = 'cashier'
  union all
  select v_nonvat, v_viewer, id from public.roles where organization_id = v_nonvat and system_key = 'read_only';

  -- Bayani Trading: opening balances, then a few months of journals, one draft.
  perform public.save_journal_document(v_vat, null, 'opening_balance', null, 'Opening balances', null,
    jsonb_build_array(
      pg_temp.line(v_vat, '1000', '15000.00', '0'),
      pg_temp.line(v_vat, '1020', '850000.00', '0'),
      pg_temp.line(v_vat, '1500', '420000.00', '0'),
      pg_temp.line(v_vat, '1510', '0', '84000.00'),
      pg_temp.line(v_vat, '2500', '0', '300000.00'),
      pg_temp.line(v_vat, '3000', '0', '500000.00')
    ), true);

  perform pg_temp.act_as(v_accountant);
  perform public.save_journal_document(v_vat, null, 'journal', date '2026-01-31', 'JAN-RENT', 'January office rent',
    jsonb_build_array(pg_temp.line(v_vat, '6100', '45000.00', '0', 'Office rent, Makati'),
                      pg_temp.line(v_vat, '1020', '0', '45000.00')), true);
  perform public.save_journal_document(v_vat, null, 'journal', date '2026-01-31', 'JAN-DEPR', 'January depreciation',
    jsonb_build_array(pg_temp.line(v_vat, '6180', '7000.00', '0'),
                      pg_temp.line(v_vat, '1510', '0', '7000.00')), true);
  perform public.save_journal_document(v_vat, null, 'journal', date '2026-02-15', 'CAP-INJ', 'Additional capital from owner',
    jsonb_build_array(pg_temp.line(v_vat, '1020', '200000.00', '0'),
                      pg_temp.line(v_vat, '3000', '0', '200000.00')), true);
  perform public.save_journal_document(v_vat, null, 'journal', date '2026-02-28', 'FEB-UTIL', 'February utilities (draft)',
    jsonb_build_array(pg_temp.line(v_vat, '6110', '12850.75', '0', 'Meralco and Maynilad'),
                      pg_temp.line(v_vat, '1020', '0', '12850.75')), false);

  -- Lakbay Design: opening balances and a couple of journals.
  perform pg_temp.act_as(v_owner);
  perform public.save_journal_document(v_nonvat, null, 'opening_balance', null, 'Opening balances', null,
    jsonb_build_array(
      pg_temp.line(v_nonvat, '1000', '5000.00', '0'),
      pg_temp.line(v_nonvat, '1020', '180000.00', '0'),
      pg_temp.line(v_nonvat, '1500', '95000.00', '0'),
      pg_temp.line(v_nonvat, '3000', '0', '280000.00')
    ), true);
  perform public.save_journal_document(v_nonvat, null, 'journal', date '2026-01-15', 'SW-SUBS', 'Design software subscriptions',
    jsonb_build_array(pg_temp.line(v_nonvat, '6900', '6200.00', '0', 'Annual design tool licenses'),
                      pg_temp.line(v_nonvat, '1020', '0', '6200.00')), true);
  perform public.save_journal_document(v_nonvat, null, 'journal', date '2026-01-31', 'OWN-DRAW', 'Owner''s drawings',
    jsonb_build_array(pg_temp.line(v_nonvat, '3100', '20000.00', '0'),
                      pg_temp.line(v_nonvat, '1020', '0', '20000.00')), true);

  perform set_config('request.jwt.claims', '', true);
end;
$$;

-- ---------------------------------------------------------------------------
-- Phase 2: customers, items, quotes, invoices, payments, credit notes
-- ---------------------------------------------------------------------------

create function pg_temp.code(p_org uuid, p_code text) returns uuid language sql as $$
  select id from public.tax_codes where organization_id = p_org and code = p_code;
$$;

create function pg_temp.terms(p_org uuid, p_name text) returns uuid language sql as $$
  select id from public.payment_terms where organization_id = p_org and name = p_name;
$$;

create function pg_temp.customer(p_org uuid, p_name text, p_email text, p_tin text, p_agent boolean, p_atc text, p_terms text)
returns uuid language sql as $$
  select (public.save_contact(p_org, null,
    jsonb_build_object('display_name', p_name, 'company_name', p_name, 'entity_type', 'corporation', 'is_customer', true,
      'tin', p_tin, 'vat_status', 'vat_registered', 'email', p_email, 'is_withholding_agent', p_agent,
      'default_sales_withholding_code_id', pg_temp.code(p_org, p_atc), 'payment_terms_id', pg_temp.terms(p_org, p_terms)),
    '[]', jsonb_build_array(jsonb_build_object('kind', 'billing', 'line1', 'Ortigas Center', 'city', 'Pasig City',
      'province', 'Metro Manila', 'postal_code', '1605', 'is_default', true)))).id;
$$;

create function pg_temp.item(p_org uuid, p_name text, p_type public.item_type, p_price numeric, p_account text, p_tax text)
returns uuid language sql as $$
  insert into public.items (organization_id, name, item_type, sales_price, sales_account_id, sales_tax_code_id, unit)
  values (p_org, p_name, p_type, p_price, pg_temp.acct(p_org, p_account), pg_temp.code(p_org, p_tax),
          case when p_type = 'service' then 'hr' else 'pc' end)
  returning id;
$$;

-- One invoice line from an item; optional ATC and account override.
create function pg_temp.sale(p_org uuid, p_item uuid, p_qty text, p_atc text default null, p_account text default null)
returns jsonb language sql as $$
  select jsonb_build_object('item_id', i.id, 'description', i.name, 'quantity', p_qty, 'unit_price', i.sales_price,
    'discount_rate', '0', 'account_id', coalesce(pg_temp.acct(p_org, p_account), i.sales_account_id),
    'tax_code_id', i.sales_tax_code_id, 'withholding_code_id', pg_temp.code(p_org, p_atc))
  from public.items i where i.id = p_item;
$$;

do $$
declare
  v_owner uuid := '11111111-1111-4111-8111-111111111111';
  v_accountant uuid := '22222222-2222-4222-8222-222222222222';
  v_vat uuid := (select id from public.organizations where slug = 'bayani-trading');
  v_nonvat uuid := (select id from public.organizations where slug = 'lakbay-design');
  v_mega uuid; v_sari uuid; v_kalinga uuid; v_lumina uuid; v_hostels uuid;
  v_paper uuid; v_pens uuid; v_support uuid; v_crates uuid; v_logo uuid; v_brand uuid;
  v_inv uuid; v_inv2 uuid; v_cn uuid; v_bank uuid; v_bank_b uuid; v_quote uuid;
begin
  -- Bayani Trading (VAT-registered, withholding on)
  perform pg_temp.act_as(v_accountant);
  v_mega := pg_temp.customer(v_vat, 'Mega Corp', 'ap@megacorp.test', '204-111-222', true, 'WC160', 'Net 30');
  v_sari := pg_temp.customer(v_vat, 'Sari-Sari Hub', 'orders@sarisarihub.test', '205-333-444', false, null, 'Net 15');
  v_kalinga := pg_temp.customer(v_vat, 'Kalinga Exports', 'finance@kalinga.test', '206-555-666', false, null, 'Net 30');
  v_paper := pg_temp.item(v_vat, 'Bond paper A4 (ream)', 'non_inventory', 245, '4000', 'VAT12');
  v_pens := pg_temp.item(v_vat, 'Ballpoint pens (box of 50)', 'non_inventory', 380, '4000', 'VAT12');
  v_support := pg_temp.item(v_vat, 'Office IT support (monthly)', 'service', 10000, '4010', 'VAT12');
  v_crates := pg_temp.item(v_vat, 'Export packing crates', 'non_inventory', 1500, '4000', 'VAT0');
  v_bank := pg_temp.acct(v_vat, '1020');

  -- Mega Corp: monthly support with 2% withholding; February paid with CWT, March partly paid.
  v_inv := (public.save_sales_document(v_vat, null, 'invoice',
    jsonb_build_object('contact_id', v_mega, 'document_date', '2026-02-02', 'payment_terms_id', pg_temp.terms(v_vat, 'Net 30')),
    jsonb_build_array(pg_temp.sale(v_vat, v_support, '1', 'WC160')), true)).id;
  perform public.save_customer_payment(v_vat, null,
    jsonb_build_object('contact_id', v_mega, 'document_date', '2026-02-25', 'cash_account_id', v_bank, 'amount', '11000',
      'reference', 'BDO-778812', 'payment_method', 'Bank transfer'),
    jsonb_build_array(jsonb_build_object('target_document_id', v_inv, 'amount', '11200', 'withholding_amount', '200',
      'withholding_code_id', pg_temp.code(v_vat, 'WC160'))));
  v_inv := (public.save_sales_document(v_vat, null, 'invoice',
    jsonb_build_object('contact_id', v_mega, 'document_date', '2026-03-02', 'payment_terms_id', pg_temp.terms(v_vat, 'Net 30')),
    jsonb_build_array(pg_temp.sale(v_vat, v_support, '1', 'WC160'), pg_temp.sale(v_vat, v_paper, '20')), true)).id;
  perform public.save_customer_payment(v_vat, null,
    jsonb_build_object('contact_id', v_mega, 'document_date', '2026-03-30', 'cash_account_id', v_bank, 'amount', '6000',
      'reference', 'BDO-781104', 'payment_method', 'Bank transfer'),
    jsonb_build_array(jsonb_build_object('target_document_id', v_inv, 'amount', '6000')));

  -- Sari-Sari Hub: supplies, overdue and unpaid; a credit note for damaged pens, applied.
  v_inv2 := (public.save_sales_document(v_vat, null, 'invoice',
    jsonb_build_object('contact_id', v_sari, 'document_date', '2026-04-06', 'payment_terms_id', pg_temp.terms(v_vat, 'Net 15')),
    jsonb_build_array(pg_temp.sale(v_vat, v_paper, '40'), pg_temp.sale(v_vat, v_pens, '10')), true)).id;
  v_cn := (public.save_sales_document(v_vat, null, 'credit_note',
    jsonb_build_object('contact_id', v_sari, 'document_date', '2026-04-10', 'credit_for_invoice_id', v_inv2,
      'notes', 'Two boxes of pens damaged in delivery'),
    jsonb_build_array(pg_temp.sale(v_vat, v_pens, '2', null, '4100')), true)).id;
  perform public.apply_credit(v_cn, jsonb_build_array(jsonb_build_object('target_document_id', v_inv2, 'amount', '851.20')), '2026-04-10');

  -- Kalinga Exports: zero-rated export sale, paid; plus a sent quote.
  v_inv := (public.save_sales_document(v_vat, null, 'invoice', jsonb_build_object('contact_id', v_kalinga, 'document_date', '2026-05-04'),
    jsonb_build_array(pg_temp.sale(v_vat, v_crates, '12')), true)).id;
  perform public.save_customer_payment(v_vat, null,
    jsonb_build_object('contact_id', v_kalinga, 'document_date', '2026-05-20', 'cash_account_id', v_bank, 'amount', '18000',
      'payment_method', 'Bank transfer'),
    jsonb_build_array(jsonb_build_object('target_document_id', v_inv, 'amount', '18000')));
  v_quote := (public.save_sales_document(v_vat, null, 'quote',
    jsonb_build_object('contact_id', v_kalinga, 'document_date', '2026-10-01', 'expiry_date', '2026-10-31',
      'notes', 'Prices valid for orders confirmed this month.'),
    jsonb_build_array(pg_temp.sale(v_vat, v_crates, '40')), false)).id;
  perform public.mark_document_sent(v_quote);

  -- A draft invoice waiting to be posted
  perform public.save_sales_document(v_vat, null, 'invoice', jsonb_build_object('contact_id', v_sari, 'document_date', '2026-10-20'),
    jsonb_build_array(pg_temp.sale(v_vat, v_paper, '25')), false);

  -- Lakbay Design (non-VAT, 3% percentage tax accrued on invoices)
  perform pg_temp.act_as(v_owner);
  v_lumina := pg_temp.customer(v_nonvat, 'Cafe Lumina', 'hello@cafelumina.test', '301-777-888', false, null, 'Due on receipt');
  v_hostels := pg_temp.customer(v_nonvat, 'Island Hostels Inc.', 'accounts@islandhostels.test', '302-999-000', false, null, 'Net 30');
  v_logo := pg_temp.item(v_nonvat, 'Logo design package', 'service', 15000, '4010', null);
  v_brand := pg_temp.item(v_nonvat, 'Brand guidelines', 'service', 25000, '4010', null);
  v_bank_b := pg_temp.acct(v_nonvat, '1020');

  v_inv := (public.save_sales_document(v_nonvat, null, 'invoice', jsonb_build_object('contact_id', v_lumina, 'document_date', '2026-02-10'),
    jsonb_build_array(pg_temp.sale(v_nonvat, v_logo, '1')), true)).id;
  perform public.save_customer_payment(v_nonvat, null,
    jsonb_build_object('contact_id', v_lumina, 'document_date', '2026-02-12', 'cash_account_id', v_bank_b, 'amount', '15000',
      'payment_method', 'GCash'),
    jsonb_build_array(jsonb_build_object('target_document_id', v_inv, 'amount', '15000')));
  perform public.save_sales_document(v_nonvat, null, 'invoice',
    jsonb_build_object('contact_id', v_hostels, 'document_date', '2026-06-15', 'payment_terms_id', pg_temp.terms(v_nonvat, 'Net 30')),
    jsonb_build_array(pg_temp.sale(v_nonvat, v_logo, '1'), pg_temp.sale(v_nonvat, v_brand, '1')), true);
  perform public.save_sales_document(v_nonvat, null, 'quote',
    jsonb_build_object('contact_id', v_hostels, 'document_date', '2026-10-15', 'expiry_date', '2026-11-15'),
    jsonb_build_array(pg_temp.sale(v_nonvat, v_brand, '2')), false);

  perform set_config('request.jwt.claims', '', true);
end;
$$;

-- ---------------------------------------------------------------------------
-- A year of activity for the dashboard: monthly purchases (rent bills with EWT, utility and
-- supply expenses, courier bills), payroll journals, and recurring invoices with payments.
-- ---------------------------------------------------------------------------

-- Dr expense / Cr bank journal for a month (payroll stays a journal; it isn't a purchase).
create function pg_temp.expense(p_org uuid, p_date date, p_code text, p_amount numeric, p_ref text) returns void language sql as $$
  select public.save_journal_document(p_org, null, 'journal', p_date, p_ref, null,
    jsonb_build_array(pg_temp.line(p_org, p_code, p_amount::text, '0'), pg_temp.line(p_org, '1020', '0', p_amount::text)), true);
$$;

create function pg_temp.vendor(p_org uuid, p_name text, p_email text, p_tin text, p_vat_status text, p_entity text,
  p_atc text, p_terms text) returns uuid language sql as $$
  select (public.save_contact(p_org, null,
    jsonb_build_object('display_name', p_name, 'company_name', p_name, 'entity_type', p_entity, 'is_customer', false,
      'is_vendor', true, 'tin', p_tin, 'vat_status', p_vat_status, 'email', p_email,
      'default_purchase_withholding_code_id', pg_temp.code(p_org, p_atc), 'payment_terms_id', pg_temp.terms(p_org, p_terms)),
    '[]', jsonb_build_array(jsonb_build_object('kind', 'billing', 'line1', 'Ayala Avenue', 'city', 'Makati City',
      'province', 'Metro Manila', 'postal_code', '1226', 'is_default', true)))).id;
$$;

-- One purchase line: account code, description, quantity × rate, VAT code and ATC.
create function pg_temp.buy(p_org uuid, p_code text, p_description text, p_price numeric, p_tax text default null,
  p_atc text default null, p_qty text default '1') returns jsonb language sql as $$
  select jsonb_build_object('description', p_description, 'quantity', p_qty, 'unit_price', p_price::text, 'discount_rate', '0',
    'account_id', pg_temp.acct(p_org, p_code), 'tax_code_id', pg_temp.code(p_org, p_tax), 'withholding_code_id', pg_temp.code(p_org, p_atc));
$$;

create function pg_temp.purchase(p_org uuid, p_type public.document_type, p_header jsonb, p_lines jsonb, p_post boolean default true)
returns uuid language sql as $$
  select (public.save_purchase_document(p_org, null, p_type, p_header, p_lines, p_post)).id;
$$;

-- Pays a bill in full from the bank on a date.
create function pg_temp.pay_bill(p_org uuid, p_bill uuid, p_date date) returns uuid language sql as $$
  select (public.save_vendor_payment(p_org, null,
    jsonb_build_object('contact_id', d.contact_id, 'document_date', p_date, 'cash_account_id', pg_temp.acct(p_org, '1020'),
      'amount', d.balance_due::text, 'payment_method', 'Bank transfer'),
    jsonb_build_array(jsonb_build_object('target_document_id', d.id, 'amount', d.balance_due::text)))).id
  from public.documents d where d.id = p_bill;
$$;

do $$
declare
  v_owner uuid := '11111111-1111-4111-8111-111111111111';
  v_accountant uuid := '22222222-2222-4222-8222-222222222222';
  v_vat uuid := (select id from public.organizations where slug = 'bayani-trading');
  v_nonvat uuid := (select id from public.organizations where slug = 'lakbay-design');
  v_month date;
  v_inv uuid;
  v_bill uuid;
  v_po uuid;
  v_i integer := 0;
  v_mega uuid := (select id from public.contacts where display_name = 'Mega Corp');
  v_kalinga uuid := (select id from public.contacts where display_name = 'Kalinga Exports');
  v_lumina uuid := (select id from public.contacts where display_name = 'Cafe Lumina');
  v_support uuid := (select id from public.items where name = 'Office IT support (monthly)');
  v_crates uuid := (select id from public.items where name = 'Export packing crates');
  v_logo uuid := (select id from public.items where name = 'Logo design package');
  v_landlord uuid; v_power uuid; v_fiber uuid; v_store uuid; v_courier uuid; v_law uuid; v_office uuid;
  v_studio uuid; v_print uuid;
begin
  perform pg_temp.act_as(v_accountant);
  v_landlord := pg_temp.vendor(v_vat, 'Makati Prime Realty', 'billing@makatiprime.test', '401-100-200', 'vat_registered', 'corporation', 'WC100', 'Due on receipt');
  v_power := pg_temp.vendor(v_vat, 'Metro Power and Water', 'accounts@metropower.test', '402-300-400', 'vat_registered', 'corporation', null, 'Due on receipt');
  v_fiber := pg_temp.vendor(v_vat, 'SkyLink Fiber', 'billing@skylink.test', '403-500-600', 'vat_registered', 'corporation', null, 'Due on receipt');
  v_store := pg_temp.vendor(v_vat, 'Aling Rosa General Merchandise', null, '404-700-800', 'non_vat', 'individual', null, 'Due on receipt');
  v_courier := pg_temp.vendor(v_vat, 'Bilis Courier Services', 'ar@biliscourier.test', '405-900-100', 'vat_registered', 'corporation', 'WC120', 'Net 15');
  v_law := pg_temp.vendor(v_vat, 'Santos and Cruz Law Offices', 'billing@santoscruz.test', '406-200-300', 'vat_registered', 'corporation', 'WC010', 'Net 30');
  v_office := pg_temp.vendor(v_vat, 'Office Hub Supplies', 'sales@officehub.test', '407-400-500', 'vat_registered', 'corporation', null, 'Net 30');

  for v_month in select generate_series(date '2026-02-01', date '2026-10-01', interval '1 month')::date loop
    v_i := v_i + 1;
    -- Rent: VAT + 5% EWT on the bill, paid near month end.
    v_bill := pg_temp.purchase(v_vat, 'bill', jsonb_build_object('contact_id', v_landlord, 'document_date', v_month,
      'reference', 'MPR-' || to_char(v_month, 'YYYYMM')), jsonb_build_array(pg_temp.buy(v_vat, '6100', 'Office rent, ' || to_char(v_month, 'FMMonth'), 45000, 'VAT12', 'WC100')));
    perform pg_temp.pay_bill(v_vat, v_bill, v_month + 27);
    perform pg_temp.expense(v_vat, v_month + 14, '6000', 38000 + (v_i % 3) * 1500, 'Payroll ' || to_char(v_month, 'Mon'));
    perform pg_temp.purchase(v_vat, 'expense', jsonb_build_object('contact_id', v_power, 'document_date', v_month + 20,
      'cash_account_id', pg_temp.acct(v_vat, '1020'), 'payment_method', 'Online banking', 'reference', 'MPW-' || to_char(v_month, 'MM')),
      jsonb_build_array(pg_temp.buy(v_vat, '6110', 'Electricity and water', 9800 + (v_i % 4) * 850, 'VAT12')));
    perform pg_temp.purchase(v_vat, 'expense', jsonb_build_object('contact_id', v_fiber, 'document_date', v_month + 9,
      'cash_account_id', pg_temp.acct(v_vat, '1020'), 'payment_method', 'Credit card', 'prices_include_tax', true),
      jsonb_build_array(pg_temp.buy(v_vat, '6120', 'Business fiber plan', 2899, 'VAT12')));
    perform pg_temp.purchase(v_vat, 'expense', jsonb_build_object('contact_id', v_store, 'document_date', v_month + 11,
      'cash_account_id', pg_temp.acct(v_vat, '1020'), 'payment_method', 'Cash'),
      jsonb_build_array(pg_temp.buy(v_vat, '6150', 'Office and pantry supplies', 3200 + (v_i % 5) * 700)));
    if v_i % 2 = 0 then
      v_bill := pg_temp.purchase(v_vat, 'bill', jsonb_build_object('contact_id', v_courier, 'document_date', v_month + 17,
        'payment_terms_id', pg_temp.terms(v_vat, 'Net 15')),
        jsonb_build_array(pg_temp.buy(v_vat, '6130', 'Deliveries, ' || to_char(v_month, 'FMMonth'), 4500 + v_i * 250, 'VAT12', 'WC120')));
      if v_month < date '2026-10-01' then
        perform pg_temp.pay_bill(v_vat, v_bill, v_month + 30);
      end if;
    end if;
  end loop;

  -- Legal retainer billed in September, not yet paid (overdue).
  perform pg_temp.purchase(v_vat, 'bill', jsonb_build_object('contact_id', v_law, 'document_date', '2026-09-10',
    'payment_terms_id', pg_temp.terms(v_vat, 'Net 30'), 'reference', 'SC-2026-118'),
    jsonb_build_array(pg_temp.buy(v_vat, '6160', 'Legal retainer, September', 25000, 'VAT12', 'WC010')));
  -- The courier credited an overcharge on the August deliveries.
  perform pg_temp.purchase(v_vat, 'vendor_credit', jsonb_build_object('contact_id', v_courier, 'document_date', '2026-09-05',
    'reference', 'BCS-CM-031'), jsonb_build_array(pg_temp.buy(v_vat, '6130', 'Overcharge on August deliveries', 500, 'VAT12')));
  -- Office chairs on order (issued), a deposit paid ahead, and a toner order already converted to a draft bill.
  perform pg_temp.purchase(v_vat, 'purchase_order', jsonb_build_object('contact_id', v_office, 'document_date', '2026-10-20',
    'due_date', '2026-11-05'), jsonb_build_array(pg_temp.buy(v_vat, '1500', 'Ergonomic office chair', 6500, 'VAT12', null, '4')));
  perform public.save_vendor_payment(v_vat, null,
    jsonb_build_object('contact_id', v_office, 'document_date', '2026-10-21', 'cash_account_id', pg_temp.acct(v_vat, '1020'),
      'amount', '10000', 'payment_method', 'Bank transfer', 'reference', 'Deposit on PO for chairs'), '[]');
  v_po := pg_temp.purchase(v_vat, 'purchase_order', jsonb_build_object('contact_id', v_office, 'document_date', '2026-10-06'),
    jsonb_build_array(pg_temp.buy(v_vat, '6150', 'Toner cartridges', 3450, 'VAT12', null, '3')));
  perform public.convert_purchase_order_to_bill(v_po);
  -- First-quarter 2307s were given to the landlord.
  update public.withholding_certificates set status = 'issued', issued_date = '2026-04-15', certificate_no = '2307-Q1-MPR'
  where organization_id = v_vat and direction = 'issued' and contact_id = v_landlord and period_from = '2026-01-01';

  -- Monthly IT support for Mega Corp from April, paid (with 2% withheld) except the latest two.
  for v_month in select generate_series(date '2026-04-01', date '2026-10-01', interval '1 month')::date loop
    v_inv := (public.save_sales_document(v_vat, null, 'invoice',
      jsonb_build_object('contact_id', v_mega, 'document_date', v_month + 1, 'payment_terms_id', pg_temp.terms(v_vat, 'Net 30')),
      jsonb_build_array(pg_temp.sale(v_vat, v_support, '1', 'WC160')), true)).id;
    if v_month <= date '2026-08-01' then
      perform public.save_customer_payment(v_vat, null,
        jsonb_build_object('contact_id', v_mega, 'document_date', v_month + 26, 'cash_account_id', pg_temp.acct(v_vat, '1020'),
          'amount', '11000', 'payment_method', 'Bank transfer'),
        jsonb_build_array(jsonb_build_object('target_document_id', v_inv, 'amount', '11200', 'withholding_amount', '200',
          'withholding_code_id', pg_temp.code(v_vat, 'WC160'))));
    end if;
  end loop;

  -- Larger export orders from Kalinga, paid on receipt.
  for v_month in select unnest(array[date '2026-06-01', date '2026-08-01', date '2026-09-01']) loop
    v_inv := (public.save_sales_document(v_vat, null, 'invoice', jsonb_build_object('contact_id', v_kalinga, 'document_date', v_month + 6),
      jsonb_build_array(pg_temp.sale(v_vat, v_crates, (30 + extract(month from v_month)::integer * 4)::text)), true)).id;
    perform public.save_customer_payment(v_vat, null,
      jsonb_build_object('contact_id', v_kalinga, 'document_date', v_month + 20, 'cash_account_id', pg_temp.acct(v_vat, '1020'),
        'amount', (select total::text from public.documents where id = v_inv), 'payment_method', 'Bank transfer'),
      jsonb_build_array(jsonb_build_object('target_document_id', v_inv, 'amount', (select total::text from public.documents where id = v_inv))));
  end loop;

  -- Lakbay Design (non-VAT): studio rent from a non-VAT landlord, utilities and internet as
  -- expenses, a print job from a VAT supplier (VAT is part of cost), and a monthly retainer.
  perform pg_temp.act_as(v_owner);
  v_studio := pg_temp.vendor(v_nonvat, 'Casa Studio Rentals', 'hello@casastudio.test', '501-111-222', 'non_vat', 'individual', null, 'Due on receipt');
  v_print := pg_temp.vendor(v_nonvat, 'PixelPrint Inc.', 'orders@pixelprint.test', '502-333-444', 'vat_registered', 'corporation', null, 'Net 30');
  v_i := 0;
  for v_month in select generate_series(date '2026-02-01', date '2026-10-01', interval '1 month')::date loop
    v_i := v_i + 1;
    perform pg_temp.purchase(v_nonvat, 'expense', jsonb_build_object('contact_id', v_studio, 'document_date', v_month + 4,
      'cash_account_id', pg_temp.acct(v_nonvat, '1020'), 'payment_method', 'Bank transfer'),
      jsonb_build_array(pg_temp.buy(v_nonvat, '6100', 'Studio rent, ' || to_char(v_month, 'FMMonth'), 12000)));
    perform pg_temp.purchase(v_nonvat, 'expense', jsonb_build_object('document_date', v_month + 19,
      'cash_account_id', pg_temp.acct(v_nonvat, '1020'), 'payment_method', 'Online banking'),
      jsonb_build_array(pg_temp.buy(v_nonvat, '6110', 'Electricity', 2600 + (v_i % 3) * 300)));
    perform pg_temp.purchase(v_nonvat, 'expense', jsonb_build_object('document_date', v_month + 9,
      'cash_account_id', pg_temp.acct(v_nonvat, '1020'), 'payment_method', 'GCash'),
      jsonb_build_array(pg_temp.buy(v_nonvat, '6120', 'Internet', 1699)));
    v_inv := (public.save_sales_document(v_nonvat, null, 'invoice', jsonb_build_object('contact_id', v_lumina, 'document_date', v_month + 2),
      jsonb_build_array(pg_temp.sale(v_nonvat, v_logo, '1')), true)).id;
    perform public.save_customer_payment(v_nonvat, null,
      jsonb_build_object('contact_id', v_lumina, 'document_date', v_month + 5, 'cash_account_id', pg_temp.acct(v_nonvat, '1020'),
        'amount', '15000', 'payment_method', 'GCash'),
      jsonb_build_array(jsonb_build_object('target_document_id', v_inv, 'amount', '15000')));
  end loop;
  perform pg_temp.purchase(v_nonvat, 'bill', jsonb_build_object('contact_id', v_print, 'document_date', '2026-10-12',
    'payment_terms_id', pg_temp.terms(v_nonvat, 'Net 30'), 'reference', 'PP-88412'),
    jsonb_build_array(pg_temp.buy(v_nonvat, '6230', 'Brochure printing (VAT included)', 11200)));

  perform set_config('request.jwt.claims', '', true);
end;
$$;

-- ---------------------------------------------------------------------------
-- Banking (Bayani Trading): bank details, a GCash wallet, transfers, bank rules, the October
-- bank statement imported (most lines matched, a few left to review, including charges and
-- interest not yet in the books) and September reconciled.
-- ---------------------------------------------------------------------------

do $$
declare
  v_accountant uuid := '22222222-2222-4222-8222-222222222222';
  v_vat uuid := (select id from public.organizations where slug = 'bayani-trading');
  v_bank uuid;
  v_gcash uuid;
  v_rec uuid;
  r record;
begin
  perform pg_temp.act_as(v_accountant);
  v_bank := pg_temp.acct(v_vat, '1020');
  perform public.save_bank_account(v_vat, v_bank,
    jsonb_build_object('code', '1020', 'name', 'Cash in Bank', 'institution', 'BDO Unibank', 'account_number_last4', '0451'));
  v_gcash := (public.save_bank_account(v_vat, null,
    jsonb_build_object('code', '1040', 'name', 'GCash', 'kind', 'e_wallet', 'institution', 'GCash', 'account_number_last4', '7788'))).id;

  perform public.save_transfer(v_vat, null, jsonb_build_object('document_date', '2026-09-15', 'from_account_id', v_bank,
    'to_account_id', v_gcash, 'amount', '10000', 'notes', 'Top up GCash for deliveries'));
  perform public.save_transfer(v_vat, null, jsonb_build_object('document_date', '2026-10-03', 'from_account_id', pg_temp.acct(v_vat, '1000'),
    'to_account_id', v_bank, 'amount', '5000', 'reference', 'DS-1003', 'notes', 'Cash deposit'));

  perform public.save_bank_rule(v_vat, null, jsonb_build_object('name', 'Bank service charges', 'match_text', 'service charge',
    'direction', 'out', 'category_account_id', pg_temp.acct(v_vat, '6220')));
  perform public.save_bank_rule(v_vat, null, jsonb_build_object('name', 'Interest earned', 'match_text', 'interest',
    'direction', 'in', 'category_account_id', pg_temp.acct(v_vat, '4510')));

  -- The October statement: what the bank shows for the book lines of October, plus a service
  -- charge, interest and withholding on it that the books don't have yet.
  perform public.import_bank_transactions(v_vat, v_bank, 'BDO-0451-2026-10.csv', 'csv', (
    select jsonb_agg(row order by d) from (
      select je.entry_date + case when d.document_type in ('customer_payment') then 1 else 0 end as d,
             jsonb_build_object(
               'txn_date', je.entry_date + case when d.document_type in ('customer_payment') then 1 else 0 end,
               'description', upper(coalesce(case when jl.debit > 0 then 'Deposit ' else 'Payment ' end || c.display_name, je.memo, 'Transfer')),
               'reference', d.number,
               'amount', (jl.debit - jl.credit)::numeric(19, 2)) as row
      from public.journal_lines jl
      join public.journal_entries je on je.id = jl.journal_entry_id and je.entry_kind = 'original' and je.reversed_by_entry_id is null
      join public.documents d on d.id = je.document_id
      left join public.contacts c on c.id = d.contact_id
      where jl.account_id = v_bank and je.entry_date between '2026-10-01' and '2026-10-28'
      union all select date '2026-10-28', jsonb_build_object('txn_date', '2026-10-28', 'description', 'SERVICE CHARGE - BELOW MAINTAINING BALANCE', 'amount', -300)
      union all select date '2026-10-28', jsonb_build_object('txn_date', '2026-10-28', 'description', 'INTEREST EARNED', 'amount', 18.75)
      union all select date '2026-10-28', jsonb_build_object('txn_date', '2026-10-28', 'description', 'WITHHOLDING TAX ON INTEREST', 'amount', -3.75)
    ) s));

  -- Match everything dated before the 20th to its book line; later lines stay for review.
  for r in
    select t.id, (select c.journal_line_id from public.bank_match_candidates(t.id) c where c.exact and c.number = t.reference limit 1) as line
    from public.bank_transactions t
    where t.account_id = v_bank and t.txn_date < '2026-10-20' and t.reference is not null
  loop
    if r.line is not null then
      perform public.match_bank_transaction(r.id, array[r.line]);
    end if;
  end loop;

  -- September reconciled: every bank line up to 30 September ticked.
  v_rec := (public.start_reconciliation(v_vat, v_bank, '2026-09-30',
    (select coalesce(sum(jl.debit - jl.credit), 0) from public.journal_lines jl
     join public.journal_entries je on je.id = jl.journal_entry_id
     where jl.account_id = v_bank and je.entry_date <= '2026-09-30'))).id;
  perform public.set_reconciliation_lines(v_rec, array(
    select jl.id from public.journal_lines jl join public.journal_entries je on je.id = jl.journal_entry_id
    where jl.account_id = v_bank and je.entry_date <= '2026-09-30'), true);
  perform public.complete_reconciliation(v_rec);

  perform set_config('request.jwt.claims', '', true);
end;
$$;

-- ---------------------------------------------------------------------------
-- Sales receipts: walk-in counter sales at Bayani (cash and GCash) and a paid-on-the-spot job
-- at Lakbay.
-- ---------------------------------------------------------------------------

do $$
declare
  v_owner uuid := '11111111-1111-4111-8111-111111111111';
  v_accountant uuid := '22222222-2222-4222-8222-222222222222';
  v_vat uuid := (select id from public.organizations where slug = 'bayani-trading');
  v_nonvat uuid := (select id from public.organizations where slug = 'lakbay-design');
  v_paper uuid := (select id from public.items where organization_id = v_vat and name = 'Bond paper A4 (ream)');
  v_pens uuid := (select id from public.items where organization_id = v_vat and name = 'Ballpoint pens (box of 50)');
  v_sari uuid := (select id from public.contacts where organization_id = v_vat and display_name = 'Sari-Sari Hub');
  v_logo uuid := (select id from public.items where organization_id = v_nonvat and name = 'Logo design package');
begin
  perform pg_temp.act_as(v_accountant);
  perform public.save_sales_document(v_vat, null, 'sales_receipt',
    jsonb_build_object('document_date', '2026-10-06', 'cash_account_id', pg_temp.acct(v_vat, '1000'), 'payment_method', 'Cash',
                       'prices_include_tax', true),
    jsonb_build_array(pg_temp.sale(v_vat, v_paper, '4'), pg_temp.sale(v_vat, v_pens, '1')), true);
  perform public.save_sales_document(v_vat, null, 'sales_receipt',
    jsonb_build_object('document_date', '2026-10-14', 'cash_account_id', pg_temp.acct(v_vat, '1040'), 'payment_method', 'GCash',
                       'prices_include_tax', true),
    jsonb_build_array(pg_temp.sale(v_vat, v_paper, '10')), true);
  perform public.save_sales_document(v_vat, null, 'sales_receipt',
    jsonb_build_object('contact_id', v_sari, 'document_date', '2026-10-22', 'cash_account_id', pg_temp.acct(v_vat, '1000'),
                       'payment_method', 'Cash', 'reference', 'Counter sale'),
    jsonb_build_array(pg_temp.sale(v_vat, v_pens, '3')), true);

  perform pg_temp.act_as(v_owner);
  perform public.save_sales_document(v_nonvat, null, 'sales_receipt',
    jsonb_build_object('document_date', '2026-10-09', 'cash_account_id', pg_temp.acct(v_nonvat, '1020'), 'payment_method', 'GCash',
                       'reference', 'Rush logo, paid upfront'),
    jsonb_build_array(pg_temp.sale(v_nonvat, v_logo, '1')), true);
  perform set_config('request.jwt.claims', '', true);
end;
$$;

-- Recurring schedules (Phase 6): Mega Corp's monthly IT support invoice, posted automatically,
-- and Lakbay's studio rent, left as a draft expense to review each month. Both copy October's
-- document and start in November.
do $$
declare
  v_owner uuid := '11111111-1111-4111-8111-111111111111';
  v_accountant uuid := '22222222-2222-4222-8222-222222222222';
  v_vat uuid := (select id from public.organizations where slug = 'bayani-trading');
  v_nonvat uuid := (select id from public.organizations where slug = 'lakbay-design');
begin
  perform pg_temp.act_as(v_accountant);
  perform public.save_recurring_schedule(v_vat, null,
    jsonb_build_object('name', 'Mega Corp IT support', 'frequency', 'monthly', 'interval_count', 1,
                       'start_date', '2026-11-02', 'auto_post', true),
    (select d.id from public.documents d join public.contacts c on c.id = d.contact_id
     where d.organization_id = v_vat and d.document_type = 'invoice' and c.display_name = 'Mega Corp'
     order by d.document_date desc limit 1));

  perform pg_temp.act_as(v_owner);
  perform public.save_recurring_schedule(v_nonvat, null,
    jsonb_build_object('name', 'Studio rent', 'frequency', 'monthly', 'interval_count', 1, 'start_date', '2026-11-05'),
    (select d.id from public.documents d join public.contacts c on c.id = d.contact_id
     where d.organization_id = v_nonvat and d.document_type = 'expense' and c.display_name = 'Casa Studio Rentals'
     order by d.document_date desc limit 1));
  perform set_config('request.jwt.claims', '', true);
end;
$$;

-- Multi-currency (Phase 6): monthly USD rates and a US client of Bayani billed in dollars for
-- zero-rated (export) services; the September invoice is paid in October at a better rate, so
-- a realized exchange gain shows in the P&L, and October's is still open.
do $$
declare
  v_accountant uuid := '22222222-2222-4222-8222-222222222222';
  v_vat uuid := (select id from public.organizations where slug = 'bayani-trading');
  v_client uuid;
  v_inv uuid;
begin
  insert into public.exchange_rates (organization_id, currency_code, rate_date, rate, source)
  select v_vat, 'USD', m::date, 56 + (row_number() over (order by m)) * 0.25, 'BSP reference rate'
  from generate_series(date '2026-01-01', date '2026-10-01', interval '1 month') m;

  perform pg_temp.act_as(v_accountant);
  v_client := (public.save_contact(v_vat, null,
    jsonb_build_object('display_name', 'Pacific Analytics Inc.', 'company_name', 'Pacific Analytics Inc.', 'entity_type', 'corporation',
      'is_customer', true, 'vat_status', 'unknown', 'email', 'billing@pacificanalytics.test', 'currency_code', 'USD',
      'payment_terms_id', pg_temp.terms(v_vat, 'Net 30')),
    '[]', jsonb_build_array(jsonb_build_object('kind', 'billing', 'line1', '500 Market St', 'city', 'San Francisco',
      'province', 'CA', 'postal_code', '94105', 'is_default', true)))).id;

  v_inv := (public.save_sales_document(v_vat, null, 'invoice',
    jsonb_build_object('contact_id', v_client, 'document_date', '2026-09-15', 'payment_terms_id', pg_temp.terms(v_vat, 'Net 30'),
                       'reference', 'SOW-2026-09'),
    jsonb_build_array(jsonb_build_object('description', 'Data engineering services, September', 'quantity', '80', 'unit_price', '45',
      'discount_rate', '0', 'account_id', pg_temp.acct(v_vat, '4010'), 'tax_code_id', pg_temp.code(v_vat, 'VAT0'))), true)).id;
  perform public.save_customer_payment(v_vat, null,
    jsonb_build_object('contact_id', v_client, 'document_date', '2026-10-12', 'cash_account_id', pg_temp.acct(v_vat, '1020'),
                       'amount', '3600', 'payment_method', 'Bank transfer', 'reference', 'SWIFT 88213', 'exchange_rate', '58.40'),
    jsonb_build_array(jsonb_build_object('target_document_id', v_inv, 'amount', '3600')));
  perform public.save_sales_document(v_vat, null, 'invoice',
    jsonb_build_object('contact_id', v_client, 'document_date', '2026-10-15', 'payment_terms_id', pg_temp.terms(v_vat, 'Net 30'),
                       'reference', 'SOW-2026-10'),
    jsonb_build_array(jsonb_build_object('description', 'Data engineering services, October', 'quantity', '72', 'unit_price', '45',
      'discount_rate', '0', 'account_id', pg_temp.acct(v_vat, '4010'), 'tax_code_id', pg_temp.code(v_vat, 'VAT0'))), true);
  perform set_config('request.jwt.claims', '', true);
end;
$$;

-- Budgets (Phase 6): FY2026 plans for both organizations, from the year's actual income and
-- expenses rounded up 10% (November and December repeat October), so Budget vs actual has
-- something to compare.
do $$
declare
  v_owner uuid := '11111111-1111-4111-8111-111111111111';
  v_accountant uuid := '22222222-2222-4222-8222-222222222222';
  r record;
begin
  for r in select o.id, o.slug, case when o.slug = 'bayani-trading' then v_accountant else v_owner end as who
           from public.organizations o where o.slug in ('bayani-trading', 'lakbay-design') loop
    perform pg_temp.act_as(r.who);
    perform public.save_budget(r.id, null, jsonb_build_object('name', 'FY2026 plan', 'fiscal_year_start', '2026-01-01'),
      (select coalesce(jsonb_agg(jsonb_build_object('account_id', m.account_id, 'period_start', m.month,
                                                    'amount', ceil(m.amount * 1.1 / 100) * 100)), '[]')
       from (
         select a.account_id, a.period_start as month, a.amount
         from public.account_monthly_actuals(r.id, '2026-01-01', '2026-10-31') a where a.amount > 0
         union all
         select a.account_id, (date '2026-10-01' + make_interval(months => n))::date, a.amount
         from public.account_monthly_actuals(r.id, '2026-10-01', '2026-10-31') a, generate_series(1, 2) n where a.amount > 0
       ) m));
  end loop;
  perform set_config('request.jwt.claims', '', true);
end;
$$;

-- Payment reminders (Phase 6): on for Bayani Trading, 3 days before and 1, 7 and 30 days after
-- the due date; the scheduled job sends them to Mailpit locally.
update public.organization_settings set payment_reminders = '{"enabled": true, "days": [-3, 1, 7, 30]}'
where organization_id = (select id from public.organizations where slug = 'bayani-trading');

-- Customer portal and payment methods (Phase 6): Sari-Sari Hub has a portal link with a known
-- token; Bayani accepts BPI transfers and GCash, Lakbay bank transfers. Customers report what
-- they paid from the portal and staff confirm it.
do $$
declare
  v_owner uuid := '11111111-1111-4111-8111-111111111111';
  v_vat uuid := (select id from public.organizations where slug = 'bayani-trading');
  v_nonvat uuid := (select id from public.organizations where slug = 'lakbay-design');
begin
  perform pg_temp.act_as(v_owner);
  perform public.save_payment_method(v_vat, null, jsonb_build_object('kind', 'bank', 'name', 'BPI Current Account',
    'account_name', 'Bayani Trading Corp.', 'account_number', '1234-5678-90', 'sort_order', 1,
    'instructions', 'InstaPay or PESONet to BPI. Put the invoice number in the remarks.',
    'deposit_account_id', pg_temp.acct(v_vat, '1020')));
  perform public.save_payment_method(v_vat, null, jsonb_build_object('kind', 'e_wallet', 'name', 'GCash',
    'account_name', 'Bayani Trading Corp.', 'account_number', '0917 123 4567', 'sort_order', 2,
    'instructions', 'Send to this number or scan our QR at the counter.',
    'deposit_account_id', pg_temp.acct(v_vat, '1040')));
  perform public.save_payment_method(v_nonvat, null, jsonb_build_object('kind', 'bank', 'name', 'BDO Savings',
    'account_name', 'Lakbay Design Studio', 'account_number', '0098-7654-321',
    'deposit_account_id', pg_temp.acct(v_nonvat, '1020')));
  perform set_config('request.jwt.claims', '', true);
  insert into public.customer_portal_links (organization_id, contact_id, token_hash, created_by)
  select v_vat, c.id, private.hash_token('demo-sari-sari-hub-portal'), v_owner
  from public.contacts c where c.organization_id = v_vat and c.display_name = 'Sari-Sari Hub';
end;
$$;

-- Sales orders (Phase 6): a confirmed order in each organization, waiting to be invoiced.
do $$
declare
  v_owner uuid := '11111111-1111-4111-8111-111111111111';
  v_accountant uuid := '22222222-2222-4222-8222-222222222222';
  v_vat uuid := (select id from public.organizations where slug = 'bayani-trading');
  v_nonvat uuid := (select id from public.organizations where slug = 'lakbay-design');
begin
  perform pg_temp.act_as(v_accountant);
  perform public.save_sales_document(v_vat, null, 'sales_order',
    jsonb_build_object('contact_id', (select id from public.contacts where organization_id = v_vat and display_name = 'Mega Corp'),
                       'document_date', '2026-10-26', 'due_date', '2026-11-05', 'reference', 'MC-PO-2291',
                       'payment_terms_id', pg_temp.terms(v_vat, 'Net 30')),
    jsonb_build_array(pg_temp.sale(v_vat, (select id from public.items where organization_id = v_vat and name = 'Bond paper A4 (ream)'), '40')), true);

  perform pg_temp.act_as(v_owner);
  perform public.save_sales_document(v_nonvat, null, 'sales_order',
    jsonb_build_object('contact_id', (select id from public.contacts where organization_id = v_nonvat and display_name = 'Cafe Lumina'),
                       'document_date', '2026-10-27', 'due_date', '2026-11-15', 'reference', 'Menu redesign'),
    jsonb_build_array(pg_temp.sale(v_nonvat, (select id from public.items where organization_id = v_nonvat and name = 'Logo design package'), '1')), true);
  perform set_config('request.jwt.claims', '', true);
end;
$$;

-- Approvals (Phase 6): at Bayani Trading, invoices and bills from 50,000 need an Admin's or
-- Accountant's approval when Staff post them; one bill from Staff is waiting.
do $$
declare
  v_staff uuid := '33333333-3333-4333-8333-333333333333';
  v_vat uuid := (select id from public.organizations where slug = 'bayani-trading');
begin
  update public.organization_settings set approvals = '{"enabled": true, "document_types": ["invoice", "bill"], "min_amount": 50000}'
  where organization_id = v_vat;
  perform pg_temp.act_as(v_staff);
  perform pg_temp.purchase(v_vat, 'bill', jsonb_build_object(
      'contact_id', (select id from public.contacts where organization_id = v_vat and display_name = 'Metro Power and Water'),
      'document_date', '2026-10-28', 'reference', 'Generator overhaul', 'payment_terms_id', pg_temp.terms(v_vat, 'Due on receipt')),
    jsonb_build_array(pg_temp.buy(v_vat, '6110', 'Standby generator overhaul', 68000, 'VAT12')));
  perform set_config('request.jwt.claims', '', true);
end;
$$;

-- Inventory (Phase 7) at Bayani Trading: a second warehouse, a van and a 3D printer, processes,
-- tracked items bought into the main warehouse, some sold, moved to the Quezon City store by
-- van, and one written off.
do $$
declare
  v_accountant uuid := '22222222-2222-4222-8222-222222222222';
  v_vat uuid := (select id from public.organizations where slug = 'bayani-trading');
  v_main uuid;
  v_qc uuid;
  v_van uuid;
  v_print uuid;
  v_filament uuid;
  v_assembly uuid;
  v_buds uuid;
  v_pla uuid;
  v_office uuid;
  v_bom uuid;
begin
  perform pg_temp.act_as(v_accountant);
  v_main := (select id from public.warehouses where organization_id = v_vat and is_default);
  v_qc := (public.save_warehouse(v_vat, null, '{"code": "QC", "name": "Quezon City store", "address": "Tomas Morato Ave, Quezon City"}')).id;
  v_print := (public.save_process(v_vat, null, '{"name": "3D printing", "cost_basis": "per_hour", "rate": "150", "description": "FDM printing"}')).id;
  v_filament := (public.save_process(v_vat, null, '{"name": "Filament use", "cost_basis": "per_unit", "rate": "2.50", "unit": "g"}')).id;
  v_assembly := (public.save_process(v_vat, null, '{"name": "Assembly", "cost_basis": "per_hour", "rate": "120"}')).id;
  perform public.save_process(v_vat, null, '{"name": "Packaging", "cost_basis": "fixed", "rate": "35"}');
  v_van := (public.save_fleet_asset(v_vat, null, '{"kind": "vehicle", "name": "L300 van", "plate_number": "NBC 1234", "driver_name": "Jun Reyes", "capacity": "1 ton"}')).id;
  perform public.save_fleet_asset(v_vat, null, jsonb_build_object('kind', 'machine', 'name', 'Bambu printer 1', 'process_id', v_print, 'hourly_rate', '180'));
  perform public.save_fleet_asset(v_vat, null, jsonb_build_object('kind', 'machine', 'name', 'Bambu printer 2', 'process_id', v_print, 'status', 'maintenance'));

  v_office := (select id from public.contacts where organization_id = v_vat and display_name = 'Office Hub Supplies');
  v_buds := (public.save_item(v_vat, null, jsonb_build_object(
    'name', 'Wireless earbuds', 'sku', 'EB-200', 'item_type', 'inventory', 'unit', 'pc', 'can_sell', true, 'can_purchase', true,
    'show_in_pos', true, 'sales_price', '1299', 'sales_tax_code_id', pg_temp.code(v_vat, 'VAT12'),
    'purchase_price', '650', 'purchase_tax_code_id', pg_temp.code(v_vat, 'VAT12'), 'preferred_vendor_id', v_office,
    'purchase_description', 'EB-200 earbuds, black'))).id;
  v_pla := (public.save_item(v_vat, null, jsonb_build_object(
    'name', 'PLA filament 1 kg', 'sku', 'PLA-1K', 'item_type', 'inventory', 'unit', 'roll', 'can_purchase', true, 'can_sell', false,
    'purchase_price', '900', 'purchase_tax_code_id', pg_temp.code(v_vat, 'VAT12'), 'preferred_vendor_id', v_office))).id;
  perform public.save_item(v_vat, null, jsonb_build_object(
    'name', 'Custom drone frame', 'sku', 'DF-01', 'item_type', 'inventory', 'unit', 'pc', 'can_sell', true, 'can_make', true,
    'sales_price', '2500', 'sales_tax_code_id', pg_temp.code(v_vat, 'VAT12')),
    jsonb_build_array(v_print, v_filament, v_assembly));

  perform pg_temp.purchase(v_vat, 'bill', jsonb_build_object('contact_id', v_office, 'document_date', '2026-10-05', 'reference', 'OH-5521',
      'payment_terms_id', pg_temp.terms(v_vat, 'Net 30')),
    jsonb_build_array(
      jsonb_build_object('item_id', v_buds, 'description', 'EB-200 earbuds, black', 'quantity', '40', 'unit_price', '650', 'discount_rate', '0',
                         'tax_code_id', pg_temp.code(v_vat, 'VAT12'), 'warehouse_id', v_main),
      jsonb_build_object('item_id', v_pla, 'description', 'PLA filament 1 kg', 'quantity', '10', 'unit_price', '900', 'discount_rate', '0',
                         'tax_code_id', pg_temp.code(v_vat, 'VAT12'), 'warehouse_id', v_main)));
  perform public.save_sales_document(v_vat, null, 'invoice',
    jsonb_build_object('contact_id', (select id from public.contacts where organization_id = v_vat and display_name = 'Sari-Sari Hub'),
                       'document_date', '2026-10-20', 'payment_terms_id', pg_temp.terms(v_vat, 'Net 15')),
    jsonb_build_array(pg_temp.sale(v_vat, v_buds, '6', null, '4000')), true);
  perform public.save_stock_document(v_vat, null, 'transfer_order',
    jsonb_build_object('document_date', '2026-10-22', 'reference', 'DR-0042', 'warehouse_id', v_main, 'to_warehouse_id', v_qc, 'vehicle_id', v_van),
    jsonb_build_array(jsonb_build_object('item_id', v_buds, 'quantity', '10')));
  perform public.save_stock_document(v_vat, null, 'inventory_adjustment',
    jsonb_build_object('document_date', '2026-10-25', 'reference', 'Damaged in transit', 'warehouse_id', v_qc),
    jsonb_build_array(jsonb_build_object('item_id', v_buds, 'quantity', '1', 'direction', 'out')));

  -- The drone frame's BOM (one run makes 2) and production: 4 made, 2 more planned.
  v_bom := (public.save_bom(v_vat, null,
    jsonb_build_object('item_id', (select id from public.items where organization_id = v_vat and name = 'Custom drone frame'),
                       'name', 'Standard', 'output_quantity', '2', 'notes', 'Carbon-look PLA, 4 h print per pair'),
    jsonb_build_array(jsonb_build_object('item_id', v_pla, 'quantity', '0.5')),
    jsonb_build_array(
      jsonb_build_object('process_id', v_print, 'machine_id', (select id from public.fleet_assets where organization_id = v_vat and name = 'Bambu printer 1'), 'quantity', '4'),
      jsonb_build_object('process_id', v_assembly, 'quantity', '1'),
      jsonb_build_object('process_id', (select id from public.processes where organization_id = v_vat and name = 'Packaging'))))).id;
  perform public.save_production_order(v_vat, null,
    jsonb_build_object('document_date', '2026-10-27', 'reference', 'Job 118', 'bom_id', v_bom, 'quantity', '4'), null, null, true);
  perform public.save_production_order(v_vat, null,
    jsonb_build_object('document_date', '2026-11-12', 'reference', 'Job 121', 'bom_id', v_bom, 'quantity', '2'), null, null, false);
  perform set_config('request.jwt.claims', '', true);
end;
$$;

-- Point of sale (Phase 8) at Bayani Trading: the Quezon City store's front counter (cash to Cash
-- on Hand, cards to Undeposited Funds), a USB-C cable for the till, and yesterday's closed session.
do $$
declare
  v_accountant uuid := '22222222-2222-4222-8222-222222222222';
  v_cashier uuid := '55555555-5555-4555-8555-555555555555';
  v_vat uuid := (select id from public.organizations where slug = 'bayani-trading');
  v_register uuid;
  v_session uuid;
  v_cable uuid;
begin
  perform pg_temp.act_as(v_accountant);
  v_register := (public.save_pos_register(v_vat, null, jsonb_build_object(
    'name', 'Front counter', 'warehouse_id', (select id from public.warehouses where organization_id = v_vat and code = 'QC'),
    'cash_account_id', pg_temp.acct(v_vat, '1000'), 'card_account_id', pg_temp.acct(v_vat, '1030'),
    'receipt_footer', 'Thank you for shopping at Bayani!'))).id;
  v_cable := (public.save_item(v_vat, null, jsonb_build_object(
    'name', 'USB-C cable 1 m', 'sku', 'CB-1M', 'barcode', '4800123456789', 'item_type', 'non_inventory', 'unit', 'pc',
    'can_sell', true, 'show_in_pos', true, 'sales_price', '299', 'sales_tax_code_id', pg_temp.code(v_vat, 'VAT12')))).id;
  update public.items set barcode = '4800123000017' where organization_id = v_vat and sku = 'EB-200';

  perform pg_temp.act_as(v_cashier);
  v_session := (public.open_pos_session(v_register, 2000)).id;
  perform public.pos_sale(v_session, jsonb_build_object(
    'lines', jsonb_build_array(jsonb_build_object('item_id', (select id from public.items where organization_id = v_vat and sku = 'EB-200'), 'quantity', '1'),
                               jsonb_build_object('item_id', v_cable, 'quantity', '2')),
    'payment', jsonb_build_object('option', 'cash', 'tendered', '3000')));
  perform public.pos_sale(v_session, jsonb_build_object(
    'lines', jsonb_build_array(jsonb_build_object('item_id', v_cable, 'quantity', '1')),
    'payment', jsonb_build_object('option', (select id::text from public.payment_methods where organization_id = v_vat and name = 'GCash'),
                                  'reference', 'GC-0012345')));
  perform public.close_pos_session(v_session, 2000 + (select total from public.documents where pos_session_id = v_session and payment_method = 'Cash'));
  perform set_config('request.jwt.claims', '', true);
end;
$$;
