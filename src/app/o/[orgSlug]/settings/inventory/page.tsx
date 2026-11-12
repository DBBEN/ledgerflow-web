import type { Metadata } from "next";
import { Card, CardContent } from "@/components/ui/card";
import { PageHeader } from "@/components/shared/page-header";
import { getOrgContext, requireAccess } from "@/lib/org-context";
import { createClient } from "@/lib/supabase/server";
import { settingsAccess } from "@/features/settings/sections";
import { InventorySettingsForm } from "@/features/inventory/stock/components/inventory-settings-form";

export const metadata: Metadata = { title: "Inventory" };

export default async function InventorySettingsPage({ params }: { params: Promise<{ orgSlug: string }> }) {
  const { orgSlug } = await params;
  const context = await getOrgContext(orgSlug);
  requireAccess(context, settingsAccess("inventory"));
  const orgId = context.organization.id;
  const supabase = await createClient();
  const [{ data: settings }, { count }] = await Promise.all([
    supabase.from("organization_settings").select("costing_method, allow_negative_stock").eq("organization_id", orgId).single(),
    supabase.from("stock_movements").select("id", { count: "exact", head: true }).eq("organization_id", orgId),
  ]);

  return (
    <>
      <PageHeader title="Inventory" description="How stock is costed when it is sold, used or written off." />
      <Card>
        <CardContent className="pt-6">
          <InventorySettingsForm
            orgSlug={orgSlug}
            locked={(count ?? 0) > 0}
            initial={{
              costingMethod: settings?.costing_method === "fifo" ? "fifo" : "weighted_average",
              allowNegativeStock: settings?.allow_negative_stock ?? false,
            }}
          />
        </CardContent>
      </Card>
    </>
  );
}
