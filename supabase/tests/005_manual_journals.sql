-- Manual journals and opening balances through the RPCs: draft, post, edit (reversal +
-- repost), void, delete draft, permissions, lock date and account restrictions.
begin;
\ir _helpers.psql
select plan(26);

select pg_temp.setup_two_orgs();

create function pg_temp.cash() returns uuid language sql as $$ select pg_temp.account(pg_temp.org('org-a'), 'cash_on_hand') $$;
create function pg_temp.capital() returns uuid language sql as $$ select pg_temp.account(pg_temp.org('org-a'), 'owners_capital') $$;
create function pg_temp.rent() returns uuid language sql as $$ select pg_temp.account_by_code(pg_temp.org('org-a'), '6100') $$;

create function pg_temp.save(p_id uuid, p_date date, p_ref text, p_lines jsonb, p_post boolean) returns public.documents
language sql as $$
  select * from public.save_journal_document(pg_temp.org('org-a'), p_id, 'journal', p_date, p_ref, 'memo', p_lines, p_post);
$$;

create function pg_temp.doc(p_ref text) returns public.documents language sql security definer as $$
  select * from public.documents where organization_id = pg_temp.org('org-a') and reference = p_ref;
$$;

create function pg_temp.entries(p_doc uuid) returns integer language sql security definer as $$
  select count(*)::int from public.journal_entries where document_id = p_doc;
$$;

select pg_temp.login(pg_temp.uid('accountant_a'));

-- Draft
select pg_temp.save(null, date '2026-02-01', 'J1', pg_temp.two_lines(pg_temp.cash(), pg_temp.capital(), '5000.00'), false);
select is((pg_temp.doc('J1')).status, 'draft'::public.document_status, 'saving without posting creates a draft');
select is((pg_temp.doc('J1')).number, null, 'drafts have no number');
select is(pg_temp.entries((pg_temp.doc('J1')).id), 0, 'drafts post nothing to the ledger');

-- Post
select public.post_document((pg_temp.doc('J1')).id);
select is((pg_temp.doc('J1')).status, 'posted'::public.document_status, 'posting changes the status');
select is((pg_temp.doc('J1')).number, 'JV-00001', 'posting assigns the first number');
select is(pg_temp.balance(pg_temp.cash()), 5000.0000::numeric, 'cash is debited');
select is(pg_temp.balance(pg_temp.capital()), -5000.0000::numeric, 'capital is credited');
select is((select balance from public.account_balances where account_id = pg_temp.cash()), 5000.0000::numeric,
          'account_balances reflects the posting for the member');

-- Edit posted: reversal + new entry, balances follow the new amounts
select pg_temp.save((pg_temp.doc('J1')).id, date '2026-02-02', 'J1',
                    pg_temp.two_lines(pg_temp.cash(), pg_temp.capital(), '7500.00'), false);
select is(pg_temp.entries((pg_temp.doc('J1')).id), 3, 'editing a posted journal adds a reversal and a new entry');
select is(pg_temp.balance(pg_temp.cash()), 7500.0000::numeric, 'balances reflect the edited amount');
select is((pg_temp.doc('J1')).number, 'JV-00001', 'editing keeps the number');
select is(
  (select entry_date from public.journal_entries where document_id = (pg_temp.doc('J1')).id and entry_kind = 'reversal'),
  date '2026-02-01', 'the reversal is dated on the original entry''s date'
);

-- Second journal gets the next number; save-and-post in one call
select pg_temp.save(null, date '2026-02-03', 'J2', pg_temp.two_lines(pg_temp.rent(), pg_temp.cash(), '1200.50'), true);
select is((pg_temp.doc('J2')).number, 'JV-00002', 'save-and-post assigns the next number');

-- Void
select public.void_document((pg_temp.doc('J2')).id, 'Entered twice');
select is((pg_temp.doc('J2')).status, 'void'::public.document_status, 'voiding changes the status');
select is(pg_temp.balance(pg_temp.rent()), 0::numeric, 'voiding reverses the effect');
select throws_ok(
  format($q$ select public.void_document(%L) $q$, (pg_temp.doc('J2')).id),
  'LF004', null, 'a void document cannot be voided again'
);

-- Validation
select throws_ok(
  format($q$ select pg_temp.save(null, date '2026-02-04', 'BAD', jsonb_build_array(
            jsonb_build_object('account_id', %L, 'debit', '100', 'credit', '0'),
            jsonb_build_object('account_id', %L, 'debit', '0', 'credit', '90')), true) $q$, pg_temp.cash(), pg_temp.capital()),
  'LF002', null, 'an unbalanced journal cannot be posted'
);
select throws_ok(
  format($q$ select pg_temp.save(null, date '2026-02-04', 'AR', pg_temp.two_lines(%L, %L, '10.00'), false) $q$,
         pg_temp.account(pg_temp.org('org-a'), 'accounts_receivable'), pg_temp.cash()),
  'LF005', null, 'manual journals cannot post to the AR control account'
);
select throws_ok(
  format($q$ select pg_temp.save(null, date '2026-02-04', 'DEC', pg_temp.two_lines(%L, %L, '10.005'), false) $q$,
         pg_temp.cash(), pg_temp.capital()),
  'LF005', null, 'amounts are limited to the currency''s decimal places'
);
select throws_ok(
  format($q$ select pg_temp.save(null, date '2025-12-31', 'EARLY', pg_temp.two_lines(%L, %L, '10.00'), false) $q$,
         pg_temp.cash(), pg_temp.capital()),
  'LF005', null, 'journals cannot be dated before the books start date'
);

-- Delete draft vs posted
select pg_temp.save(null, date '2026-02-05', 'J3', pg_temp.two_lines(pg_temp.cash(), pg_temp.capital(), '1.00'), false);
select lives_ok(format($q$ select public.delete_draft_document(%L) $q$, (pg_temp.doc('J3')).id), 'drafts can be deleted');
select throws_ok(
  format($q$ select public.delete_draft_document(%L) $q$, (pg_temp.doc('J1')).id),
  'LF004', null, 'posted documents cannot be deleted'
);

-- Lock date
select pg_temp.logout();
select pg_temp.login(pg_temp.uid('admin_a'));
select public.set_lock_date(pg_temp.org('org-a'), date '2026-02-28');
select pg_temp.logout();
select pg_temp.login(pg_temp.uid('accountant_a'));
select throws_ok(
  format($q$ select pg_temp.save(%L, date '2026-03-05', 'J1', pg_temp.two_lines(%L, %L, '1.00'), false) $q$,
         (pg_temp.doc('J1')).id, pg_temp.cash(), pg_temp.capital()),
  'LF001', null, 'a posted journal in a locked period cannot be edited, even to a later date'
);
select pg_temp.logout();

-- Permissions
select pg_temp.login(pg_temp.uid('staff_a'));
select throws_ok(
  format($q$ select pg_temp.save(null, date '2026-03-05', 'S1', pg_temp.two_lines(%L, %L, '1.00'), false) $q$,
         pg_temp.cash(), pg_temp.capital()),
  '42501', null, 'Staff cannot create manual journals'
);
select pg_temp.logout();

-- Opening balances: difference goes to Opening Balance Equity, dated the day before books start
select pg_temp.login(pg_temp.uid('admin_a'));
select public.set_lock_date(pg_temp.org('org-a'), null);
select * from public.save_journal_document(
  pg_temp.org('org-a'), null, 'opening_balance', null, 'OB', null,
  jsonb_build_array(jsonb_build_object('account_id', pg_temp.account(pg_temp.org('org-a'), 'default_bank'), 'debit', '25000.00', 'credit', '0')),
  true
);
select is(pg_temp.balance(pg_temp.account(pg_temp.org('org-a'), 'opening_balance_equity')), -25000.0000::numeric,
          'opening balance difference is credited to Opening Balance Equity');
select is((pg_temp.doc('OB')).document_date, date '2025-12-31', 'opening balances are dated the day before the books start');
select pg_temp.logout();

select * from finish();
rollback;
