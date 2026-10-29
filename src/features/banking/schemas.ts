import { z } from "zod";
import { isMoneyString, toDecimal } from "@/lib/money";

const positiveAmount = z
  .string()
  .trim()
  .refine((v) => isMoneyString(v, 2) && toDecimal(v).gt(0), "Enter an amount like 1,250.00");
const signedAmount = z
  .string()
  .trim()
  .refine((v) => isMoneyString(v.replace(/^-/, ""), 2), "Enter an amount like 1,250.00 or -1,250.00");
const optionalAmount = z
  .string()
  .trim()
  .refine((v) => v === "" || (isMoneyString(v, 2) && !toDecimal(v).isNegative()), "Enter an amount like 1,250.00");
const clean = (v: string) => v.replace(/,/g, "");

export const BANK_KINDS = [
  { value: "bank", label: "Bank account" },
  { value: "e_wallet", label: "E-wallet (GCash, Maya, …)" },
  { value: "credit_card", label: "Credit card" },
  { value: "cash", label: "Cash on hand" },
] as const;

export const bankAccountSchema = z.object({
  kind: z.enum(["bank", "e_wallet", "credit_card", "cash"]),
  code: z.string().trim().regex(/^[A-Za-z0-9.-]{1,20}$/, "Letters, digits, dots or dashes, up to 20"),
  name: z.string().trim().min(1, "Enter a name").max(100),
  institution: z.string().trim().max(80),
  accountNumberLast4: z.string().trim().regex(/^(\d{4})?$/, "The last four digits, or leave it empty"),
  description: z.string().trim().max(500),
});
export type BankAccountInput = z.input<typeof bankAccountSchema>;

export const transferSchema = z
  .object({
    documentDate: z.iso.date("Choose a date"),
    fromAccountId: z.string().min(1, "Choose the account the money leaves"),
    toAccountId: z.string().min(1, "Choose the account the money goes to"),
    amount: positiveAmount,
    reference: z.string().trim().max(100),
    notes: z.string().trim().max(500),
  })
  .refine((t) => t.fromAccountId !== t.toAccountId, { path: ["toAccountId"], message: "Choose a different account" });
export type TransferInput = z.input<typeof transferSchema>;

export function toRpcTransfer(t: z.output<typeof transferSchema>) {
  return {
    document_date: t.documentDate,
    from_account_id: t.fromAccountId,
    to_account_id: t.toAccountId,
    amount: clean(t.amount),
    reference: t.reference,
    notes: t.notes,
  };
}

export const bankRuleSchema = z
  .object({
    name: z.string().trim().min(1, "Enter a name").max(80),
    matchText: z.string().trim().min(2, "At least two characters").max(100),
    direction: z.enum(["any", "in", "out"]),
    accountId: z.string(),
    amountMin: optionalAmount,
    amountMax: optionalAmount,
    categoryAccountId: z.string().min(1, "Choose the account to categorize to"),
    contactId: z.string(),
    taxCodeId: z.string(),
    priority: z.coerce.number<string | number>().int().min(1).max(999),
    isActive: z.boolean(),
  })
  .refine((r) => !r.amountMin || !r.amountMax || toDecimal(r.amountMin).lte(toDecimal(r.amountMax)), {
    path: ["amountMax"],
    message: "At least the minimum",
  });
export type BankRuleInput = z.input<typeof bankRuleSchema>;

export function toRpcRule(r: z.output<typeof bankRuleSchema>) {
  return {
    name: r.name,
    match_text: r.matchText,
    direction: r.direction,
    account_id: r.accountId || null,
    amount_min: r.amountMin ? clean(r.amountMin) : null,
    amount_max: r.amountMax ? clean(r.amountMax) : null,
    category_account_id: r.categoryAccountId,
    contact_id: r.contactId || null,
    tax_code_id: r.taxCodeId || null,
    priority: r.priority,
    is_active: r.isActive,
  };
}

export const CATEGORIZE_KINDS = [
  { value: "expense", label: "Expense", hint: "A purchase paid from this account; VAT can be claimed." },
  { value: "transfer", label: "Transfer", hint: "Money moved to or from another of your accounts." },
  { value: "journal", label: "Other", hint: "Owner's capital, loans, interest, bank charges and the like." },
] as const;

export const categorizeSchema = z.object({
  kind: z.enum(["expense", "transfer", "journal"]),
  accountId: z.string().min(1, "Choose an account"),
  contactId: z.string(),
  taxCodeId: z.string(),
  description: z.string().trim().max(500),
});
export type CategorizeInput = z.input<typeof categorizeSchema>;

export const statementRowSchema = z.object({
  txn_date: z.iso.date(),
  description: z.string().max(500),
  reference: z.string().max(100),
  amount: z.string().regex(/^-?\d+(\.\d{1,2})?$/),
});
export const importSchema = z.object({
  fileName: z.string().trim().min(1).max(200),
  format: z.enum(["csv", "ofx"]),
  rows: z.array(statementRowSchema).min(1, "The file has no transactions").max(5000, "Import at most 5,000 lines at a time"),
});

export const reconciliationStartSchema = z.object({
  statementEndDate: z.iso.date("Choose the statement end date"),
  statementEndingBalance: signedAmount,
});
export type ReconciliationStartInput = z.input<typeof reconciliationStartSchema>;

// Credit cards: statements show what is owed as a positive balance; the ledger keeps it as a
// credit (negative debit − credit). Everything else shows balances as they are.
export const isLiabilityKind = (subtype: string) => subtype === "credit_card";
export function toLedgerBalance(statementBalance: string, subtype: string) {
  const value = toDecimal(clean(statementBalance));
  return (isLiabilityKind(subtype) ? value.negated() : value).toFixed(2);
}
export function toStatementBalance(ledgerBalance: string, subtype: string) {
  const value = toDecimal(ledgerBalance);
  return isLiabilityKind(subtype) ? value.negated() : value;
}
