-- Recurring invoices, bills and expenses: schedules copied from a document, runs that catch up
-- and end, drafts or posted documents, auto-send through the outbox, errors that pause a
-- schedule, pause/resume, permissions and tenant isolation.
begin;
\ir _helpers.psql
select plan(22);

select pg_temp.setup_two_orgs();
select pg_temp.put('a', pg_temp.org('org-a'));
select pg_temp.put('cust', pg_temp.customer(pg_temp.get('a'), 'Acme Retail'));
update public.contacts set email = 'ap@acme.test' where id = pg_temp.get('cust');
select pg_temp.put('quiet', pg_temp.customer(pg_temp.get('a'), 'No Email Co'));
select pg_temp.put('sales', pg_temp.account_by_code(pg_temp.get('a'), '4000'));
select pg_temp.put('vat12', pg_temp.tax_code(pg_temp.get('a'), 'VAT12'));
select pg_temp.put('lex', pg_temp.vendor(pg_temp.get('a'), 'Lex Partners'));

select pg_temp.login(pg_temp.uid('staff_a'));
select pg_temp.put('src', (public.save_sales_document(pg_temp.get('a'), null, 'invoice',
  pg_temp.sales_header(pg_temp.get('cust'), '2026-01-15', jsonb_build_object('reference', 'Retainer')),
  jsonb_build_array(pg_temp.sales_line(pg_temp.get('sales'), '1000', pg_temp.get('vat12'))), false)).id);

-- ---------------------------------------------------------------- monthly invoices, posted, 3 times
select pg_temp.put('monthly', (public.save_recurring_schedule(pg_temp.get('a'), null,
  jsonb_build_object('name', 'Acme retainer', 'frequency', 'monthly', 'interval_count', 1, 'start_date', '2026-01-31',
                     'max_occurrences', 3, 'auto_post', true), pg_temp.get('src'))).id);
select is((select status || ' ' || next_run_date || ' ' || document_type || ' ' || (template -> 'header' ->> 'reference')
           from public.recurring_schedules where id = pg_temp.get('monthly')),
          'active 2026-01-31 invoice Retainer', 'a schedule copies the invoice as its template');
select is((select count(*)::int from public.documents where organization_id = pg_temp.get('a') and document_type = 'invoice'), 1,
          'checking the template leaves no document behind');
select pg_temp.logout();

select is(cardinality(private.run_recurring_schedule(pg_temp.get('monthly'), '2026-03-31')), 3, 'a run catches up on every date owed');
select is((select string_agg(document_date || ' ' || number || ' ' || status || ' ' || total::numeric(19,2), ', ' order by document_date)
           from public.documents where recurring_schedule_id = pg_temp.get('monthly')),
          '2026-01-31 INV-00001 open 1120.00, 2026-02-28 INV-00002 open 1120.00, 2026-03-31 INV-00003 open 1120.00',
          'month ends follow the calendar; each invoice is posted with VAT computed on its date');
select is((select status || ' ' || occurrences || ' ' || coalesce(next_run_date::text, '-') from public.recurring_schedules where id = pg_temp.get('monthly')),
          'ended 3 -', 'the schedule ends after its last occurrence');
select is((select count(distinct created_by)::int || ' ' || bool_and(created_by = pg_temp.uid('staff_a'))
           from public.documents where recurring_schedule_id = pg_temp.get('monthly')),
          '1 true', 'documents are created as the member who set up the schedule');
select is((select count(*)::int from public.email_outbox where organization_id = pg_temp.get('a')), 0, 'nothing is emailed unless auto-send is on');

-- ---------------------------------------------------------------- validation and permissions
select pg_temp.login(pg_temp.uid('staff_a'));
select throws_ok(format($q$ select public.save_recurring_schedule(%L, null, %L, %L) $q$, pg_temp.get('a'),
                        jsonb_build_object('frequency', 'monthly', 'start_date', '2026-02-01', 'auto_send', true), pg_temp.get('src')),
                 'LF005', null, 'auto-send needs auto-post');
select throws_ok(format($q$ select public.save_recurring_schedule(%L, null, %L, %L) $q$, pg_temp.get('a'),
                        jsonb_build_object('frequency', 'monthly', 'start_date', '2025-12-01'), pg_temp.get('src')),
                 'LF005', null, 'the template is checked on its first date (before the books start here)');
select pg_temp.logout();

select pg_temp.login(pg_temp.uid('reader_a'));
select throws_ok(format($q$ select public.save_recurring_schedule(%L, null, %L, %L) $q$, pg_temp.get('a'),
                        jsonb_build_object('frequency', 'monthly', 'start_date', '2026-02-01'), pg_temp.get('src')),
                 '42501', null, 'read-only members cannot create schedules');
select pg_temp.logout();

select pg_temp.login(pg_temp.uid('admin_b'));
select is((select count(*)::int from public.recurring_schedules), 0, 'other organizations cannot see the schedules');
select throws_ok(format($q$ select public.set_recurring_schedule_status(%L, 'paused') $q$, pg_temp.get('monthly')),
                 'LF005', null, 'or change them');
select pg_temp.logout();

-- ---------------------------------------------------------------- bills every 2 weeks, as drafts
select pg_temp.login(pg_temp.uid('staff_a'));
select pg_temp.put('bill', (public.save_purchase_document(pg_temp.get('a'), null, 'bill', pg_temp.sales_header(pg_temp.get('lex'), '2026-02-02'),
  jsonb_build_array(jsonb_build_object('description', 'Cleaning', 'quantity', '1', 'unit_price', '5000', 'discount_rate', '0',
    'account_id', pg_temp.account_by_code(pg_temp.get('a'), '6160'), 'tax_code_id', pg_temp.get('vat12'))), true)).id);
select pg_temp.put('biweekly', (public.save_recurring_schedule(pg_temp.get('a'), null,
  jsonb_build_object('frequency', 'weekly', 'interval_count', 2, 'start_date', '2026-02-02', 'end_date', '2026-03-01'),
  pg_temp.get('bill'))).id);
select pg_temp.logout();
select private.run_recurring_schedule(pg_temp.get('biweekly'), '2026-12-31');
select is((select string_agg(document_date || ' ' || status, ', ' order by document_date) from public.documents
           where recurring_schedule_id = pg_temp.get('biweekly')),
          '2026-02-02 draft, 2026-02-16 draft', 'every two weeks until the end date, left as drafts to review');

-- ---------------------------------------------------------------- auto-send
select pg_temp.login(pg_temp.uid('staff_a'));
select pg_temp.put('sent', (public.save_recurring_schedule(pg_temp.get('a'), null,
  jsonb_build_object('frequency', 'monthly', 'start_date', '2026-04-01', 'auto_post', true, 'auto_send', true), pg_temp.get('src'))).id);
select pg_temp.put('src2', (public.save_sales_document(pg_temp.get('a'), null, 'invoice', pg_temp.sales_header(pg_temp.get('quiet'), '2026-04-01'),
  jsonb_build_array(pg_temp.sales_line(pg_temp.get('sales'), '500', pg_temp.get('vat12'))), false)).id);
select pg_temp.put('nomail', (public.save_recurring_schedule(pg_temp.get('a'), null,
  jsonb_build_object('frequency', 'monthly', 'start_date', '2026-04-01', 'auto_post', true, 'auto_send', true), pg_temp.get('src2'))).id);
select pg_temp.logout();
select private.run_recurring_schedule(pg_temp.get('sent'), '2026-04-30');
select private.run_recurring_schedule(pg_temp.get('nomail'), '2026-04-30');
select is((select string_agg(o.kind || ' ' || o.status || ' ' || array_to_string(o.to_addresses, ','), ', ') from public.email_outbox o where o.organization_id = pg_temp.get('a')),
          'document pending ap@acme.test', 'auto-sent invoices wait in the outbox for the scheduled job');
select is((select status || ': ' || error from public.email_messages where document_id in
             (select id from public.documents where recurring_schedule_id = pg_temp.get('nomail'))),
          'failed: Not sent automatically: the customer has no email address', 'a customer without an email is logged as not sent');

select pg_temp.login(pg_temp.uid('staff_a'));
select throws_ok($q$ select * from public.claim_outbox_emails(10) $q$, '42501', null, 'members cannot claim outbox emails');
select pg_temp.logout();
select public.complete_outbox_email((select id from public.claim_outbox_emails(10)), 'Invoice INV-00004', 'mailpit', 'sent', 'abc');
select is((select (d.sent_at is not null) || ' ' || m.status || ' ' || o.status
           from public.email_outbox o join public.documents d on d.id = o.document_id
           join public.email_messages m on m.document_id = d.id),
          'true sent done', 'completing a delivery logs it on the invoice and marks it sent');

-- ---------------------------------------------------------------- errors pause; resume retries
select pg_temp.login(pg_temp.uid('staff_a'));
select pg_temp.put('fragile', (public.save_recurring_schedule(pg_temp.get('a'), null,
  jsonb_build_object('frequency', 'monthly', 'start_date', '2026-05-01', 'auto_post', true), pg_temp.get('src'))).id);
select pg_temp.logout();
update public.contacts set is_active = false where id = pg_temp.get('cust');
select private.run_recurring_schedules(array[pg_temp.get('fragile')]);
select is((select status || ' ' || next_run_date || ' ' || (last_error like '%is archived%')
           from public.recurring_schedules where id = pg_temp.get('fragile')),
          'paused 2026-05-01 true', 'a run that fails pauses the schedule with the reason, creating nothing');
update public.contacts set is_active = true where id = pg_temp.get('cust');
select pg_temp.login(pg_temp.uid('staff_a'));
select is((public.set_recurring_schedule_status(pg_temp.get('fragile'), 'active')).next_run_date, date '2026-05-01',
          'resuming after an error retries the date that failed');
select is((select (public.set_recurring_schedule_status(pg_temp.get('fragile'), 'paused')).status), 'paused', 'a schedule can be paused');
select is((public.set_recurring_schedule_status(pg_temp.get('fragile'), 'active')).next_run_date >= private.org_today(pg_temp.get('a')), true,
          'resuming a paused schedule skips the dates it missed');

select throws_ok(format($q$ select public.delete_recurring_schedule(%L) $q$, pg_temp.get('monthly')), 'LF004', null,
                 'a schedule that made documents cannot be deleted');
select pg_temp.logout();

select * from finish();
rollback;
