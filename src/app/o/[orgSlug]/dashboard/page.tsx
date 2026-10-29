import type { Metadata } from "next";
import Link from "next/link";
import { CheckCircle2Icon, CircleIcon } from "lucide-react";
import { Card, CardAction, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Money } from "@/components/shared/money";
import { PageHeader } from "@/components/shared/page-header";
import { getOrgContext } from "@/lib/org-context";
import { formatMoney, sum, toDecimal } from "@/lib/money";
import { createClient } from "@/lib/supabase/server";
import { listAccounts } from "@/features/accountant/accounts/queries";
import { SUBTYPE_LABELS } from "@/features/accountant/accounts/schemas";
import { cashAccounts, getCashFlow, getIncomeExpense, getTopExpenses, parsePeriod } from "@/features/dashboard/queries";
import { CashFlowChart } from "@/features/dashboard/components/cash-flow-chart";
import { IncomeExpenseChart } from "@/features/dashboard/components/income-expense-chart";
import { PeriodSelect } from "@/features/dashboard/components/period-select";
import { monthLabel } from "@/features/dashboard/components/chart-utils";

export const metadata: Metadata = { title: "Dashboard" };

export default async function DashboardPage({
  params,
  searchParams,
}: {
  params: Promise<{ orgSlug: string }>;
  searchParams: Promise<{ cf?: string; ie?: string; te?: string }>;
}) {
  const [{ orgSlug }, sp] = await Promise.all([params, searchParams]);
  const context = await getOrgContext(orgSlug);
  const orgId = context.organization.id;
  const currency = context.organization.base_currency;
  const periods = { cf: parsePeriod(sp.cf, 12), ie: parsePeriod(sp.ie, 12), te: parsePeriod(sp.te, 6) };
  const supabase = await createClient();

  const [accounts, cashFlow, incomeExpense, topExpenses, drafts, opening, members, customers, aging] = await Promise.all([
    listAccounts(orgId),
    getCashFlow(orgId, periods.cf),
    getIncomeExpense(orgId, periods.ie),
    getTopExpenses(orgId, periods.te),
    supabase.from("documents").select("id", { count: "exact", head: true }).eq("organization_id", orgId).eq("status", "draft"),
    supabase.from("documents").select("status").eq("organization_id", orgId).eq("document_type", "opening_balance").neq("status", "void").maybeSingle(),
    supabase.from("organization_members").select("id", { count: "exact", head: true }).eq("organization_id", orgId),
    supabase.from("contacts").select("id", { count: "exact", head: true }).eq("organization_id", orgId).eq("is_customer", true),
    supabase.rpc("ar_aging", { p_organization_id: orgId }).select("document_id, number, contact_name, bucket, balance::text, days_overdue"),
  ]);

  const banks = cashAccounts(accounts);
  const cash = sum(banks.filter((b) => b.subtype !== "credit_card").map((b) => b.balance));
  const open = (aging.data ?? []).filter((r) => toDecimal(r.balance).gt(0));
  const overdue = open.filter((r) => r.bucket !== "current").sort((a, b) => b.days_overdue - a.days_overdue);
  const receivable = sum(open.map((r) => r.balance));
  const base = `/o/${orgSlug}`;
  const steps = [
    { done: opening.data?.status === "posted", label: "Enter opening balances", href: `${base}/accountant/opening-balances` },
    { done: (customers.count ?? 0) > 0, label: "Add your customers", href: `${base}/sales/customers` },
    { done: (members.count ?? 0) > 1, label: "Invite your team or accountant", href: `${base}/settings/users` },
  ];
  const expenseMax = topExpenses.slices.reduce((m, s) => (toDecimal(s.amount).gt(m) ? toDecimal(s.amount) : m), toDecimal(0));
  const firstMonth = cashFlow.points[0]?.month;

  return (
    <>
      <PageHeader title={context.organization.name} description="Figures come from posted transactions in your ledger." />

      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <Stat label="Cash and bank" value={<Money value={cash} currency={currency} />} />
        <Stat label="Receivables" value={<Money value={receivable} currency={currency} />} hint={`${open.length} open invoice${open.length === 1 ? "" : "s"}`} href={`${base}/reports/ar-aging`} />
        <Stat
          label="Overdue"
          value={<Money value={sum(overdue.map((r) => r.balance))} currency={currency} />}
          hint={`${overdue.length} invoice${overdue.length === 1 ? "" : "s"}`}
          href={`${base}/sales/invoices?status=overdue`}
        />
        <Stat label="Drafts to post" value={<span className="tabular-nums">{drafts.count ?? 0}</span>} />
      </div>

      <Card className="mt-6">
        <CardHeader>
          <CardTitle className="text-base">Cash flow</CardTitle>
          <CardDescription>Cash, bank and e-wallet balance at each month end</CardDescription>
          <CardAction>
            <PeriodSelect param="cf" value={periods.cf} label="Cash flow" />
          </CardAction>
        </CardHeader>
        <CardContent className="grid gap-6 lg:grid-cols-[1fr_15rem]">
          <CashFlowChart points={cashFlow.points} currency={currency} />
          <dl className="grid content-center gap-4 text-sm sm:grid-cols-2 lg:grid-cols-1">
            <Figure label={`Cash at start of ${firstMonth ? monthLabel(firstMonth, true) : "period"}`} value={cashFlow.opening} currency={currency} />
            {!toDecimal(cashFlow.openingBalances).isZero() ? (
              <Figure label="Opening balances entered" value={cashFlow.openingBalances} currency={currency} sign="+" />
            ) : null}
            <Figure label="Money in" value={cashFlow.incoming} currency={currency} sign="+" />
            <Figure label="Money out" value={cashFlow.outgoing} currency={currency} sign="−" />
            <Figure label="Cash today" value={cashFlow.closing} currency={currency} strong />
          </dl>
        </CardContent>
        <DataTable
          caption="Cash flow by month"
          columns={["Month", "Money in", "Money out", "Month-end balance"]}
          rows={cashFlow.points.map((p) => [monthLabel(p.month, true), p.cashIn, p.cashOut, p.balance])}
          currency={currency}
        />
      </Card>

      <div className="mt-6 grid gap-6 lg:grid-cols-2">
        <Card>
          <CardHeader>
            <CardTitle className="text-base">Income and expenses</CardTitle>
            <CardDescription>Accrual basis, excluding VAT</CardDescription>
            <CardAction>
              <PeriodSelect param="ie" value={periods.ie} label="Income and expenses" />
            </CardAction>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="flex flex-wrap gap-x-8 gap-y-2 text-sm">
              <LegendFigure color="var(--chart-1)" label="Income" value={incomeExpense.income} currency={currency} />
              <LegendFigure color="var(--chart-2)" label="Expenses" value={incomeExpense.expense} currency={currency} />
              <LegendFigure label="Net" value={toDecimal(incomeExpense.income).minus(toDecimal(incomeExpense.expense)).toFixed(2)} currency={currency} />
            </div>
            <IncomeExpenseChart points={incomeExpense.points} currency={currency} />
          </CardContent>
          <DataTable
            caption="Income and expenses by month"
            columns={["Month", "Income", "Expenses"]}
            rows={incomeExpense.points.map((p) => [monthLabel(p.month, true), p.income, p.expense])}
            currency={currency}
          />
        </Card>

        <Card>
          <CardHeader>
            <CardTitle className="text-base">Top expenses</CardTitle>
            <CardDescription>{formatMoney(topExpenses.total, currency)} in total</CardDescription>
            <CardAction>
              <PeriodSelect param="te" value={periods.te} label="Top expenses" />
            </CardAction>
          </CardHeader>
          <CardContent>
            {topExpenses.slices.length === 0 ? (
              <p className="text-sm text-muted-foreground">No expenses in this period.</p>
            ) : (
              <ul className="space-y-4" aria-label="Top expenses">
                {topExpenses.slices.map((s) => {
                  const share = expenseMax.isZero() ? 0 : toDecimal(s.amount).div(expenseMax).times(100).toDecimalPlaces(1).toNumber();
                  const pct = toDecimal(topExpenses.total).isZero() ? "0" : toDecimal(s.amount).div(toDecimal(topExpenses.total)).times(100).toDecimalPlaces(0).toString();
                  return (
                    <li key={s.label} className="text-sm">
                      <div className="mb-1.5 flex items-baseline justify-between gap-3">
                        <span className="truncate">
                          {s.code ? <span className="mr-1.5 font-mono text-xs text-muted-foreground">{s.code}</span> : null}
                          {s.label}
                        </span>
                        <span className="shrink-0 tabular-nums">
                          {formatMoney(s.amount, currency)} <span className="text-xs text-muted-foreground">{pct}%</span>
                        </span>
                      </div>
                      <div className="h-2 rounded-full bg-muted">
                        <div
                          className="h-2 rounded-full"
                          style={{ width: `${Math.max(share, 1.5)}%`, background: s.code ? "var(--chart-1)" : "var(--chart-other)" }}
                        />
                      </div>
                    </li>
                  );
                })}
              </ul>
            )}
          </CardContent>
        </Card>
      </div>

      <div className="mt-6 grid gap-6 lg:grid-cols-2">
        <Card>
          <CardHeader>
            <CardTitle className="text-base">Cash, bank and credit cards</CardTitle>
            <CardAction>
              <Link href={`${base}/accountant/accounts`} className="text-xs text-primary hover:underline">
                Chart of accounts
              </Link>
            </CardAction>
          </CardHeader>
          <CardContent>
            <ul className="divide-y text-sm">
              {banks.map((b) => (
                <li key={b.id} className="flex items-center justify-between gap-3 py-2.5">
                  <span>
                    {b.name}
                    <span className="block text-xs text-muted-foreground">{SUBTYPE_LABELS[b.subtype]}</span>
                  </span>
                  <Money value={b.balance} currency={currency} className="font-medium" />
                </li>
              ))}
            </ul>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle className="text-base">Overdue invoices</CardTitle>
            <CardAction>
              <Link href={`${base}/reports/ar-aging`} className="text-xs text-primary hover:underline">
                AR aging
              </Link>
            </CardAction>
          </CardHeader>
          <CardContent>
            {overdue.length === 0 ? (
              <p className="text-sm text-muted-foreground">Nothing overdue.</p>
            ) : (
              <ul className="divide-y text-sm">
                {overdue.slice(0, 6).map((r) => (
                  <li key={r.document_id} className="flex items-center gap-3 py-2.5">
                    <Link className="font-mono text-xs text-primary hover:underline" href={`${base}/sales/invoices/${r.document_id}`}>
                      {r.number}
                    </Link>
                    <span className="truncate">{r.contact_name}</span>
                    <span className="shrink-0 text-xs text-muted-foreground">{r.days_overdue} days late</span>
                    <span className="ml-auto font-medium">
                      <Money value={r.balance} currency={currency} />
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </CardContent>
        </Card>
      </div>

      {steps.some((s) => !s.done) ? (
        <Card className="mt-6">
          <CardHeader>
            <CardTitle className="text-base">Getting started</CardTitle>
          </CardHeader>
          <CardContent>
            <ul className="space-y-2 text-sm">
              {steps.map((s) => (
                <li key={s.label} className="flex items-center gap-2">
                  {s.done ? <CheckCircle2Icon className="size-4 text-primary" /> : <CircleIcon className="size-4 text-muted-foreground" />}
                  <Link href={s.href} className="hover:underline">
                    {s.label}
                  </Link>
                </li>
              ))}
            </ul>
          </CardContent>
        </Card>
      ) : null}
    </>
  );
}

function Stat({ label, value, hint, href }: { label: string; value: React.ReactNode; hint?: string; href?: string }) {
  const body = (
    <Card className={href ? "h-full transition-colors hover:border-primary/40" : "h-full"}>
      <CardHeader>
        <CardDescription>{label}</CardDescription>
        <CardTitle className="text-xl tabular-nums sm:text-2xl">{value}</CardTitle>
        {hint ? <CardDescription>{hint}</CardDescription> : null}
      </CardHeader>
    </Card>
  );
  return href ? <Link href={href}>{body}</Link> : body;
}

function Figure({ label, value, currency, sign, strong }: { label: string; value: string; currency: string; sign?: string; strong?: boolean }) {
  return (
    <div>
      <dt className="text-xs text-muted-foreground">{label}</dt>
      <dd className={`tabular-nums ${strong ? "text-lg font-semibold" : "text-base font-medium"}`}>
        {sign ? <span className="mr-1 text-muted-foreground">{sign}</span> : null}
        {formatMoney(value, currency)}
      </dd>
    </div>
  );
}

function LegendFigure({ color, label, value, currency }: { color?: string; label: string; value: string; currency: string }) {
  return (
    <div>
      <div className="flex items-center gap-1.5 text-xs text-muted-foreground">
        {color ? <span className="size-2.5 rounded-[3px]" style={{ background: color }} /> : null}
        {label}
      </div>
      <div className="text-base font-semibold tabular-nums">{formatMoney(value, currency)}</div>
    </div>
  );
}

// The chart's data as a table, for screen readers and anyone who prefers numbers.
function DataTable({ caption, columns, rows, currency }: { caption: string; columns: string[]; rows: string[][]; currency: string }) {
  return (
    <details className="border-t px-6 pt-3 text-sm">
      <summary className="cursor-pointer text-xs text-muted-foreground hover:text-foreground">Show as table</summary>
      <div className="overflow-x-auto pt-2">
        <table className="w-full text-xs">
          <caption className="sr-only">{caption}</caption>
          <thead className="text-left text-muted-foreground">
            <tr>
              {columns.map((c, i) => (
                <th key={c} className={`py-1 font-medium ${i ? "text-right" : ""}`}>
                  {c}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {rows.map((r) => (
              <tr key={r[0]} className="border-t">
                {r.map((v, i) => (
                  <td key={i} className={`py-1 ${i ? "text-right tabular-nums" : ""}`}>
                    {i ? formatMoney(v, currency) : v}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </details>
  );
}
