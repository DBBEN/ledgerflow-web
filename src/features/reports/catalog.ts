import type { ParamDefaults } from "./params";

// What the reports page lists and which filters each report takes. Shared by server and
// client; the builders live in build.ts.

export type ReportFilter = "range" | "as_of" | "basis" | "group" | "account" | "budget" | "compare";

export type CatalogEntry = {
  key: string;
  title: string;
  description: string;
  category: "overview" | "sales" | "expenses" | "accountant" | "tax";
  filters: ReportFilter[];
  defaults?: ParamDefaults;
  groups?: readonly { key: string; label: string }[];
  // Reports with their own page (the aging reports).
  href?: string;
  // Tax reports take their title from tax_report_definitions.
  taxKey?: string;
};

export const CATEGORIES: { key: CatalogEntry["category"]; label: string }[] = [
  { key: "overview", label: "Business overview" },
  { key: "sales", label: "Sales" },
  { key: "expenses", label: "Expenses and purchases" },
  { key: "accountant", label: "Accountant" },
  { key: "tax", label: "Taxes" },
];

const PNL_GROUPS = [
  { key: "total", label: "Total" },
  { key: "month", label: "By month" },
] as const;
export const SALES_GROUP_OPTIONS = [
  { key: "item", label: "By item" },
  { key: "customer", label: "By customer" },
  { key: "month", label: "By month" },
] as const;
export const EXPENSE_GROUP_OPTIONS = [
  { key: "item", label: "By item" },
  { key: "account", label: "By category" },
  { key: "vendor", label: "By vendor" },
  { key: "month", label: "By month" },
] as const;

const keys = (groups: readonly { key: string }[]) => groups.map((g) => g.key);

export const CATALOG: CatalogEntry[] = [
  {
    key: "profit-and-loss",
    title: "Profit and loss",
    description: "Income, costs and expenses for a period, and the net profit.",
    category: "overview",
    filters: ["range", "basis", "group", "compare"],
    defaults: { preset: "year_to_date", group: "total", groups: keys(PNL_GROUPS) },
    groups: PNL_GROUPS,
  },
  {
    key: "balance-sheet",
    title: "Balance sheet",
    description: "Assets, liabilities and equity on a date.",
    category: "overview",
    filters: ["as_of", "compare"],
  },
  {
    key: "cash-flow",
    title: "Cash flow statement",
    description: "How cash changed in a period: operating, investing and financing activities.",
    category: "overview",
    filters: ["range"],
    defaults: { preset: "year_to_date" },
  },
  {
    key: "budget-vs-actual",
    title: "Budget vs actual",
    description: "Income and expenses against a budget, account by account, with the difference.",
    category: "overview",
    filters: ["range", "budget"],
    defaults: { preset: "year_to_date" },
  },
  {
    key: "sales",
    title: "Sales",
    description: "Every sale by item with its date, number, customer, status and total; or totals by customer or month.",
    category: "sales",
    filters: ["range", "group", "basis"],
    defaults: { preset: "year_to_date", group: "item", groups: keys(SALES_GROUP_OPTIONS) },
    groups: SALES_GROUP_OPTIONS,
  },
  { key: "ar-aging", title: "AR aging", description: "Unpaid invoices by customer and days past due.", category: "sales", filters: [], href: "/reports/ar-aging" },
  {
    key: "expenses",
    title: "Expenses",
    description: "Every purchase by item with its date, number, vendor, status and total; or totals by category, vendor or month.",
    category: "expenses",
    filters: ["range", "group", "basis"],
    defaults: { preset: "year_to_date", group: "item", groups: keys(EXPENSE_GROUP_OPTIONS) },
    groups: EXPENSE_GROUP_OPTIONS,
  },
  { key: "ap-aging", title: "AP aging", description: "Unpaid bills by vendor and days past due.", category: "expenses", filters: [], href: "/reports/ap-aging" },
  { key: "trial-balance", title: "Trial balance", description: "Debit and credit balance of every account on a date.", category: "accountant", filters: ["as_of"] },
  {
    key: "general-ledger",
    title: "General ledger",
    description: "Opening balance, debits, credits and closing balance of every account.",
    category: "accountant",
    filters: ["range"],
    defaults: { preset: "this_month" },
  },
  {
    key: "account-transactions",
    title: "Account transactions",
    description: "Every posting to one account, with a running balance.",
    category: "accountant",
    filters: ["range", "account"],
    defaults: { preset: "this_month" },
  },
  { key: "journal", title: "Journal report", description: "Every journal entry with its lines.", category: "accountant", filters: ["range"], defaults: { preset: "this_month" } },
  { key: "vat-summary", title: "VAT summary", description: "", category: "tax", filters: ["range"], defaults: { preset: "this_quarter" }, taxKey: "vat_summary" },
  { key: "percentage-tax", title: "Percentage tax", description: "", category: "tax", filters: ["range"], defaults: { preset: "this_quarter" }, taxKey: "percentage_tax" },
  { key: "ewt", title: "Expanded withholding tax", description: "", category: "tax", filters: ["range"], defaults: { preset: "this_quarter" }, taxKey: "withholding_issued" },
  { key: "cwt", title: "Creditable withholding tax", description: "", category: "tax", filters: ["range"], defaults: { preset: "this_quarter" }, taxKey: "withholding_received" },
  { key: "sls", title: "Summary list of sales", description: "", category: "tax", filters: ["range"], defaults: { preset: "this_quarter" }, taxKey: "sls" },
  { key: "slp", title: "Summary list of purchases", description: "", category: "tax", filters: ["range"], defaults: { preset: "this_quarter" }, taxKey: "slp" },
];

export function catalogEntry(key: string) {
  return CATALOG.find((r) => r.key === key && !r.href);
}
