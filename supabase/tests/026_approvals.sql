-- Approvals: which documents need approval and from what amount, submit (no number, no ledger),
-- approve (posts as dated), reject with a reason, withdraw, edit guard, approver rules,
-- settings validation.
begin;
\ir _helpers.psql
select plan(16);

select pg_temp.setup_two_orgs();
select pg_temp.put('a', pg_temp.org('org-a'));
select pg_temp.put('cust', pg_temp.customer(pg_temp.get('a'), 'Acme Retail'));
select pg_temp.put('lex', pg_temp.vendor(pg_temp.get('a'), 'Lex Partners'));
select pg_temp.put('sales', pg_temp.account_by_code(pg_temp.get('a'), '4000'));
select pg_temp.put('vat12', pg_temp.tax_code(pg_temp.get('a'), 'VAT12'));
update public.organization_settings set approvals = '{"enabled": true, "document_types": ["invoice", "bill"], "min_amount": 10000}'
where organization_id = pg_temp.get('a');

create function pg_temp.invoice(p_price text) returns uuid language sql as $$
  select (public.save_sales_document(pg_temp.get('a'), null, 'invoice', pg_temp.sales_header(pg_temp.get('cust'), '2026-05-04'),
    jsonb_build_array(pg_temp.sales_line(pg_temp.get('sales'), p_price, pg_temp.get('vat12'))), true)).id;
$$;
create function pg_temp.state(p_document uuid) returns text language sql security definer as $$
  select d.status || ' ' || coalesce(d.number, '-') || ' ' || (select count(*) from public.journal_entries where document_id = d.id)
  from public.documents d where d.id = p_document;
$$;

select pg_temp.login(pg_temp.uid('staff_a'));
select pg_temp.put('big', pg_temp.invoice('20000'));
select is(pg_temp.state(pg_temp.get('big')), 'pending_approval - 0', 'staff posting a large invoice sends it for approval: no number, nothing posted');
select is((select (submitted_by = pg_temp.uid('staff_a')) from public.documents where id = pg_temp.get('big')), true, 'the submitter is recorded');
select pg_temp.put('small', pg_temp.invoice('5000'));
select is(pg_temp.state(pg_temp.get('small')), 'open INV-00001 1', 'below the amount it posts directly');
select throws_ok(format($q$ select public.save_sales_document(%L, %L, 'invoice', %L, %L, false) $q$, pg_temp.get('a'), pg_temp.get('big'),
                        pg_temp.sales_header(pg_temp.get('cust'), '2026-05-04'),
                        jsonb_build_array(pg_temp.sales_line(pg_temp.get('sales'), '1', pg_temp.get('vat12')))),
                 'LF004', null, 'a document waiting for approval cannot be edited');
select throws_ok(format($q$ select public.approve_document(%L) $q$, pg_temp.get('big')), '42501', null, 'staff cannot approve');
select pg_temp.logout();

select pg_temp.login(pg_temp.uid('accountant_a'));
select pg_temp.put('own', pg_temp.invoice('30000'));
select is(pg_temp.state(pg_temp.get('own')), 'open INV-00002 1', 'members who can approve post directly');
select public.approve_document(pg_temp.get('big'));
select is(pg_temp.state(pg_temp.get('big')) || ' ' || (select (approved_by = pg_temp.uid('accountant_a'))::text from public.documents where id = pg_temp.get('big')),
          'open INV-00003 1 true', 'approving posts it, numbered then, and records the approver');
select is(pg_temp.entry_of(pg_temp.get('big')), '1100:+22400.00 4000:-20000.00 2200:-2400.00', 'posted as entered');
select throws_ok(format($q$ select public.approve_document(%L) $q$, pg_temp.get('big')), 'LF004', null, 'once');
select pg_temp.logout();

-- Reject and withdraw
select pg_temp.login(pg_temp.uid('staff_a'));
select pg_temp.put('r', pg_temp.invoice('15000'));
select pg_temp.logout();
select pg_temp.login(pg_temp.uid('accountant_a'));
select throws_ok(format($q$ select public.reject_document(%L, '') $q$, pg_temp.get('r')), 'LF005', null, 'a rejection needs a reason');
select is((select r.status::text || ' ' || r.approval_note from public.reject_document(pg_temp.get('r'), 'Wrong customer rate') r),
          'draft Wrong customer rate', 'rejecting returns it to draft with the reason');
select pg_temp.logout();
select pg_temp.login(pg_temp.uid('staff_a'));
select public.post_document(pg_temp.get('r'));
select is((public.withdraw_approval_request(pg_temp.get('r'))).status::text, 'draft', 'the submitter can withdraw it to change it');

-- Bills too; other types not chosen post directly
select pg_temp.put('bill', (public.save_purchase_document(pg_temp.get('a'), null, 'bill', pg_temp.sales_header(pg_temp.get('lex'), '2026-05-05'),
  jsonb_build_array(jsonb_build_object('description', 'Audit', 'quantity', '1', 'unit_price', '50000', 'discount_rate', '0',
    'account_id', pg_temp.account_by_code(pg_temp.get('a'), '6160'), 'tax_code_id', pg_temp.get('vat12'))), true)).id);
select is(pg_temp.state(pg_temp.get('bill')), 'pending_approval - 0', 'a large bill waits for approval');
select pg_temp.put('exp', (public.save_purchase_document(pg_temp.get('a'), null, 'expense',
  pg_temp.sales_header(null, '2026-05-05', jsonb_build_object('cash_account_id', pg_temp.account(pg_temp.get('a'), 'default_bank'))),
  jsonb_build_array(jsonb_build_object('description', 'Supplies', 'quantity', '1', 'unit_price', '50000', 'discount_rate', '0',
    'account_id', pg_temp.account_by_code(pg_temp.get('a'), '6160'), 'tax_code_id', pg_temp.get('vat12'))), true)).id);
select is(split_part(pg_temp.state(pg_temp.get('exp')), ' ', 1), 'posted', 'expenses are not in the list, so they post');
select pg_temp.logout();

update public.organization_settings set approvals = '{"enabled": false, "document_types": ["invoice"], "min_amount": null}'
where organization_id = pg_temp.get('a');
select pg_temp.login(pg_temp.uid('staff_a'));
select is(split_part(pg_temp.state(pg_temp.invoice('90000')), ' ', 1), 'open', 'with approvals off, everything posts');
select pg_temp.logout();

select throws_ok(format($q$ update public.organization_settings set approvals = '{"enabled": true, "document_types": ["journal"]}' where organization_id = %L $q$,
                        pg_temp.get('a')), '23514', null, 'only the supported document types can need approval');

select * from finish();
rollback;
