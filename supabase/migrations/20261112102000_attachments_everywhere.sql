-- Attachments on every document (Phase 6 follow-up): quotes, sales orders, invoices, sales
-- receipts, credit notes, payments, expenses, purchase orders, bills, vendor credits, journals and
-- transfers. At most 5 files per document, 10 MB each (the bucket limit), and office files and
-- CSV are accepted next to images and PDFs.
--
-- Who may attach is now the "attachments.files.manage" permission (admin, accountant and staff
-- have it; read-only does not), instead of "can create sales or purchase documents", so
-- accountants can attach to journals and transfers.

create or replace function private.user_org_ids_attaching()
returns setof uuid
language sql
stable
security definer
set search_path = ''
as $$
  select private.user_org_ids_with('attachments.files.manage');
$$;

-- The 5-file limit. Locks the document row so two uploads at once can't both be the fifth.
create function private.check_attachment_limit()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform 1 from public.documents where id = new.document_id and organization_id = new.organization_id for update;
  if (select count(*) from public.attachments where document_id = new.document_id and organization_id = new.organization_id) >= 5 then
    raise exception 'A document can have at most 5 attachments' using errcode = 'LF005';
  end if;
  return new;
end;
$$;

create trigger attachments_limit
  before insert on public.attachments
  for each row execute function private.check_attachment_limit();

-- Office files and CSV next to images and PDFs (real Supabase stack only, not PGlite).
do $$
begin
  if to_regclass('storage.buckets') is null then
    return;
  end if;
  update storage.buckets
  set allowed_mime_types = array[
    'image/jpeg', 'image/png', 'image/webp', 'image/heic', 'application/pdf', 'text/csv',
    'application/vnd.ms-excel', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    'application/msword', 'application/vnd.openxmlformats-officedocument.wordprocessingml.document']
  where id = 'attachments';
end;
$$;
