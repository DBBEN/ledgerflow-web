import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Card, CardContent } from "@/components/ui/card";
import { PageHeader } from "@/components/shared/page-header";
import { can, getOrgContext } from "@/lib/org-context";
import { listPostingAccounts } from "@/features/accountant/journals/queries";
import { JournalForm } from "@/features/accountant/journals/components/journal-form";

export const metadata: Metadata = { title: "New journal" };

export default async function NewJournalPage({ params }: { params: Promise<{ orgSlug: string }> }) {
  const { orgSlug } = await params;
  const context = await getOrgContext(orgSlug);
  if (!can(context, "accountant.journals.create")) notFound();
  const accounts = await listPostingAccounts(context.organization.id);

  return (
    <>
      <PageHeader title="New journal" />
      <Card>
        <CardContent>
          <JournalForm
            orgSlug={orgSlug}
            accounts={accounts}
            currency={context.organization.base_currency}
            canPost={can(context, "accountant.journals.post")}
          />
        </CardContent>
      </Card>
    </>
  );
}
