-- Payment reminders: which unpaid invoices get one and when, once only, the latest of several
-- due together, opt-outs and missing emails, settings validation and permissions.
begin;
\ir _helpers.psql
select plan(10);

select pg_temp.setup_two_orgs();
select pg_temp.put('a', pg_temp.org('org-a'));
select pg_temp.put('sales', pg_temp.account_by_code(pg_temp.get('a'), '4000'));
select pg_temp.put('vat12', pg_temp.tax_code(pg_temp.get('a'), 'VAT12'));
select pg_temp.put('acme', pg_temp.customer(pg_temp.get('a'), 'Acme Retail'));
select pg_temp.put('quiet', pg_temp.customer(pg_temp.get('a'), 'No Reminders Co'));
select pg_temp.put('noemail', pg_temp.customer(pg_temp.get('a'), 'No Email Co'));
update public.contacts set email = 'ap@acme.test' where id = pg_temp.get('acme');
update public.contacts set email = 'ap@quiet.test', send_reminders = false where id = pg_temp.get('quiet');
-- The job covers every organization: keep demo data (when seeded) out of this test.
update public.organization_settings set payment_reminders = '{"enabled": false, "days": []}' where organization_id <> pg_temp.get('a');
update public.organization_settings set payment_reminders = '{"enabled": true, "days": [-3, 7]}' where organization_id = pg_temp.get('a');

create function pg_temp.today() returns date language sql security definer as $$ select private.org_today(pg_temp.get('a')) $$;
-- A posted invoice dated 40 days ago with the given due date, for the customer.
create function pg_temp.invoice(p_customer uuid, p_due date, p_ref text) returns uuid language sql as $$
  select (public.save_sales_document(pg_temp.get('a'), null, 'invoice',
    pg_temp.sales_header(p_customer, (pg_temp.today() - 40)::text, jsonb_build_object('due_date', p_due, 'reference', p_ref)),
    jsonb_build_array(pg_temp.sales_line(pg_temp.get('sales'), '1000', pg_temp.get('vat12'))), true)).id;
$$;
create function pg_temp.reminded() returns text language sql security definer as $$
  select coalesce(string_agg(d.reference || '@' || p.offset_days, ', ' order by d.reference), '-')
  from public.payment_reminders p join public.documents d on d.id = p.document_id;
$$;

select pg_temp.login(pg_temp.uid('accountant_a'));
select pg_temp.invoice(pg_temp.get('acme'), pg_temp.today() + 3, 'due-in-3');
select pg_temp.invoice(pg_temp.get('acme'), pg_temp.today() - 10, 'overdue-10');
select pg_temp.invoice(pg_temp.get('acme'), pg_temp.today() - 20, 'overdue-20');
select pg_temp.invoice(pg_temp.get('quiet'), pg_temp.today() + 3, 'opted-out');
select pg_temp.invoice(pg_temp.get('noemail'), pg_temp.today() + 3, 'no-email');
select pg_temp.put('paid', pg_temp.invoice(pg_temp.get('acme'), pg_temp.today() + 3, 'paid'));
select public.save_customer_payment(pg_temp.get('a'), null,
  jsonb_build_object('contact_id', pg_temp.get('acme'), 'document_date', pg_temp.today() - 1, 'cash_account_id',
                     pg_temp.account(pg_temp.get('a'), 'default_bank'), 'amount', '1120'),
  jsonb_build_array(jsonb_build_object('target_document_id', pg_temp.get('paid'), 'amount', '1120')));
select throws_ok($q$ select public.queue_payment_reminders() $q$, '42501', null, 'members cannot run the reminder job');
select pg_temp.logout();

select is(public.queue_payment_reminders(), 2, 'two reminders are due today');
select is(pg_temp.reminded(), 'due-in-3@-3, overdue-10@7',
          '3 days before the due date, and 7 days after (sent up to 3 days late when the job missed a day)');
select is((select string_agg(kind || ' ' || array_to_string(to_addresses, ','), ', ') from public.email_outbox where organization_id = pg_temp.get('a')), 'reminder ap@acme.test, reminder ap@acme.test',
          'they wait in the outbox for the customer''s email address');
select is(public.queue_payment_reminders(), 0, 'each reminder is sent once');

-- Several days due at once: only the latest goes
update public.organization_settings set payment_reminders = '{"enabled": true, "days": [0, 1]}' where organization_id = pg_temp.get('a');
select pg_temp.login(pg_temp.uid('accountant_a'));
select pg_temp.invoice(pg_temp.get('acme'), pg_temp.today() - 2, 'two-due');
select pg_temp.logout();
select is(public.queue_payment_reminders(), 1, 'one reminder when two of its days have passed');
select is((select string_agg(offset_days::text, ',') from public.payment_reminders p join public.documents d on d.id = p.document_id
           where d.reference = 'two-due'), '1', 'the most recent one');

update public.organization_settings set payment_reminders = '{"enabled": false, "days": [-3, 7]}' where organization_id = pg_temp.get('a');
select pg_temp.login(pg_temp.uid('accountant_a'));
select pg_temp.invoice(pg_temp.get('acme'), pg_temp.today() + 3, 'disabled');
select pg_temp.logout();
select is(public.queue_payment_reminders(), 0, 'nothing is sent while reminders are off');

select throws_ok(format($q$ update public.organization_settings set payment_reminders = '{"enabled": true, "days": [400]}' where organization_id = %L $q$,
                        pg_temp.get('a')), '23514', null, 'reminder days stay within a year after the due date');
select throws_ok(format($q$ update public.organization_settings set payment_reminders = '{"enabled": true, "days": [1, 1]}' where organization_id = %L $q$,
                        pg_temp.get('a')), '23514', null, 'and are distinct');

select * from finish();
rollback;
