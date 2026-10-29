import type { Metadata } from "next";
import { Card, CardContent } from "@/components/ui/card";
import { PageHeader } from "@/components/shared/page-header";
import { getOrgContext, requireAccess } from "@/lib/org-context";
import { createClient } from "@/lib/supabase/server";
import { settingsAccess } from "@/features/settings/sections";
import { fromStoredSettings } from "@/features/approvals/schemas";
import { ApprovalSettingsForm } from "@/features/approvals/components/approval-settings-form";

export const metadata: Metadata = { title: "Approvals" };

export default async function ApprovalSettingsPage({ params }: { params: Promise<{ orgSlug: string }> }) {
  const { orgSlug } = await params;
  const context = await getOrgContext(orgSlug);
  requireAccess(context, settingsAccess("approvals"));
  const supabase = await createClient();
  const { data } = await supabase.from("organization_settings").select("approvals").eq("organization_id", context.organization.id).single();

  return (
    <>
      <PageHeader title="Approvals" description="A second person checks documents before they reach the books." />
      <Card>
        <CardContent className="pt-6">
          <ApprovalSettingsForm orgSlug={orgSlug} initial={fromStoredSettings(data?.approvals)} currency={context.organization.base_currency} />
        </CardContent>
      </Card>
    </>
  );
}
