import type { Metadata } from "next";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { PageHeader } from "@/components/shared/page-header";
import { can, getOrgContext, requireAccess } from "@/lib/org-context";
import { createClient } from "@/lib/supabase/server";
import { settingsAccess } from "@/features/settings/sections";
import { reminderSettingsSchema } from "@/features/settings/reminders/schemas";
import { ReminderSettingsForm } from "@/features/settings/reminders/reminder-settings-form";

export const metadata: Metadata = { title: "Payment reminders" };

export default async function RemindersPage({ params }: { params: Promise<{ orgSlug: string }> }) {
  const { orgSlug } = await params;
  const context = await getOrgContext(orgSlug);
  requireAccess(context, settingsAccess("reminders"));
  const supabase = await createClient();
  const { data } = await supabase.from("organization_settings").select("payment_reminders").eq("organization_id", context.organization.id).single();
  const parsed = reminderSettingsSchema.safeParse(data?.payment_reminders);
  const initial = parsed.success ? parsed.data : { enabled: false, days: [-3, 1, 7, 30] };

  return (
    <>
      <PageHeader
        title="Payment reminders"
        description="Reminders go out by email each morning with the invoice attached, once per day you choose, while the invoice is unpaid."
      />
      <Card>
        <CardHeader>
          <CardTitle className="text-base">When to remind customers</CardTitle>
          <CardDescription>
            Customers without an email address, or with reminders turned off on their record, get none. Each sent reminder is listed on its invoice.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <ReminderSettingsForm orgSlug={orgSlug} initial={initial} canManage={can(context, "settings.organization.manage")} />
        </CardContent>
      </Card>
    </>
  );
}
