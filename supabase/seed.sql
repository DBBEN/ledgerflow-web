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
-- Password: LedgerFlow-demo-2026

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
  v_vat uuid;
  v_nonvat uuid;
begin
  perform pg_temp.seed_user(v_owner, 'owner@ledgerflow.test', 'Andrea Reyes');
  perform pg_temp.seed_user(v_accountant, 'accountant@ledgerflow.test', 'Paolo Mendoza');
  perform pg_temp.seed_user(v_staff, 'staff@ledgerflow.test', 'Jessa Villanueva');
  perform pg_temp.seed_user(v_viewer, 'viewer@ledgerflow.test', 'Carlo Bautista');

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
-- A year of activity for the dashboard: monthly operating expenses (as journals until
-- Purchases ships in Phase 3) and recurring invoices with payments.
-- ---------------------------------------------------------------------------

-- Dr expense / Cr bank journal for a month (amounts vary a little from month to month).
create function pg_temp.expense(p_org uuid, p_date date, p_code text, p_amount numeric, p_ref text) returns void language sql as $$
  select public.save_journal_document(p_org, null, 'journal', p_date, p_ref, null,
    jsonb_build_array(pg_temp.line(p_org, p_code, p_amount::text, '0'), pg_temp.line(p_org, '1020', '0', p_amount::text)), true);
$$;

do $$
declare
  v_owner uuid := '11111111-1111-4111-8111-111111111111';
  v_accountant uuid := '22222222-2222-4222-8222-222222222222';
  v_vat uuid := (select id from public.organizations where slug = 'bayani-trading');
  v_nonvat uuid := (select id from public.organizations where slug = 'lakbay-design');
  v_month date;
  v_inv uuid;
  v_i integer := 0;
  v_mega uuid := (select id from public.contacts where display_name = 'Mega Corp');
  v_kalinga uuid := (select id from public.contacts where display_name = 'Kalinga Exports');
  v_lumina uuid := (select id from public.contacts where display_name = 'Cafe Lumina');
  v_support uuid := (select id from public.items where name = 'Office IT support (monthly)');
  v_crates uuid := (select id from public.items where name = 'Export packing crates');
  v_logo uuid := (select id from public.items where name = 'Logo design package');
begin
  perform pg_temp.act_as(v_accountant);
  for v_month in select generate_series(date '2026-02-01', date '2026-10-01', interval '1 month')::date loop
    v_i := v_i + 1;
    perform pg_temp.expense(v_vat, v_month + 27, '6100', 45000, 'Rent ' || to_char(v_month, 'Mon'));
    perform pg_temp.expense(v_vat, v_month + 14, '6000', 38000 + (v_i % 3) * 1500, 'Payroll ' || to_char(v_month, 'Mon'));
    perform pg_temp.expense(v_vat, v_month + 20, '6110', 9800 + (v_i % 4) * 850, 'Utilities ' || to_char(v_month, 'Mon'));
    perform pg_temp.expense(v_vat, v_month + 9, '6120', 2899, 'Internet ' || to_char(v_month, 'Mon'));
    perform pg_temp.expense(v_vat, v_month + 11, '6150', 3200 + (v_i % 5) * 700, 'Supplies ' || to_char(v_month, 'Mon'));
    if v_i % 2 = 0 then
      perform pg_temp.expense(v_vat, v_month + 17, '6130', 4500 + v_i * 250, 'Deliveries ' || to_char(v_month, 'Mon'));
    end if;
  end loop;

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

  -- Lakbay Design: studio costs and a monthly retainer from Cafe Lumina.
  perform pg_temp.act_as(v_owner);
  v_i := 0;
  for v_month in select generate_series(date '2026-02-01', date '2026-10-01', interval '1 month')::date loop
    v_i := v_i + 1;
    perform pg_temp.expense(v_nonvat, v_month + 4, '6100', 12000, 'Studio rent ' || to_char(v_month, 'Mon'));
    perform pg_temp.expense(v_nonvat, v_month + 19, '6110', 2600 + (v_i % 3) * 300, 'Utilities ' || to_char(v_month, 'Mon'));
    perform pg_temp.expense(v_nonvat, v_month + 9, '6120', 1699, 'Internet ' || to_char(v_month, 'Mon'));
    v_inv := (public.save_sales_document(v_nonvat, null, 'invoice', jsonb_build_object('contact_id', v_lumina, 'document_date', v_month + 2),
      jsonb_build_array(pg_temp.sale(v_nonvat, v_logo, '1')), true)).id;
    perform public.save_customer_payment(v_nonvat, null,
      jsonb_build_object('contact_id', v_lumina, 'document_date', v_month + 5, 'cash_account_id', pg_temp.acct(v_nonvat, '1020'),
        'amount', '15000', 'payment_method', 'GCash'),
      jsonb_build_array(jsonb_build_object('target_document_id', v_inv, 'amount', '15000')));
  end loop;

  perform set_config('request.jwt.claims', '', true);
end;
$$;
