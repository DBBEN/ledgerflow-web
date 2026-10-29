import "server-only";
import { createClient } from "@/lib/supabase/server";
import type { OrgContext } from "@/lib/org-context";
import type { BuildContext } from "./context";
import type { CatalogEntry } from "./catalog";
import type { ReportModel } from "./model";
import { orgToday, parseReportParams, type ReportParams } from "./params";
import { accountTransactions, expensesReport, generalLedger, journalReport, salesReport } from "./builders/activity";
import { balanceSheet, cashFlow, profitAndLoss, trialBalance } from "./builders/statements";
import { budgetVsActual } from "./builders/budget";
import { percentageTax, summaryList, vatSummary, withholding } from "./builders/tax";

const BUILDERS: Record<string, (ctx: BuildContext, p: ReportParams) => Promise<ReportModel>> = {
  "profit-and-loss": profitAndLoss,
  "balance-sheet": balanceSheet,
  "cash-flow": cashFlow,
  "budget-vs-actual": budgetVsActual,
  "trial-balance": trialBalance,
  sales: salesReport,
  expenses: expensesReport,
  "general-ledger": generalLedger,
  "account-transactions": accountTransactions,
  journal: journalReport,
  "vat-summary": vatSummary,
  "percentage-tax": percentageTax,
  ewt: (ctx, p) => withholding(ctx, p, "issued"),
  cwt: (ctx, p) => withholding(ctx, p, "received"),
  sls: (ctx, p) => summaryList(ctx, p, "sales"),
  slp: (ctx, p) => summaryList(ctx, p, "purchase"),
};

export async function buildContext(context: Pick<OrgContext, "organization">): Promise<BuildContext> {
  const { organization } = context;
  return {
    orgSlug: organization.slug,
    organizationId: organization.id,
    organizationName: organization.name,
    countryCode: organization.country_code,
    currency: organization.base_currency,
    fiscalStartMonth: organization.fiscal_year_start_month,
    today: orgToday(organization.timezone),
    supabase: await createClient(),
  };
}

export function reportParams(entry: CatalogEntry, ctx: BuildContext, searchParams: Parameters<typeof parseReportParams>[0]) {
  return parseReportParams(searchParams, ctx.today, ctx.fiscalStartMonth, entry.defaults);
}

export async function buildReport(entry: CatalogEntry, ctx: BuildContext, params: ReportParams) {
  const build = BUILDERS[entry.key];
  if (!build) throw new Error(`No builder for report ${entry.key}`);
  return build(ctx, params);
}
