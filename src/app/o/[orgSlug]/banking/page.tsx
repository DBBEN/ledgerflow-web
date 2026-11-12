import type { Metadata } from "next";
import Link from "next/link";
import { ArrowLeftRightIcon, PlusIcon, WandSparklesIcon } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { EmptyState } from "@/components/shared/empty-state";
import { Money } from "@/components/shared/money";
import { PageHeader } from "@/components/shared/page-header";
import { can, getOrgContext, requireAccess } from "@/lib/org-context";
import { ACCESS } from "@/lib/access";
import { SUBTYPE_LABELS } from "@/features/accountant/accounts/schemas";
import { BankAccountDialog } from "@/features/banking/components/bank-account-dialog";
import { getBankAccounts } from "@/features/banking/queries";
import { toStatementBalance } from "@/features/banking/schemas";
import { formatDate } from "@/features/reports/periods";

export const metadata: Metadata = { title: "Banking" };

export default async function BankingPage({
  params,
  searchParams,
}: {
  params: Promise<{ orgSlug: string }>;
  searchParams: Promise<{ new?: string }>;
}) {
  const { new: openNew } = await searchParams;
  const { orgSlug } = await params;
  const context = await getOrgContext(orgSlug);
  requireAccess(context, ACCESS.banking);
  const accounts = await getBankAccounts(context.organization.id);
  const currency = context.organization.base_currency;
  const base = `/o/${orgSlug}/banking`;

  return (
    <>
      <PageHeader
        title="Banking"
        description="Bank, e-wallet, credit card and cash accounts. Import statements, match them to the books and reconcile."
        actions={
          <>
            <Button variant="outline" asChild>
              <Link href={`${base}/rules`}>
                <WandSparklesIcon />
                Bank rules
              </Link>
            </Button>
            {can(context, "banking.transactions.manage") ? (
              <Button variant="outline" asChild>
                <Link href={`${base}/transfers/new`}>
                  <ArrowLeftRightIcon />
                  Transfer
                </Link>
              </Button>
            ) : null}
            {can(context, "banking.accounts.manage") ? (
              <BankAccountDialog
                defaultOpen={openNew === "account"}
                orgSlug={orgSlug}
                defaultValues={{ kind: "bank", code: "", name: "", institution: "", accountNumberLast4: "", description: "" }}
                trigger={
                  <Button>
                    <PlusIcon />
                    Add account
                  </Button>
                }
              />
            ) : null}
          </>
        }
      />
      {accounts.length === 0 ? (
        <EmptyState title="No money accounts yet" description="Add your bank, e-wallet or credit card to start." />
      ) : (
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {accounts.map((a) => (
            <Link key={a.account_id} href={`${base}/${a.account_id}`} className="group">
              <Card className={`h-full transition-colors group-hover:border-primary/40 ${a.is_active ? "" : "opacity-60"}`}>
                <CardHeader>
                  <CardDescription className="flex items-center justify-between gap-2">
                    <span>
                      {a.institution ?? SUBTYPE_LABELS[a.account_subtype as keyof typeof SUBTYPE_LABELS] ?? "Account"}
                      {a.account_number_last4 ? ` ···· ${a.account_number_last4}` : ""}
                    </span>
                    {a.to_review > 0 ? <Badge>{a.to_review} to review</Badge> : null}
                  </CardDescription>
                  <CardTitle className="text-base">
                    {a.name} <span className="font-normal text-muted-foreground">{a.code}</span>
                  </CardTitle>
                  <div className="text-2xl font-semibold tabular-nums">
                    <Money value={toStatementBalance(a.book_balance, a.account_subtype)} currency={currency} />
                  </div>
                  <CardDescription>
                    {a.account_subtype === "credit_card" ? "Owed per the books" : "Balance per the books"}
                    {" · "}
                    {a.last_reconciled_date ? `reconciled to ${formatDate(a.last_reconciled_date)}` : "not reconciled yet"}
                  </CardDescription>
                </CardHeader>
              </Card>
            </Link>
          ))}
        </div>
      )}
    </>
  );
}
