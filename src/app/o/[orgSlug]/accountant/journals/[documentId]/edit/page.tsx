import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Card, CardContent } from "@/components/ui/card";
import { PageHeader } from "@/components/shared/page-header";
import { can, getOrgContext } from "@/lib/org-context";
import { getJournalDocument, listPostingAccounts } from "@/features/accountant/journals/queries";
import { JournalForm } from "@/features/accountant/journals/components/journal-form";
import { amountForInput } from "@/features/accountant/journals/schemas";

export const metadata: Metadata = { title: "Edit journal" };

export default async function EditJournalPage({ params }: { params: Promise<{ orgSlug: string; documentId: string }> }) {
  const { orgSlug, documentId } = await params;
  const context = await getOrgContext(orgSlug);
  const journal = await getJournalDocument(context.organization.id, documentId);
  if (!journal || journal.documentType !== "journal" || journal.status === "void") notFound();
  const isPosted = journal.status === "posted";
  if (!can(context, isPosted ? "accountant.journals.post" : "accountant.journals.create")) notFound();
  const accounts = await listPostingAccounts(context.organization.id);

  return (
    <>
      <PageHeader title={`Edit ${journal.number ?? "draft journal"}`} />
      <Card>
        <CardContent>
          <JournalForm
            orgSlug={orgSlug}
            documentId={journal.id}
            isPosted={isPosted}
            accounts={accounts}
            currency={context.organization.base_currency}
            canPost={can(context, "accountant.journals.post")}
            defaultValues={{
              documentDate: journal.documentDate,
              reference: journal.reference ?? "",
              notes: journal.notes ?? "",
              lines: journal.lines.map((l) => ({
                accountId: l.accountId,
                description: l.description ?? "",
                debit: amountForInput(l.debit),
                credit: amountForInput(l.credit),
              })),
            }}
          />
        </CardContent>
      </Card>
    </>
  );
}
