import type { Metadata } from "next";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { PageHeader } from "@/components/shared/page-header";
import { can, getOrgContext, requireAccess } from "@/lib/org-context";
import { settingsAccess } from "@/features/settings/sections";
import { LockDateForm } from "@/features/settings/components/lock-date-form";

export const metadata: Metadata = { title: "Lock date" };

export default async function LockDatePage({ params }: { params: Promise<{ orgSlug: string }> }) {
  const { orgSlug } = await params;
  const context = await getOrgContext(orgSlug);
  requireAccess(context, settingsAccess("lock-date"));
  return (
    <>
      <PageHeader title="Lock date" />
      <Card>
        <CardHeader>
          <CardTitle className="text-base">Close a period</CardTitle>
          <CardDescription>
            Lock the books once a period is filed or reviewed. The database enforces the lock for everyone, including
            Admins; remove the lock here if a correction is needed (the change is recorded in the audit log).
          </CardDescription>
        </CardHeader>
        <CardContent>
          <LockDateForm
            orgSlug={orgSlug}
            lockDate={context.organization.lock_date}
            disabled={!can(context, "settings.lock_date.manage")}
          />
        </CardContent>
      </Card>
    </>
  );
}
