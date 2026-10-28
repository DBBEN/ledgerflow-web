import { z } from "zod";
import { isMoneyString, isZero, sum, toAmountString, toDecimal } from "@/lib/money";

const amount = z
  .string()
  .trim()
  .refine((v) => v === "" || (isMoneyString(v, 2) && !toDecimal(v).isNegative()), "Enter an amount like 1,250.00");

export const journalLineSchema = z
  .object({
    accountId: z.string().min(1, "Choose an account"),
    description: z.string().trim().max(300),
    debit: amount,
    credit: amount,
  })
  .superRefine((line, ctx) => {
    const hasDebit = !isZero(line.debit);
    const hasCredit = !isZero(line.credit);
    if (hasDebit === hasCredit) {
      ctx.addIssue({ code: "custom", path: ["debit"], message: "Enter a debit or a credit" });
    }
  });
export type JournalLineInput = z.infer<typeof journalLineSchema>;

export const journalSchema = z
  .object({
    documentDate: z.iso.date("Choose a date"),
    reference: z.string().trim().max(100),
    notes: z.string().trim().max(1000),
    lines: z.array(journalLineSchema).min(2, "Add at least two lines"),
  })
  .superRefine((journal, ctx) => {
    const { debit, credit } = journalTotals(journal.lines);
    if (!debit.equals(credit)) {
      ctx.addIssue({ code: "custom", path: ["lines"], message: "Debits and credits must be equal" });
    }
  });
export type JournalInput = z.infer<typeof journalSchema>;

// Drafts may be saved unbalanced or incomplete except for line shape.
export const journalDraftSchema = z.object({
  documentDate: z.iso.date("Choose a date"),
  reference: z.string().trim().max(100),
  notes: z.string().trim().max(1000),
  lines: z.array(journalLineSchema),
});

export const openingBalancesSchema = z.object({
  lines: z.array(journalLineSchema).min(1, "Enter at least one balance"),
});
export type OpeningBalancesInput = z.infer<typeof openingBalancesSchema>;

export function journalTotals(lines: Pick<JournalLineInput, "debit" | "credit">[]) {
  return { debit: sum(lines.map((l) => l.debit)), credit: sum(lines.map((l) => l.credit)) };
}

// Shape expected by save_journal_document's p_lines.
export function toRpcLines(lines: JournalLineInput[]) {
  return lines.map((l) => ({
    account_id: l.accountId,
    description: l.description || null,
    debit: toAmountString(l.debit || "0"),
    credit: toAmountString(l.credit || "0"),
  }));
}

// Stored amount ("1250.0000") to what the line inputs show ("1250.00", or empty for zero).
export function amountForInput(value: string) {
  return isZero(value) ? "" : toAmountString(value);
}

export const emptyLine = (): JournalLineInput => ({ accountId: "", description: "", debit: "", credit: "" });
