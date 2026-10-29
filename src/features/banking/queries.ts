import "server-only";
import { createClient } from "@/lib/supabase/server";
import { unwrap } from "@/features/reports/context";
import { parseRange } from "@/features/sales/lookups";

export type BankAccountRow = {
  account_id: string;
  code: string;
  name: string;
  account_subtype: string;
  is_active: boolean;
  institution: string | null;
  account_number_last4: string | null;
  book_balance: string;
  to_review: number;
  last_statement_date: string | null;
  last_reconciled_date: string | null;
  last_reconciled_balance: string | null;
};

export async function getBankAccounts(organizationId: string): Promise<BankAccountRow[]> {
  const supabase = await createClient();
  return unwrap(
    await supabase
      .rpc("bank_accounts_overview", { p_organization_id: organizationId })
      .select(
        "account_id, code, name, account_subtype, is_active, institution, account_number_last4, book_balance::text, to_review, last_statement_date, last_reconciled_date, last_reconciled_balance::text",
      ),
  );
}

export async function getBankAccount(organizationId: string, accountId: string) {
  return (await getBankAccounts(organizationId)).find((a) => a.account_id === accountId) ?? null;
}

export type ReviewStatus = "unreviewed" | "reviewed" | "excluded";

export async function listBankTransactions(accountId: string, view: ReviewStatus) {
  const supabase = await createClient();
  const statuses = view === "reviewed" ? ["matched", "categorized"] : [view];
  const rows = unwrap(
    await supabase
      .from("bank_transactions")
      .select(
        "id, txn_date, description, reference, amount::text, status, document_id, documents(id, number, document_type), bank_rules(id, name, category_account_id, contact_id, tax_code_id), bank_transaction_matches(journal_lines(journal_entries(documents!journal_entries_document_id_organization_id_fkey(id, number, document_type))))",
      )
      .eq("account_id", accountId)
      .in("status", statuses)
      .order("txn_date", { ascending: view === "unreviewed" })
      .order("created_at")
      .limit(500),
  );
  return rows.map((r) => ({
    id: r.id,
    txnDate: r.txn_date,
    description: r.description,
    reference: r.reference,
    amount: r.amount,
    status: r.status,
    rule: r.bank_rules,
    documents: [
      ...(r.documents ? [r.documents] : []),
      ...r.bank_transaction_matches.flatMap((m) => (m.journal_lines?.journal_entries?.documents ? [m.journal_lines.journal_entries.documents] : [])),
    ].filter((d, i, all) => all.findIndex((x) => x.id === d.id) === i),
  }));
}
export type BankTransactionRow = Awaited<ReturnType<typeof listBankTransactions>>[number];

// Accounts, contacts and VAT codes for the categorize and rule forms.
export async function getBankingLookups(organizationId: string) {
  const supabase = await createClient();
  const [accounts, contacts, taxCodes, profiles] = await Promise.all([
    supabase
      .from("accounts")
      .select("id, code, name, account_type, account_subtype, system_key, allow_manual_posting")
      .eq("organization_id", organizationId)
      .eq("is_active", true)
      .order("code"),
    supabase.from("contacts").select("id, display_name, is_vendor, is_customer").eq("organization_id", organizationId).eq("is_active", true).order("display_name"),
    supabase
      .from("tax_codes")
      .select("id, code, description")
      .eq("organization_id", organizationId)
      .eq("kind", "vat")
      .in("direction", ["purchase", "both"])
      .eq("is_active", true)
      .order("code"),
    supabase.from("tax_profiles").select("effective_during::text, registration_type").eq("organization_id", organizationId).is("branch_id", null),
  ]);
  // A VAT-registered organization records a VAT treatment on every expense line.
  const today = new Date().toISOString().slice(0, 10);
  const profile = (profiles.data ?? []).find((p) => {
    const range = parseRange(p.effective_during ?? "");
    return range.from <= today && (range.to === null || today < range.to);
  });
  const all = accounts.data ?? [];
  const isMoney = (a: (typeof all)[number]) => ["cash", "bank", "e_wallet", "credit_card"].includes(a.account_subtype) || a.system_key === "undeposited_funds";
  const option = (a: (typeof all)[number]) => ({ value: a.id, label: `${a.code} ${a.name}` });
  return {
    moneyAccounts: all.filter(isMoney).map(option),
    // Mirrors save_purchase_document's check for expense lines.
    expenseAccounts: all
      .filter((a) => ["expense", "asset"].includes(a.account_type) && !isMoney(a) &&
        !["accounts_receivable", "input_tax", "withholding_receivable", "inventory", "accumulated_depreciation"].includes(a.account_subtype))
      .map(option),
    // Journals can't post to accounts closed to manual posting (AR, AP, tax control accounts).
    journalAccounts: all.filter((a) => !isMoney(a) && a.allow_manual_posting).map(option),
    categoryAccounts: all.filter((a) => !isMoney(a)).map(option),
    contacts: (contacts.data ?? []).map((c) => ({ value: c.id, label: c.display_name, hint: c.is_vendor ? "Vendor" : "Customer" })),
    vatCodes: (taxCodes.data ?? []).map((t) => ({ value: t.id, label: `${t.code} — ${t.description}` })),
    vatRequired: profile?.registration_type === "vat_registered",
  };
}
export type BankingLookups = Awaited<ReturnType<typeof getBankingLookups>>;

export async function listTransfers(organizationId: string) {
  const supabase = await createClient();
  return unwrap(
    await supabase
      .from("documents")
      .select(
        "id, number, document_date, reference, notes, total::text, status, from:accounts!documents_cash_account_fk(code, name), to:accounts!documents_transfer_account_fk(code, name)",
      )
      .eq("organization_id", organizationId)
      .eq("document_type", "transfer")
      .order("document_date", { ascending: false })
      .order("number", { ascending: false })
      .limit(500),
  );
}

export async function getTransfer(transferId: string) {
  const supabase = await createClient();
  const { data } = await supabase
    .from("documents")
    .select(
      "id, organization_id, number, document_date, reference, notes, total::text, status, voided_at, void_reason, cash_account_id, transfer_account_id, from:accounts!documents_cash_account_fk(code, name), to:accounts!documents_transfer_account_fk(code, name)",
    )
    .eq("id", transferId)
    .eq("document_type", "transfer")
    .maybeSingle();
  return data;
}

export async function listBankRules(organizationId: string) {
  const supabase = await createClient();
  return unwrap(
    await supabase
      .from("bank_rules")
      .select(
        "id, name, priority, match_text, direction, account_id, amount_min::text, amount_max::text, category_account_id, contact_id, tax_code_id, is_active, account:accounts!bank_rules_account_id_organization_id_fkey(code, name), category:accounts!bank_rules_category_account_id_organization_id_fkey(code, name), contacts(display_name), tax_codes(code)",
      )
      .eq("organization_id", organizationId)
      .order("priority")
      .order("created_at"),
  );
}
export type BankRuleRow = Awaited<ReturnType<typeof listBankRules>>[number];

export async function listReconciliations(accountId: string) {
  const supabase = await createClient();
  return unwrap(
    await supabase
      .from("bank_reconciliations")
      .select("id, statement_end_date, opening_balance::text, statement_ending_balance::text, cleared_balance::text, status, completed_at")
      .eq("account_id", accountId)
      .order("statement_end_date", { ascending: false })
      .order("created_at", { ascending: false }),
  );
}

export async function getReconciliationLines(reconciliationId: string) {
  const supabase = await createClient();
  return unwrap(
    await supabase
      .rpc("reconciliation_lines", { p_reconciliation_id: reconciliationId })
      .select("journal_line_id, entry_date, document_id, document_type, number, contact_name, description, amount::text, cleared, statement_matched"),
  );
}
