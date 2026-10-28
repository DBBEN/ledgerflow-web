-- Numbering and posting for manual journals and opening balances: save (draft or posted),
-- post, edit-by-reversal, void and delete draft (ADR-0006, ADR-0007). Phase 2 extends
-- post_document/void_document with sales document types.

-- ---------------------------------------------------------------------------
-- Numbering
-- ---------------------------------------------------------------------------

-- Row-locks the sequence until the transaction ends, so concurrent posts serialize and a
-- rollback gives the number back. Skips numbers already taken (e.g. after an Admin
-- moved the sequence back).
create function private.next_document_number(p_organization_id uuid, p_document_type public.document_type)
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_seq public.document_sequences;
  v_number text;
  v_attempts integer := 0;
begin
  insert into public.document_sequences (organization_id, branch_id, document_type, prefix, padding)
  select p_organization_id, null, d.document_type, d.prefix, d.padding
  from public.document_type_defaults d where d.document_type = p_document_type
  on conflict do nothing;

  loop
    update public.document_sequences
    set next_value = next_value + 1
    where organization_id = p_organization_id and branch_id is null and document_type = p_document_type
    returning * into v_seq;

    v_number := v_seq.prefix || lpad((v_seq.next_value - 1)::text, v_seq.padding, '0');
    exit when not exists (
      select 1 from public.documents
      where organization_id = p_organization_id and document_type = p_document_type and number = v_number
    );
    v_attempts := v_attempts + 1;
    if v_attempts > 1000 then
      raise exception 'Could not find a free document number for %', p_document_type using errcode = 'LF005';
    end if;
  end loop;
  return v_number;
end;
$$;

-- ---------------------------------------------------------------------------
-- Ledger primitives
-- ---------------------------------------------------------------------------

-- Posts the mirror of an entry on the same date and links the two. The lock-date trigger
-- rejects it if that date is locked.
create function private.reverse_entry(p_entry_id uuid)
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
     tax_code_id, branch_id)
  select organization_id, v_reversal, line_no, account_id, credit, debit, fc_credit, fc_debit, description,
         tax_code_id, branch_id
  from public.journal_lines where journal_entry_id = v_entry.id;

  update public.journal_entries set reversed_by_entry_id = v_reversal where id = v_entry.id;
  return v_reversal;
end;
$$;

-- Permission needed for an action on a journal-type document.
create function private.journal_permission(p_document_type public.document_type, p_action text)
returns text
language sql
immutable
set search_path = ''
as $$
  select case
    when p_document_type = 'opening_balance' then 'accountant.opening_balances.manage'
    else 'accountant.journals.' || p_action
  end;
$$;

-- Builds and inserts the journal entry for a journal or opening-balance document. For
-- opening balances, any difference goes to Opening Balance Equity.
create function private.post_journal_entry(p_document public.documents)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_entry uuid;
  v_debit numeric;
  v_credit numeric;
  v_count integer;
  v_obe uuid;
begin
  select count(*), coalesce(sum(debit), 0), coalesce(sum(credit), 0) into v_count, v_debit, v_credit
  from public.document_lines where document_id = p_document.id;

  if p_document.document_type = 'journal' then
    if v_count < 2 then
      raise exception 'A journal needs at least two lines' using errcode = 'LF005';
    end if;
    if v_debit <> v_credit then
      raise exception 'Debits (%) and credits (%) must be equal', v_debit, v_credit using errcode = 'LF002';
    end if;
  elsif v_count < 1 then
    raise exception 'Enter at least one opening balance' using errcode = 'LF005';
  end if;

  insert into public.journal_entries
    (organization_id, document_id, entry_kind, entry_date, currency_code, exchange_rate, memo)
  values (p_document.organization_id, p_document.id, 'original', p_document.document_date, p_document.currency_code,
          p_document.exchange_rate, coalesce(p_document.notes, p_document.reference))
  returning id into v_entry;

  insert into public.journal_lines
    (organization_id, journal_entry_id, line_no, account_id, debit, credit, fc_debit, fc_credit, description,
     tax_code_id, document_line_id, branch_id)
  select organization_id, v_entry, line_no, account_id,
         round(debit * p_document.exchange_rate, 2), round(credit * p_document.exchange_rate, 2),
         debit, credit, description, tax_code_id, id, branch_id
  from public.document_lines where document_id = p_document.id
  order by line_no;

  if p_document.document_type = 'opening_balance' and v_debit <> v_credit then
    select id into v_obe from public.accounts
    where organization_id = p_document.organization_id and system_key = 'opening_balance_equity';
    insert into public.journal_lines
      (organization_id, journal_entry_id, line_no, account_id, debit, credit, fc_debit, fc_credit, description)
    values (p_document.organization_id, v_entry, v_count + 1, v_obe,
            greatest(v_credit - v_debit, 0), greatest(v_debit - v_credit, 0),
            greatest(v_credit - v_debit, 0), greatest(v_debit - v_credit, 0),
            'Opening balance offset');
  end if;

  return v_entry;
end;
$$;

-- ---------------------------------------------------------------------------
-- save_journal_document: create or update a manual journal / opening balance.
--   p_lines: [{ "account_id": uuid, "description": text, "debit": "100.00", "credit": "0" }, ...]
--   p_post: post after saving (drafts). Saving an already-posted document re-posts it
--   (reversal of the current entry + new entry).
-- ---------------------------------------------------------------------------

create function public.save_journal_document(
  p_organization_id uuid,
  p_document_id uuid,
  p_document_type public.document_type,
  p_document_date date,
  p_reference text,
  p_notes text,
  p_lines jsonb,
  p_post boolean default false
)
returns public.documents
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_org public.organizations;
  v_doc public.documents;
  v_minor smallint;
  v_branch uuid;
  v_date date := p_document_date;
  v_was_posted boolean := false;
  r record;
begin
  if p_document_type not in ('journal', 'opening_balance') then
    raise exception 'save_journal_document only handles journals and opening balances' using errcode = 'LF005';
  end if;
  perform private.require_permission(p_organization_id, private.journal_permission(p_document_type, 'create'));

  select * into v_org from public.organizations where id = p_organization_id;
  select minor_units into v_minor from public.currencies where code = v_org.base_currency;

  if p_document_type = 'opening_balance' then
    v_date := v_org.books_start_date - 1;
  elsif v_date is null or v_date < v_org.books_start_date then
    raise exception 'Journal date must be on or after the books start date (%)', v_org.books_start_date
      using errcode = 'LF005';
  end if;

  if jsonb_typeof(coalesce(p_lines, '[]')) <> 'array' then
    raise exception 'Lines must be an array' using errcode = 'LF005';
  end if;

  -- Validate lines before touching anything.
  for r in
    select e.ord, x.account_id, x.debit, x.credit, a.id as found_account, a.is_active, a.allow_manual_posting,
           a.account_subtype, a.name as account_name
    from jsonb_array_elements(coalesce(p_lines, '[]')) with ordinality as e (value, ord)
    cross join lateral jsonb_to_record(e.value) as x (account_id uuid, description text, debit numeric, credit numeric)
    left join public.accounts a on a.id = x.account_id and a.organization_id = p_organization_id
  loop
    if r.found_account is null then
      raise exception 'Line %: choose an account', r.ord using errcode = 'LF005';
    end if;
    if not r.is_active then
      raise exception 'Line %: account "%" is archived', r.ord, r.account_name using errcode = 'LF005';
    end if;
    if p_document_type = 'journal' and not r.allow_manual_posting then
      raise exception 'Line %: account "%" only accepts postings from documents', r.ord, r.account_name
        using errcode = 'LF005';
    end if;
    if p_document_type = 'opening_balance' and r.account_subtype in ('accounts_receivable', 'accounts_payable') then
      raise exception 'Line %: enter opening receivables and payables as opening invoices and bills', r.ord
        using errcode = 'LF005';
    end if;
    if coalesce(r.debit, 0) < 0 or coalesce(r.credit, 0) < 0
       or (coalesce(r.debit, 0) = 0) = (coalesce(r.credit, 0) = 0) then
      raise exception 'Line %: enter either a debit or a credit greater than zero', r.ord using errcode = 'LF005';
    end if;
    if coalesce(r.debit, 0) <> round(coalesce(r.debit, 0), v_minor)
       or coalesce(r.credit, 0) <> round(coalesce(r.credit, 0), v_minor) then
      raise exception 'Line %: amounts can have at most % decimal places', r.ord, v_minor using errcode = 'LF005';
    end if;
  end loop;

  select id into v_branch from public.branches where organization_id = p_organization_id and is_head_office;

  if p_document_id is null then
    if p_document_type = 'opening_balance' and exists (
      select 1 from public.documents
      where organization_id = p_organization_id and document_type = 'opening_balance' and status <> 'void'
    ) then
      raise exception 'Opening balances already exist; edit them instead' using errcode = 'LF005';
    end if;

    insert into public.documents
      (organization_id, document_type, status, document_date, reference, notes, branch_id, currency_code, is_opening)
    values (p_organization_id, p_document_type, 'draft', v_date, nullif(trim(p_reference), ''),
            nullif(trim(p_notes), ''), v_branch, v_org.base_currency, p_document_type = 'opening_balance')
    returning * into v_doc;
  else
    select * into v_doc from public.documents where id = p_document_id for update;
    if not found or v_doc.organization_id <> p_organization_id or v_doc.document_type <> p_document_type then
      raise exception 'Document not found' using errcode = 'LF005';
    end if;
    if v_doc.status not in ('draft', 'posted') then
      raise exception 'A % document cannot be edited', v_doc.status using errcode = 'LF004';
    end if;
    v_was_posted := v_doc.status = 'posted';
    if v_was_posted then
      perform private.require_permission(p_organization_id, private.journal_permission(p_document_type, 'post'));
    end if;

    update public.documents
    set document_date = v_date, reference = nullif(trim(p_reference), ''), notes = nullif(trim(p_notes), '')
    where id = v_doc.id
    returning * into v_doc;

    delete from public.document_lines where document_id = v_doc.id;
  end if;

  insert into public.document_lines (organization_id, document_id, line_no, account_id, description, debit, credit, branch_id)
  select p_organization_id, v_doc.id, e.ord, x.account_id, nullif(trim(x.description), ''),
         coalesce(x.debit, 0), coalesce(x.credit, 0), v_branch
  from jsonb_array_elements(coalesce(p_lines, '[]')) with ordinality as e (value, ord)
  cross join lateral jsonb_to_record(e.value) as x (account_id uuid, description text, debit numeric, credit numeric);

  update public.documents
  set total = (select coalesce(sum(debit), 0) from public.document_lines where document_id = v_doc.id)
  where id = v_doc.id
  returning * into v_doc;

  if v_was_posted then
    perform private.reverse_entry(v_doc.current_entry_id);
    update public.documents set current_entry_id = private.post_journal_entry(v_doc)
    where id = v_doc.id returning * into v_doc;
  elsif p_post then
    v_doc := public.post_document(v_doc.id);
  end if;

  return v_doc;
end;
$$;

-- ---------------------------------------------------------------------------
-- post_document / void_document / delete_draft_document
-- ---------------------------------------------------------------------------

create function public.post_document(p_document_id uuid)
returns public.documents
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_doc public.documents;
  v_entry uuid;
begin
  select * into v_doc from public.documents where id = p_document_id for update;
  if not found or not private.is_member(v_doc.organization_id) then
    raise exception 'Document not found' using errcode = 'LF005';
  end if;
  if v_doc.document_type not in ('journal', 'opening_balance') then
    raise exception 'Posting % documents is not available yet', v_doc.document_type using errcode = 'LF005';
  end if;
  perform private.require_permission(v_doc.organization_id, private.journal_permission(v_doc.document_type, 'post'));
  if v_doc.status <> 'draft' then
    raise exception 'Only drafts can be posted (this document is %)', v_doc.status using errcode = 'LF004';
  end if;

  v_entry := private.post_journal_entry(v_doc);

  update public.documents
  set status = 'posted',
      number = coalesce(number, private.next_document_number(organization_id, document_type)),
      current_entry_id = v_entry,
      posted_at = now(),
      posted_by = (select auth.uid())
  where id = v_doc.id
  returning * into v_doc;
  return v_doc;
end;
$$;

create function public.void_document(p_document_id uuid, p_reason text default null)
returns public.documents
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_doc public.documents;
begin
  select * into v_doc from public.documents where id = p_document_id for update;
  if not found or not private.is_member(v_doc.organization_id) then
    raise exception 'Document not found' using errcode = 'LF005';
  end if;
  if v_doc.document_type not in ('journal', 'opening_balance') then
    raise exception 'Voiding % documents is not available yet', v_doc.document_type using errcode = 'LF005';
  end if;
  perform private.require_permission(v_doc.organization_id, private.journal_permission(v_doc.document_type, 'void'));
  if v_doc.status <> 'posted' then
    raise exception 'Only posted documents can be voided (this document is %)', v_doc.status using errcode = 'LF004';
  end if;

  perform private.reverse_entry(v_doc.current_entry_id);

  update public.documents
  set status = 'void', voided_at = now(), voided_by = (select auth.uid()), void_reason = nullif(trim(p_reason), '')
  where id = v_doc.id
  returning * into v_doc;
  return v_doc;
end;
$$;

create function public.delete_draft_document(p_document_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_doc public.documents;
begin
  select * into v_doc from public.documents where id = p_document_id for update;
  if not found or not private.is_member(v_doc.organization_id) then
    raise exception 'Document not found' using errcode = 'LF005';
  end if;
  if v_doc.document_type not in ('journal', 'opening_balance') then
    raise exception 'Deleting % documents is not available yet', v_doc.document_type using errcode = 'LF005';
  end if;
  perform private.require_permission(v_doc.organization_id, private.journal_permission(v_doc.document_type, 'create'));
  if v_doc.status <> 'draft' then
    raise exception 'Only drafts can be deleted; void the document instead' using errcode = 'LF004';
  end if;
  delete from public.documents where id = v_doc.id;
end;
$$;

revoke execute on function
  public.save_journal_document(uuid, uuid, public.document_type, date, text, text, jsonb, boolean),
  public.post_document(uuid),
  public.void_document(uuid, text),
  public.delete_draft_document(uuid)
from public, anon;

grant execute on function
  public.save_journal_document(uuid, uuid, public.document_type, date, text, text, jsonb, boolean),
  public.post_document(uuid),
  public.void_document(uuid, text),
  public.delete_draft_document(uuid)
to authenticated;
