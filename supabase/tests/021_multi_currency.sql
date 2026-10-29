-- Multi-currency: exchange rates, foreign-currency invoices, bills, payments, credits and
-- refunds posted in pesos at their rates with the dollar amounts on each line; realized
-- exchange gains and losses; 2307 in pesos; aging in both currencies; guards.
begin;
\ir _helpers.psql
select plan(26);

select pg_temp.setup_two_orgs();
select pg_temp.put('a', pg_temp.org('org-a'));
update public.organization_settings set withholding_enabled = true where organization_id = pg_temp.get('a');
select pg_temp.put('usd', pg_temp.customer(pg_temp.get('a'), 'Globex LLC', true));
update public.contacts set currency_code = 'USD' where id = pg_temp.get('usd');
select pg_temp.put('vusd', pg_temp.vendor(pg_temp.get('a'), 'Cloudhost Inc.', 'non_vat'));
update public.contacts set currency_code = 'USD' where id = pg_temp.get('vusd');
select pg_temp.put('sales', pg_temp.account_by_code(pg_temp.get('a'), '4000'));
select pg_temp.put('vat0', pg_temp.tax_code(pg_temp.get('a'), 'VAT0'));
select pg_temp.put('vat12', pg_temp.tax_code(pg_temp.get('a'), 'VAT12'));
select pg_temp.put('wc160', pg_temp.tax_code(pg_temp.get('a'), 'WC160'));
select pg_temp.put('bank', pg_temp.account(pg_temp.get('a'), 'default_bank'));

-- The entry's totals: base debit − credit and document-currency debit − credit.
create function pg_temp.off_by(p_document uuid) returns text language sql security definer as $$
  select sum(jl.debit - jl.credit)::numeric(19,2) || '/' || sum(jl.fc_debit - jl.fc_credit)::numeric(19,2)
  from public.documents d join public.journal_lines jl on jl.journal_entry_id = d.current_entry_id where d.id = p_document;
$$;
create function pg_temp.entry_fc(p_document uuid) returns text language sql security definer as $$
  select string_agg(a.code || ':' || (jl.fc_debit - jl.fc_credit)::numeric(19,2), ' ' order by jl.line_no)
  from public.documents d join public.journal_lines jl on jl.journal_entry_id = d.current_entry_id
  join public.accounts a on a.id = jl.account_id where d.id = p_document;
$$;

-- ---------------------------------------------------------------- exchange rates
select pg_temp.login(pg_temp.uid('accountant_a'));
insert into public.exchange_rates (organization_id, currency_code, rate_date, rate)
values (pg_temp.get('a'), 'USD', '2026-03-01', 56), (pg_temp.get('a'), 'USD', '2026-04-01', 58);
select is((select public.exchange_rate_on(pg_temp.get('a'), 'USD', '2026-03-31') || ' ' || public.exchange_rate_on(pg_temp.get('a'), 'USD', '2026-04-15')
           || ' ' || coalesce(public.exchange_rate_on(pg_temp.get('a'), 'USD', '2026-02-15')::text, '-') || ' ' || public.exchange_rate_on(pg_temp.get('a'), 'PHP', '2026-02-15')),
          '56.0000000000 58.0000000000 - 1', 'the rate on a date is the latest recorded on or before it; the base currency is 1');
select throws_ok(format($q$ insert into public.exchange_rates (organization_id, currency_code, rate_date, rate) values (%L, 'PHP', '2026-03-01', 1) $q$,
                        pg_temp.get('a')), 'LF005', null, 'the base currency takes no rate');
select pg_temp.logout();
select pg_temp.login(pg_temp.uid('staff_a'));
select throws_ok(format($q$ insert into public.exchange_rates (organization_id, currency_code, rate_date, rate) values (%L, 'EUR', '2026-03-01', 60) $q$,
                        pg_temp.get('a')), '42501', null, 'staff cannot record rates');
select pg_temp.logout();

-- ---------------------------------------------------------------- a dollar invoice, paid at a better rate
select pg_temp.login(pg_temp.uid('accountant_a'));
select pg_temp.put('i1', (public.save_sales_document(pg_temp.get('a'), null, 'invoice', pg_temp.sales_header(pg_temp.get('usd'), '2026-03-15'),
  jsonb_build_array(pg_temp.sales_line(pg_temp.get('sales'), '1000', pg_temp.get('vat0'))), true)).id);
select is((select currency_code || ' ' || exchange_rate::numeric(19,4) || ' ' || total::numeric(19,2) || ' ' || balance_due::numeric(19,2) || ' ' || status
           from public.documents where id = pg_temp.get('i1')),
          'USD 56.0000 1000.00 1000.00 open', 'a Globex invoice is in dollars at the rate recorded for its date');
select is(pg_temp.entry_of(pg_temp.get('i1')) || ' | ' || pg_temp.entry_fc(pg_temp.get('i1')),
          '1100:+56000.00 4000:-56000.00 | 1100:1000.00 4000:-1000.00', 'it posts in pesos, with the dollars on each line');

select throws_ok(format($q$ select public.save_sales_document(%L, null, 'invoice', %L, %L, true) $q$, pg_temp.get('a'),
                        pg_temp.sales_header(pg_temp.get('usd'), '2026-02-10'),
                        jsonb_build_array(pg_temp.sales_line(pg_temp.get('sales'), '10', pg_temp.get('vat0')))),
                 'LF005', null, 'without a rate for the date, one must be entered');

select pg_temp.put('p1', (public.save_customer_payment(pg_temp.get('a'), null,
  jsonb_build_object('contact_id', pg_temp.get('usd'), 'document_date', '2026-04-10', 'cash_account_id', pg_temp.get('bank'), 'amount', '1000'),
  jsonb_build_array(jsonb_build_object('target_document_id', pg_temp.get('i1'), 'amount', '1000')))).id);
select is(pg_temp.entry_of(pg_temp.get('p1')), '1100:-56000.00 1020:+58000.00 4900:-2000.00',
          'paid at 58: the bank gets 58,000, AR clears at 56,000, 2,000 realized gain');
select is((select status || ' ' || balance_due::numeric(19,2) from public.documents where id = pg_temp.get('i1')),
          'paid 0.00', 'the invoice is paid');
select is((select fx_gain_loss::numeric(19,2) from public.allocations where source_document_id = pg_temp.get('p1')), 2000.00,
          'the gain is kept on the allocation');
select is(pg_temp.off_by(pg_temp.get('p1')), '0.00/0.00', 'the payment entry balances in both currencies');

-- ---------------------------------------------------------------- odd rate, VAT, two partial payments
select pg_temp.put('i2', (public.save_sales_document(pg_temp.get('a'), null, 'invoice',
  pg_temp.sales_header(pg_temp.get('usd'), '2026-03-20', jsonb_build_object('exchange_rate', '56.1234')),
  jsonb_build_array(pg_temp.sales_line(pg_temp.get('sales'), '333.33', pg_temp.get('vat12'))), true)).id);
select is(pg_temp.entry_of(pg_temp.get('i2')) || ' | ' || pg_temp.entry_fc(pg_temp.get('i2')),
          '1100:+20952.55 4000:-18707.61 2200:-2244.94 | 1100:373.33 4000:-333.33 2200:-40.00',
          'each line converts at the entered rate and the receivable is their sum');
select public.save_customer_payment(pg_temp.get('a'), null,
  jsonb_build_object('contact_id', pg_temp.get('usd'), 'document_date', '2026-04-02', 'cash_account_id', pg_temp.get('bank'),
                     'amount', '200', 'exchange_rate', '55'),
  jsonb_build_array(jsonb_build_object('target_document_id', pg_temp.get('i2'), 'amount', '200')));
select is((select balance_due::numeric(19,2) || ' ' || status || ' ' || private.open_base_balance(pg_temp.get('i2'))::numeric(19,2)
           from public.documents where id = pg_temp.get('i2')),
          '173.33 partially_paid 9727.87', 'a partial payment settles 200 dollars at the invoice rate (11,224.68)');
select public.save_customer_payment(pg_temp.get('a'), null,
  jsonb_build_object('contact_id', pg_temp.get('usd'), 'document_date', '2026-04-03', 'cash_account_id', pg_temp.get('bank'),
                     'amount', '173.33', 'exchange_rate', '55'),
  jsonb_build_array(jsonb_build_object('target_document_id', pg_temp.get('i2'), 'amount', '173.33')));
select is((select status || ' ' || private.open_balance(pg_temp.get('i2')) || ' ' || private.open_base_balance(pg_temp.get('i2'))
           from public.documents where id = pg_temp.get('i2')),
          'paid 0.0000 0.0000', 'the last payment clears what is left in pesos too: no stray centavos');
select is((select sum(fx_gain_loss)::numeric(19,2) from public.allocations where target_document_id = pg_temp.get('i2')), -419.40,
          'paid at 55 against 56.1234: a realized loss of 419.40');

-- ---------------------------------------------------------------- withholding converts at the payment rate
select pg_temp.put('i3', (public.save_sales_document(pg_temp.get('a'), null, 'invoice', pg_temp.sales_header(pg_temp.get('usd'), '2026-03-25'),
  jsonb_build_array(pg_temp.sales_line(pg_temp.get('sales'), '500', pg_temp.get('vat0'), pg_temp.get('wc160'))), true)).id);
select pg_temp.put('p3', (public.save_customer_payment(pg_temp.get('a'), null,
  jsonb_build_object('contact_id', pg_temp.get('usd'), 'document_date', '2026-04-05', 'cash_account_id', pg_temp.get('bank'), 'amount', '490'),
  jsonb_build_array(jsonb_build_object('target_document_id', pg_temp.get('i3'), 'amount', '500', 'withholding_amount', '10',
                                       'withholding_code_id', pg_temp.get('wc160'))))).id);
select is(pg_temp.entry_of(pg_temp.get('p3')), '1100:-28000.00 1320:+580.00 1020:+28420.00 4900:-1000.00',
          'withheld 10 dollars = 580 pesos of CWT; the rest is cash; the gain is on the whole 500');
select is((select l.income_payment::numeric(19,2) || '/' || l.tax_withheld::numeric(19,2) from public.withholding_certificate_lines l
           join public.allocations al on al.id = l.allocation_id where al.source_document_id = pg_temp.get('p3')),
          '29000.00/580.00', 'the expected 2307 is in pesos');

-- ---------------------------------------------------------------- credit note applied across rates, refund
select pg_temp.put('i4', (public.save_sales_document(pg_temp.get('a'), null, 'invoice', pg_temp.sales_header(pg_temp.get('usd'), '2026-03-28'),
  jsonb_build_array(pg_temp.sales_line(pg_temp.get('sales'), '500', pg_temp.get('vat0'))), true)).id);
select pg_temp.put('cn', (public.save_sales_document(pg_temp.get('a'), null, 'credit_note', pg_temp.sales_header(pg_temp.get('usd'), '2026-04-05'),
  jsonb_build_array(pg_temp.sales_line(pg_temp.get('sales'), '150', pg_temp.get('vat0'))), true)).id);
select public.apply_credit(pg_temp.get('cn'), jsonb_build_array(jsonb_build_object('target_document_id', pg_temp.get('i4'), 'amount', '100')), '2026-04-06');
select is((select string_agg(a.code || ':' || (jl.debit - jl.credit)::numeric(19,2), ' ' order by jl.line_no)
           from public.allocations al join public.journal_lines jl on jl.journal_entry_id = al.journal_entry_id
           join public.accounts a on a.id = jl.account_id where al.source_document_id = pg_temp.get('cn')),
          '1100:5800.00 1100:-5600.00 4900:-200.00', 'a credit at 58 applied to an invoice at 56: the difference is realized');
select is((select balance_due::numeric(19,2) || ' ' || status from public.documents where id = pg_temp.get('i4')), '400.00 partially_paid',
          'the invoice owes 400 dollars');
select pg_temp.put('rf', (public.refund_credit(pg_temp.get('cn'), jsonb_build_object('document_date', '2026-04-20', 'cash_account_id', pg_temp.get('bank'),
  'amount', '50', 'exchange_rate', '57'))).id);
select is(pg_temp.entry_of(pg_temp.get('rf')), '1100:+2900.00 1020:-2850.00 4900:-50.00',
          'refunding 50 dollars at 57 of a credit booked at 58');

-- ---------------------------------------------------------------- vendor side
select pg_temp.put('b1', (public.save_purchase_document(pg_temp.get('a'), null, 'bill', pg_temp.sales_header(pg_temp.get('vusd'), '2026-03-15'),
  jsonb_build_array(jsonb_build_object('description', 'Hosting', 'quantity', '1', 'unit_price', '500', 'discount_rate', '0',
    'account_id', pg_temp.account_by_code(pg_temp.get('a'), '6160'))), true)).id);
select is(pg_temp.entry_of(pg_temp.get('b1')), '2000:-28000.00 6160:+28000.00', 'a dollar bill from a non-VAT supplier, in pesos at 56');
select pg_temp.put('vp', (public.save_vendor_payment(pg_temp.get('a'), null,
  jsonb_build_object('contact_id', pg_temp.get('vusd'), 'document_date', '2026-04-10', 'cash_account_id', pg_temp.get('bank'), 'amount', '500'),
  jsonb_build_array(jsonb_build_object('target_document_id', pg_temp.get('b1'), 'amount', '500')))).id);
select is(pg_temp.entry_of(pg_temp.get('vp')), '2000:+28000.00 1020:-29000.00 4900:+1000.00', 'paid at 58: a 1,000 realized loss');

-- ---------------------------------------------------------------- reports and guards
select is((select total::numeric(19,2) || ' ' || balance::numeric(19,2) || ' ' || currency_code || ' ' || total_fc::numeric(19,2) || ' ' || balance_fc::numeric(19,2)
           from public.ar_aging(pg_temp.get('a'), '2026-04-30') where document_id = pg_temp.get('i4')),
          '28000.00 22400.00 USD 500.00 400.00', 'AR aging shows pesos and the invoice currency');
select is((select sum(balance) from public.ar_aging(pg_temp.get('a'), '2026-12-31')), pg_temp.ar_balance(pg_temp.get('a')),
          'and still adds up to the AR account');
select is((select amount::numeric(19,2) from public.sales_lines_report(pg_temp.get('a'), '2026-03-01', '2026-03-31') where document_id = pg_temp.get('i1')),
          56000.00, 'sales by item converts to pesos');

select throws_ok(format($q$ select public.save_sales_document(%L, %L, 'invoice', %L, %L, false) $q$, pg_temp.get('a'), pg_temp.get('i4'),
                        pg_temp.sales_header(pg_temp.get('usd'), '2026-03-28', jsonb_build_object('exchange_rate', '57')),
                        jsonb_build_array(pg_temp.sales_line(pg_temp.get('sales'), '500', pg_temp.get('vat0')))),
                 'LF004', null, 'the rate of an invoice with credits applied cannot change');
select pg_temp.logout();

select pg_temp.login(pg_temp.uid('admin_a'));
select throws_ok(format($q$ select public.save_contact(%L, %L, %L) $q$, pg_temp.get('a'), pg_temp.get('usd'),
                        jsonb_build_object('display_name', 'Globex LLC', 'currency_code', 'PHP', 'is_customer', true)),
                 'LF004', null, 'a contact''s currency is fixed once it has documents');
select pg_temp.logout();

select * from finish();
rollback;
