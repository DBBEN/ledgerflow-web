import type { Metadata } from "next";
import Link from "next/link";
import { CheckCircle2Icon, CircleIcon } from "lucide-react";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Money } from "@/components/shared/money";
import { PageHeader } from "@/components/shared/page-header";
import { getOrgContext } from "@/lib/org-context";
import { sum, toDecimal } from "@/lib/money";
import { createClient } from "@/lib/supabase/server";
import { listAccounts } from "@/features/accountant/accounts/queries";

export const metadata: Metadata = { title: "Dashboard" };

const CASH_SUBTYPES = new Set(["cash", "bank", "e_wallet"]);

export default async function DashboardPage({ params }: { params: Promise<{ orgSlug: string }> }) {
  const { orgSlug } = await params;
  const context = await getOrgContext(orgSlug);
  const orgId = context.organization.id;
  const supabase = await createClient();

  const [accounts, drafts, opening, members, customers, aging] = await Promise.all([
    listAccounts(orgId),
    supabase.from("documents").select("id", { count: "exact", head: true }).eq("organization_id", orgId).eq("status", "draft"),
    supabase.from("documents").select("status").eq("organization_id", orgId).eq("document_type", "opening_balance").neq("status", "void").maybeSingle(),
    supabase.from("organization_members").select("id", { count: "exact", head: true }).eq("organization_id", orgId),
    supabase.from("contacts").select("id", { count: "exact", head: true }).eq("organization_id", orgId).eq("is_customer", true),
    supabase.rpc("ar_aging", { p_organization_id: orgId }).select("document_id, number, contact_name, due_date, document_type, balance::text, days_overdue, bucket"),
  ]);

  const currency = context.organization.base_currency;
  const cash = sum(accounts.filter((a) => CASH_SUBTYPES.has(a.accountSubtype)).map((a) => a.balance));
  const open = (aging.data ?? []).filter((r) => toDecimal(r.balance).gt(0));
  const overdue = open.filter((r) => r.bucket !== "current").sort((a, b) => b.days_overdue - a.days_overdue);
  const receivable = sum(open.map((r) => r.balance));
  const base = `/o/${orgSlug}`;
  const steps = [
    { done: opening.data?.status === "posted", label: "Enter opening balances", href: `${base}/accountant/opening-balances` },
    { done: (customers.count ?? 0) > 0, label: "Add your customers", href: `${base}/sales/customers` },
    { done: (members.count ?? 0) > 1, label: "Invite your team or accountant", href: `${base}/settings/users` },
    { done: true, label: "Review your tax profile", href: `${base}/settings/tax` },
  ];

  return (
    <>
      <PageHeader title={context.organization.name} description="Purchases, banking and full financial reports arrive in later phases." />
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <Stat label="Cash and bank" value={<Money value={cash} currency={currency} />} />
        <Stat label="Receivables" value={<Money value={receivable} currency={currency} />} href={`${base}/reports/ar-aging`} />
        <Stat label="Overdue" value={<Money value={sum(overdue.map((r) => r.balance))} currency={currency} />} hint={`${overdue.length} invoice${overdue.length === 1 ? "" : "s"}`} href={`${base}/sales/invoices?status=overdue`} />
        <Stat label="Drafts to post" value={<span className="tabular-nums">{drafts.count ?? 0}</span>} />
      </div>
      <div className="mt-6 grid gap-6 lg:grid-cols-2">
        <Card>
          <CardHeader>
            <CardTitle className="text-base">Overdue invoices</CardTitle>
          </CardHeader>
          <CardContent>
            {overdue.length === 0 ? (
              <p className="text-sm text-muted-foreground">Nothing overdue.</p>
            ) : (
              <ul className="divide-y text-sm">
                {overdue.slice(0, 6).map((r) => (
                  <li key={r.document_id} className="flex items-center gap-3 py-2">
                    <Link className="font-mono text-xs hover:underline" href={`${base}/sales/invoices/${r.document_id}`}>
                      {r.number}
                    </Link>
                    <span className="truncate">{r.contact_name}</span>
                    <span className="text-xs text-destructive">{r.days_overdue} days</span>
                    <span className="ml-auto">
                      <Money value={r.balance} currency={currency} />
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </CardContent>
        </Card>
        <Card>
          <CardHeader>
            <CardTitle className="text-base">Getting started</CardTitle>
          </CardHeader>
          <CardContent>
            <ul className="space-y-2 text-sm">
              {steps.map((s) => (
                <li key={s.label} className="flex items-center gap-2">
                  {s.done ? <CheckCircle2Icon className="size-4 text-emerald-600" /> : <CircleIcon className="size-4 text-muted-foreground" />}
                  <Link href={s.href} className="hover:underline">
                    {s.label}
                  </Link>
                </li>
              ))}
            </ul>
          </CardContent>
        </Card>
      </div>
    </>
  );
}

function Stat({ label, value, hint, href }: { label: string; value: React.ReactNode; hint?: string; href?: string }) {
  const body = (
    <Card className={href ? "transition-colors hover:bg-muted/40" : undefined}>
      <CardHeader>
        <CardDescription>{label}</CardDescription>
        <CardTitle className="text-xl tabular-nums sm:text-2xl">{value}</CardTitle>
        {hint ? <CardDescription>{hint}</CardDescription> : null}
      </CardHeader>
    </Card>
  );
  return href ? <Link href={href}>{body}</Link> : body;
}
