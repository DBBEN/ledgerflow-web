import "server-only";
import { createClient } from "@/lib/supabase/server";
import type { Enums } from "@/lib/db.types";

export type JournalListItem = {
  id: string;
  number: string | null;
  status: Enums<"document_status">;
  documentDate: string;
  reference: string | null;
  notes: string | null;
  total: string;
};

export async function listJournals(organizationId: string, status?: Enums<"document_status">): Promise<JournalListItem[]> {
  const supabase = await createClient();
  let query = supabase
    .from("documents")
    .select("id, number, status, document_date, reference, notes, total::text")
    .eq("organization_id", organizationId)
    .eq("document_type", "journal")
    .order("document_date", { ascending: false })
    .order("created_at", { ascending: false })
    .limit(200);
  if (status) query = query.eq("status", status);
  const { data, error } = await query;
  if (error) throw error;
  return (data ?? []).map((d) => ({
    id: d.id,
    number: d.number,
    status: d.status,
    documentDate: d.document_date,
    reference: d.reference,
    notes: d.notes,
    total: d.total,
  }));
}

export type JournalDocument = {
  id: string;
  documentType: Enums<"document_type">;
  number: string | null;
  status: Enums<"document_status">;
  documentDate: string;
  reference: string | null;
  notes: string | null;
  voidReason: string | null;
  lines: { accountId: string; accountCode: string; accountName: string; description: string | null; debit: string; credit: string }[];
};

export async function getJournalDocument(organizationId: string, documentId: string): Promise<JournalDocument | null> {
  const supabase = await createClient();
  const { data: doc, error } = await supabase
    .from("documents")
    .select("id, document_type, number, status, document_date, reference, notes, void_reason")
    .eq("organization_id", organizationId)
    .eq("id", documentId)
    .in("document_type", ["journal", "opening_balance"])
    .maybeSingle();
  // A failed query (e.g. a migration not applied yet) is an error, not a missing document.
  if (error) throw new Error(error.message);
  if (!doc) return null;

  const { data: lines } = await supabase
    .from("document_lines")
    .select("line_no, account_id, description, debit::text, credit::text")
    .eq("document_id", documentId)
    .order("line_no");
  const accounts = await accountNames(organizationId, (lines ?? []).map((l) => l.account_id).filter((id): id is string => !!id));

  return {
    id: doc.id,
    documentType: doc.document_type,
    number: doc.number,
    status: doc.status,
    documentDate: doc.document_date,
    reference: doc.reference,
    notes: doc.notes,
    voidReason: doc.void_reason,
    lines: (lines ?? []).map((l) => ({
      accountId: l.account_id ?? "",
      accountCode: accounts.get(l.account_id ?? "")?.code ?? "",
      accountName: accounts.get(l.account_id ?? "")?.name ?? "",
      description: l.description,
      debit: l.debit,
      credit: l.credit,
    })),
  };
}

export async function getOpeningBalanceDocumentId(organizationId: string) {
  const supabase = await createClient();
  const { data } = await supabase
    .from("documents")
    .select("id")
    .eq("organization_id", organizationId)
    .eq("document_type", "opening_balance")
    .neq("status", "void")
    .maybeSingle();
  return data?.id ?? null;
}

export type LedgerEntry = {
  id: string;
  kind: Enums<"entry_kind">;
  entryDate: string;
  postedAt: string;
  reversedBy: string | null;
  lines: { accountCode: string; accountName: string; description: string | null; debit: string; credit: string }[];
};

// The journal entries a document has posted, newest first (ledger view of the document).
export async function getLedgerEntries(organizationId: string, documentId: string): Promise<LedgerEntry[]> {
  const supabase = await createClient();
  const { data: entries } = await supabase
    .from("journal_entries")
    .select("id, entry_kind, entry_date, posted_at, reversed_by_entry_id")
    .eq("document_id", documentId)
    .order("posted_at", { ascending: false });
  if (!entries?.length) return [];

  const { data: lines } = await supabase
    .from("journal_lines")
    .select("journal_entry_id, line_no, account_id, description, debit::text, credit::text")
    .in("journal_entry_id", entries.map((e) => e.id))
    .order("line_no");
  const accounts = await accountNames(organizationId, (lines ?? []).map((l) => l.account_id));

  return entries.map((e) => ({
    id: e.id,
    kind: e.entry_kind,
    entryDate: e.entry_date,
    postedAt: e.posted_at,
    reversedBy: e.reversed_by_entry_id,
    lines: (lines ?? [])
      .filter((l) => l.journal_entry_id === e.id)
      .map((l) => ({
        accountCode: accounts.get(l.account_id)?.code ?? "",
        accountName: accounts.get(l.account_id)?.name ?? "",
        description: l.description,
        debit: l.debit,
        credit: l.credit,
      })),
  }));
}

export type PostingAccount = { id: string; code: string; name: string; allowManualPosting: boolean; subtype: Enums<"account_subtype"> };

export async function listPostingAccounts(organizationId: string): Promise<PostingAccount[]> {
  const supabase = await createClient();
  const { data } = await supabase
    .from("accounts")
    .select("id, code, name, allow_manual_posting, account_subtype")
    .eq("organization_id", organizationId)
    .eq("is_active", true)
    .order("code");
  return (data ?? []).map((a) => ({
    id: a.id,
    code: a.code,
    name: a.name,
    allowManualPosting: a.allow_manual_posting,
    subtype: a.account_subtype,
  }));
}

async function accountNames(organizationId: string, ids: string[]) {
  if (ids.length === 0) return new Map<string, { code: string; name: string }>();
  const supabase = await createClient();
  const { data } = await supabase
    .from("accounts")
    .select("id, code, name")
    .eq("organization_id", organizationId)
    .in("id", [...new Set(ids)]);
  return new Map((data ?? []).map((a) => [a.id, { code: a.code, name: a.name }]));
}
