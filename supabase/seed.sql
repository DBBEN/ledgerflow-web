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
