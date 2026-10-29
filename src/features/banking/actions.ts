"use server";

import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { parseInput } from "@/lib/action";
import { fail, type ActionResult } from "@/lib/errors";
import { getOrgContext } from "@/lib/org-context";
import { createClient } from "@/lib/supabase/server";
import { nullableArg, numericArg } from "@/lib/supabase/rpc-args";
import {
  bankAccountSchema,
  bankRuleSchema,
  categorizeSchema,
  importSchema,
  reconciliationStartSchema,
  toLedgerBalance,
  toRpcRule,
  toRpcTransfer,
  transferSchema,
} from "./schemas";

const done = (orgSlug: string) => revalidatePath(`/o/${orgSlug}`, "layout");

export async function saveBankAccount(orgSlug: string, accountId: string | null, input: unknown): Promise<ActionResult<{ id: string }>> {
  const { organization } = await getOrgContext(orgSlug);
  const parsed = parseInput(bankAccountSchema, input);
  if (!parsed.ok) return parsed;
  const v = parsed.data;
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("save_bank_account", {
    p_organization_id: organization.id,
    p_account_id: nullableArg(accountId),
    p_details: { kind: v.kind, code: v.code, name: v.name, institution: v.institution, account_number_last4: v.accountNumberLast4, description: v.description },
  });
  if (error) return fail(error);
  done(orgSlug);
  return { ok: true, data: { id: data.id } };
}

export async function saveTransfer(orgSlug: string, transferId: string | null, input: unknown): Promise<ActionResult> {
  const { organization } = await getOrgContext(orgSlug);
  const parsed = parseInput(transferSchema, input);
  if (!parsed.ok) return parsed;
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("save_transfer", {
    p_organization_id: organization.id,
    p_document_id: nullableArg(transferId),
    p_header: toRpcTransfer(parsed.data),
  });
  if (error) return fail(error);
  done(orgSlug);
  redirect(`/o/${orgSlug}/banking/transfers/${data.id}`);
}

export async function saveBankRule(orgSlug: string, ruleId: string | null, input: unknown): Promise<ActionResult> {
  const { organization } = await getOrgContext(orgSlug);
  const parsed = parseInput(bankRuleSchema, input);
  if (!parsed.ok) return parsed;
  const supabase = await createClient();
  const { error } = await supabase.rpc("save_bank_rule", {
    p_organization_id: organization.id,
    p_rule_id: nullableArg(ruleId),
    p_rule: toRpcRule(parsed.data),
  });
  if (error) return fail(error);
  done(orgSlug);
  return { ok: true, data: undefined };
}

export async function deleteBankRule(orgSlug: string, ruleId: string): Promise<ActionResult> {
  await getOrgContext(orgSlug);
  const supabase = await createClient();
  const { error } = await supabase.rpc("delete_bank_rule", { p_rule_id: ruleId });
  if (error) return fail(error);
  done(orgSlug);
  return { ok: true, data: undefined };
}

export async function importStatement(orgSlug: string, accountId: string, input: unknown): Promise<ActionResult<{ imported: number; skipped: number }>> {
  const { organization } = await getOrgContext(orgSlug);
  const parsed = parseInput(importSchema, input);
  if (!parsed.ok) return parsed;
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("import_bank_transactions", {
    p_organization_id: organization.id,
    p_account_id: accountId,
    p_file_name: parsed.data.fileName,
    p_format: parsed.data.format,
    p_rows: parsed.data.rows,
  });
  if (error) return fail(error);
  done(orgSlug);
  return { ok: true, data: { imported: data.rows_imported, skipped: data.rows_skipped_duplicate } };
}

export async function matchBankTransaction(orgSlug: string, transactionId: string, journalLineIds: string[]): Promise<ActionResult> {
  await getOrgContext(orgSlug);
  const supabase = await createClient();
  const { error } = await supabase.rpc("match_bank_transaction", { p_bank_transaction_id: transactionId, p_journal_line_ids: journalLineIds });
  if (error) return fail(error);
  done(orgSlug);
  return { ok: true, data: undefined };
}

export async function categorizeBankTransaction(orgSlug: string, transactionId: string, input: unknown): Promise<ActionResult> {
  await getOrgContext(orgSlug);
  const parsed = parseInput(categorizeSchema, input);
  if (!parsed.ok) return parsed;
  const v = parsed.data;
  const supabase = await createClient();
  const { error } = await supabase.rpc("categorize_bank_transaction", {
    p_bank_transaction_id: transactionId,
    p_kind: v.kind,
    p_details: { account_id: v.accountId, contact_id: v.contactId || null, tax_code_id: v.taxCodeId || null, description: v.description },
  });
  if (error) return fail(error);
  done(orgSlug);
  return { ok: true, data: undefined };
}

export async function excludeBankTransaction(orgSlug: string, transactionId: string, excluded: boolean): Promise<ActionResult> {
  await getOrgContext(orgSlug);
  const supabase = await createClient();
  const { error } = await supabase.rpc("exclude_bank_transaction", { p_bank_transaction_id: transactionId, p_excluded: excluded });
  if (error) return fail(error);
  done(orgSlug);
  return { ok: true, data: undefined };
}

export async function undoBankTransaction(orgSlug: string, transactionId: string): Promise<ActionResult> {
  await getOrgContext(orgSlug);
  const supabase = await createClient();
  const { error } = await supabase.rpc("undo_bank_transaction", { p_bank_transaction_id: transactionId });
  if (error) return fail(error);
  done(orgSlug);
  return { ok: true, data: undefined };
}

export async function startReconciliation(orgSlug: string, accountId: string, subtype: string, input: unknown): Promise<ActionResult> {
  const { organization } = await getOrgContext(orgSlug);
  const parsed = parseInput(reconciliationStartSchema, input);
  if (!parsed.ok) return parsed;
  const supabase = await createClient();
  const { error } = await supabase.rpc("start_reconciliation", {
    p_organization_id: organization.id,
    p_account_id: accountId,
    p_statement_end_date: parsed.data.statementEndDate,
    p_statement_ending_balance: numericArg(toLedgerBalance(parsed.data.statementEndingBalance, subtype)),
  });
  if (error) return fail(error);
  done(orgSlug);
  return { ok: true, data: undefined };
}

export async function setReconciliationLines(orgSlug: string, reconciliationId: string, lineIds: string[], cleared: boolean): Promise<ActionResult> {
  await getOrgContext(orgSlug);
  const supabase = await createClient();
  const { error } = await supabase.rpc("set_reconciliation_lines", { p_reconciliation_id: reconciliationId, p_journal_line_ids: lineIds, p_cleared: cleared });
  if (error) return fail(error);
  return { ok: true, data: undefined };
}

export async function completeReconciliation(orgSlug: string, reconciliationId: string): Promise<ActionResult> {
  await getOrgContext(orgSlug);
  const supabase = await createClient();
  const { error } = await supabase.rpc("complete_reconciliation", { p_reconciliation_id: reconciliationId });
  if (error) return fail(error);
  done(orgSlug);
  return { ok: true, data: undefined };
}

export async function undoReconciliation(orgSlug: string, reconciliationId: string): Promise<ActionResult> {
  await getOrgContext(orgSlug);
  const supabase = await createClient();
  const { error } = await supabase.rpc("undo_reconciliation", { p_reconciliation_id: reconciliationId });
  if (error) return fail(error);
  done(orgSlug);
  return { ok: true, data: undefined };
}

export type MatchCandidate = {
  journal_line_id: string;
  entry_date: string;
  document_id: string;
  document_type: string;
  number: string | null;
  contact_name: string | null;
  description: string | null;
  amount: string;
  days_apart: number;
  exact: boolean;
};

// Book lines a statement line can match, loaded when the user opens the line.
export async function getMatchCandidates(orgSlug: string, transactionId: string): Promise<MatchCandidate[]> {
  await getOrgContext(orgSlug);
  const supabase = await createClient();
  const { data } = await supabase
    .rpc("bank_match_candidates", { p_bank_transaction_id: transactionId })
    .select("journal_line_id, entry_date, document_id, document_type, number, contact_name, description, amount::text, days_apart, exact");
  return (data ?? []) as MatchCandidate[];
}

export async function voidTransfer(orgSlug: string, transferId: string, reason: string): Promise<ActionResult> {
  await getOrgContext(orgSlug);
  const supabase = await createClient();
  const { error } = await supabase.rpc("void_document", { p_document_id: transferId, p_reason: reason });
  if (error) return fail(error);
  done(orgSlug);
  return { ok: true, data: undefined };
}
