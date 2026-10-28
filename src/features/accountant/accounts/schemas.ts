import { z } from "zod";
import { Constants, type Enums } from "@/lib/db.types";

export type AccountType = Enums<"account_type">;
export type AccountSubtype = Enums<"account_subtype">;

export const ACCOUNT_TYPES = Constants.public.Enums.account_type;
export const ACCOUNT_SUBTYPES = Constants.public.Enums.account_subtype;

export const ACCOUNT_TYPE_LABELS: Record<AccountType, string> = {
  asset: "Assets",
  liability: "Liabilities",
  equity: "Equity",
  income: "Income",
  expense: "Expenses",
};

export const SUBTYPE_LABELS: Record<AccountSubtype, string> = {
  cash: "Cash",
  bank: "Bank",
  e_wallet: "E-wallet",
  accounts_receivable: "Accounts receivable",
  other_current_asset: "Other current asset",
  input_tax: "Input tax",
  withholding_receivable: "Withholding tax receivable",
  inventory: "Inventory",
  fixed_asset: "Fixed asset",
  accumulated_depreciation: "Accumulated depreciation",
  other_asset: "Other asset",
  accounts_payable: "Accounts payable",
  credit_card: "Credit card",
  other_current_liability: "Other current liability",
  output_tax: "Output tax",
  tax_payable: "Tax payable",
  long_term_liability: "Long-term liability",
  equity: "Equity",
  retained_earnings: "Retained earnings",
  opening_balance_equity: "Opening balance equity",
  income: "Income",
  other_income: "Other income",
  cost_of_goods_sold: "Cost of goods sold",
  expense: "Expense",
  other_expense: "Other expense",
};

// Mirrors private.subtype_account_type() in the ledger migration.
export function accountTypeOf(subtype: AccountSubtype): AccountType {
  switch (subtype) {
    case "cash": case "bank": case "e_wallet": case "accounts_receivable": case "other_current_asset":
    case "input_tax": case "withholding_receivable": case "inventory": case "fixed_asset":
    case "accumulated_depreciation": case "other_asset":
      return "asset";
    case "accounts_payable": case "credit_card": case "other_current_liability": case "output_tax":
    case "tax_payable": case "long_term_liability":
      return "liability";
    case "equity": case "retained_earnings": case "opening_balance_equity":
      return "equity";
    case "income": case "other_income":
      return "income";
    default:
      return "expense";
  }
}

// Subtypes reserved for system accounts created by the app (one per org).
export const SYSTEM_ONLY_SUBTYPES: AccountSubtype[] = [
  "accounts_receivable", "accounts_payable", "input_tax", "output_tax", "withholding_receivable",
  "retained_earnings", "opening_balance_equity",
];

export const accountSchema = z.object({
  code: z.string().trim().min(1, "Enter a code").max(20).regex(/^[A-Za-z0-9.-]+$/, "Letters, numbers, dots and dashes only"),
  name: z.string().trim().min(1, "Enter a name").max(120),
  accountSubtype: z.enum(ACCOUNT_SUBTYPES),
  parentId: z.uuid().nullable(),
  description: z.string().trim().max(500),
});
export type AccountInput = z.infer<typeof accountSchema>;

// Debit-normal types show balances as debit - credit; others as credit - debit.
export function isDebitNormal(type: AccountType) {
  return type === "asset" || type === "expense";
}
