import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeftIcon } from "lucide-react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Table, TableBody, TableCell, TableFooter, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Money } from "@/components/shared/money";
import { PageHeader } from "@/components/shared/page-header";
import { StatusBadge } from "@/components/shared/status-badge";
import { can, getOrgContext } from "@/lib/org-context";
import { getDocumentHistory } from "@/features/audit/queries";
import { HistoryTimeline } from "@/features/audit/components/history-timeline";
import { getJournalDocument, getLedgerEntries } from "@/features/accountant/journals/queries";
import { journalTotals } from "@/features/accountant/journals/schemas";
import { JournalActions } from "@/features/accountant/journals/components/journal-actions";
import { listAttachments } from "@/features/attachments/queries";
import { AttachmentsCard } from "@/features/attachments/components/attachments-card";
import { LedgerEntries } from "@/features/accountant/journals/components/ledger-entries";

export const metadata: Metadata = { title: "Journal" };

export default async function JournalPage({ params }: { params: Promise<{ orgSlug: string; documentId: string }> }) {
  const { orgSlug, documentId } = await params;
  const context = await getOrgContext(orgSlug);
  const orgId = context.organization.id;
  const journal = await getJournalDocument(orgId, documentId);
  if (!journal || journal.documentType !== "journal") notFound();

  const [entries, history, attachments] = await Promise.all([
    getLedgerEntries(orgId, documentId),
    getDocumentHistory(orgId, documentId),
    listAttachments(orgId, documentId),
  ]);
  const currency = context.organization.base_currency;
  const totals = journalTotals(journal.lines);
  const base = `/o/${orgSlug}/accountant/journals`;

  return (
    <>
      <Link href={base} className="mb-3 inline-flex items-center gap-1 text-sm text-muted-foreground hover:underline">
        <ArrowLeftIcon className="size-4" />
        Manual journals
      </Link>
      <PageHeader
        title={journal.number ?? "Draft journal"}
        description={
          <span className="flex flex-wrap items-center gap-2">
            <StatusBadge status={journal.status} />
            <span>{journal.documentDate}</span>
            {journal.reference ? <span>· {journal.reference}</span> : null}
          </span>
        }
        actions={
          <JournalActions
            orgSlug={orgSlug}
            documentId={journal.id}
            status={journal.status}
            editHref={`${base}/${journal.id}/edit`}
            listHref={base}
            permissions={{
              create: can(context, "accountant.journals.create"),
              post: can(context, "accountant.journals.post"),
              void: can(context, "accountant.journals.void"),
            }}
          />
        }
      />

      {journal.status === "void" && journal.voidReason ? (
        <p className="mb-4 text-sm text-muted-foreground">Void reason: {journal.voidReason}</p>
      ) : null}

      <div className="grid gap-6 lg:grid-cols-3">
        <div className="space-y-6 lg:col-span-2">
          <div className="overflow-x-auto rounded-lg border">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Account</TableHead>
                  <TableHead>Description</TableHead>
                  <TableHead className="text-right">Debit</TableHead>
                  <TableHead className="text-right">Credit</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {journal.lines.map((line, i) => (
                  <TableRow key={i}>
                    <TableCell>
                      <span className="font-mono text-xs text-muted-foreground">{line.accountCode}</span> {line.accountName}
                    </TableCell>
                    <TableCell className="text-muted-foreground">{line.description}</TableCell>
                    <TableCell className="text-right">
                      <Money value={line.debit} currency={currency} blankZero />
                    </TableCell>
                    <TableCell className="text-right">
                      <Money value={line.credit} currency={currency} blankZero />
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
              <TableFooter>
                <TableRow>
                  <TableCell colSpan={2}>Total</TableCell>
                  <TableCell className="text-right">
                    <Money value={totals.debit} currency={currency} />
                  </TableCell>
                  <TableCell className="text-right">
                    <Money value={totals.credit} currency={currency} />
                  </TableCell>
                </TableRow>
              </TableFooter>
            </Table>
          </div>
          {journal.notes ? <p className="text-sm whitespace-pre-wrap text-muted-foreground">{journal.notes}</p> : null}

          <Card>
            <CardHeader>
              <CardTitle className="text-base">Ledger entries</CardTitle>
            </CardHeader>
            <CardContent>
              <LedgerEntries entries={entries} currency={currency} />
            </CardContent>
          </Card>
        </div>

        <div className="space-y-6">
          <AttachmentsCard orgSlug={orgSlug} organizationId={orgId} documentId={documentId} attachments={attachments} canAttach={can(context, "attachments.files.manage")} />
          <Card>
            <CardHeader>
              <CardTitle className="text-base">History</CardTitle>
            </CardHeader>
            <CardContent>
              <HistoryTimeline events={history} />
            </CardContent>
          </Card>
        </div>
      </div>
    </>
  );
}
