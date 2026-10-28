import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { PageHeader } from "@/components/shared/page-header";
import { StatusBadge } from "@/components/shared/status-badge";
import { can, getOrgContext } from "@/lib/org-context";
import { getJournalDocument, getLedgerEntries, getOpeningBalanceDocumentId, listPostingAccounts } from "@/features/accountant/journals/queries";
import { amountForInput } from "@/features/accountant/journals/schemas";
import { OpeningBalancesForm } from "@/features/accountant/journals/components/opening-balances-form";
import { LedgerEntries } from "@/features/accountant/journals/components/ledger-entries";

export const metadata: Metadata = { title: "Opening balances" };

function dayBefore(date: string) {
  const d = new Date(`${date}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() - 1);
  return d.toISOString().slice(0, 10);
}

export default async function OpeningBalancesPage({ params }: { params: Promise<{ orgSlug: string }> }) {
  const { orgSlug } = await params;
  const context = await getOrgContext(orgSlug);
  const orgId = context.organization.id;
  const canManage = can(context, "accountant.opening_balances.manage");
  const documentId = await getOpeningBalanceDocumentId(orgId);
  const [doc, accounts, entries] = await Promise.all([
    documentId ? getJournalDocument(orgId, documentId) : null,
    listPostingAccounts(orgId),
    documentId ? getLedgerEntries(orgId, documentId) : [],
  ]);
  if (!canManage && !doc) notFound();
  const currency = context.organization.base_currency;

  return (
    <>
      <PageHeader
        title="Opening balances"
        description={`Balances as of ${dayBefore(context.organization.books_start_date)}, the day before you started recording in LedgerFlow.`}
        actions={doc ? <StatusBadge status={doc.status} /> : null}
      />
      <div className="space-y-6">
        <Card>
          <CardHeader>
            <CardTitle className="text-base">Account balances</CardTitle>
            <CardDescription>
              Enter debit balances for assets and expenses and credit balances for liabilities, equity and income. Any
              difference goes to Opening Balance Equity. Enter unpaid customer invoices and supplier bills as opening
              invoices and bills once Sales and Purchases are available.
            </CardDescription>
          </CardHeader>
          <CardContent>
            {canManage ? (
              <OpeningBalancesForm
                orgSlug={orgSlug}
                documentId={doc?.id ?? null}
                isPosted={doc?.status === "posted"}
                accounts={accounts}
                currency={currency}
                defaultLines={(doc?.lines ?? []).map((l) => ({
                  accountId: l.accountId,
                  description: l.description ?? "",
                  debit: amountForInput(l.debit),
                  credit: amountForInput(l.credit),
                }))}
              />
            ) : (
              <p className="text-sm text-muted-foreground">You can view, but not change, opening balances.</p>
            )}
          </CardContent>
        </Card>
        {entries.length ? (
          <Card>
            <CardHeader>
              <CardTitle className="text-base">Ledger entries</CardTitle>
            </CardHeader>
            <CardContent>
              <LedgerEntries entries={entries} currency={currency} />
            </CardContent>
          </Card>
        ) : null}
      </div>
    </>
  );
}
