import type { Metadata } from "next";
import Link from "next/link";
import { CheckCircle2Icon, CircleIcon } from "lucide-react";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Money } from "@/components/shared/money";
import { PageHeader } from "@/components/shared/page-header";
import { getOrgContext } from "@/lib/org-context";
import { sum } from "@/lib/money";
import { createClient } from "@/lib/supabase/server";
import { listAccounts } from "@/features/accountant/accounts/queries";

export const metadata: Metadata = { title: "Dashboard" };

const CASH_SUBTYPES = new Set(["cash", "bank", "e_wallet"]);

export default async function DashboardPage({ params }: { params: Promise<{ orgSlug: string }> }) {
  const { orgSlug } = await params;
  const context = await getOrgContext(orgSlug);
  const orgId = context.organization.id;
  const supabase = await createClient();

  const [accounts, drafts, opening, members] = await Promise.all([
    listAccounts(orgId),
    supabase.from("documents").select("id", { count: "exact", head: true }).eq("organization_id", orgId).eq("status", "draft"),
    supabase.from("documents").select("status").eq("organization_id", orgId).eq("document_type", "opening_balance").neq("status", "void").maybeSingle(),
    supabase.from("organization_members").select("id", { count: "exact", head: true }).eq("organization_id", orgId),
  ]);

  const currency = context.organization.base_currency;
  const cash = sum(accounts.filter((a) => CASH_SUBTYPES.has(a.accountSubtype)).map((a) => a.balance));
  const base = `/o/${orgSlug}`;
  const steps = [
    { done: opening.data?.status === "posted", label: "Enter opening balances", href: `${base}/accountant/opening-balances` },
    { done: (members.count ?? 0) > 1, label: "Invite your team or accountant", href: `${base}/settings/users` },
    { done: true, label: "Review your tax profile", href: `${base}/settings/tax` },
  ];

  return (
    <>
      <PageHeader title={context.organization.name} description="Sales, purchases and full reports arrive in later phases." />
      <div className="grid gap-4 sm:grid-cols-3">
        <Card>
          <CardHeader>
            <CardDescription>Cash and bank</CardDescription>
            <CardTitle className="text-2xl">
              <Money value={cash} currency={currency} />
            </CardTitle>
          </CardHeader>
        </Card>
        <Card>
          <CardHeader>
            <CardDescription>Drafts waiting to be posted</CardDescription>
            <CardTitle className="text-2xl tabular-nums">{drafts.count ?? 0}</CardTitle>
          </CardHeader>
        </Card>
        <Card>
          <CardHeader>
            <CardDescription>Lock date</CardDescription>
            <CardTitle className="text-2xl">{context.organization.lock_date ?? "Not set"}</CardTitle>
          </CardHeader>
        </Card>
      </div>
      <Card className="mt-6">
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
    </>
  );
}
