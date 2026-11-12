import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { PageHeader } from "@/components/shared/page-header";
import { can, getOrgContext } from "@/lib/org-context";
import { getItem, getItemFormLookups } from "@/features/items/queries";
import { itemToInput } from "@/features/items/schemas";
import { ItemForm } from "@/features/items/components/item-form";

export const metadata: Metadata = { title: "Item" };

export default async function ItemPage({ params }: { params: Promise<{ orgSlug: string; itemId: string }> }) {
  const { orgSlug, itemId } = await params;
  const context = await getOrgContext(orgSlug);
  const orgId = context.organization.id;
  const [item, lookups] = await Promise.all([getItem(orgId, itemId), getItemFormLookups(orgId)]);
  if (!item || !can(context, "items.records.manage")) notFound();
  return (
    <>
      <PageHeader title={item.name} description={item.is_active ? undefined : "Archived"} />
      <ItemForm
        orgSlug={orgSlug}
        organizationId={orgId}
        itemId={item.id}
        defaultValues={itemToInput(item)}
        imageUrl={item.imageUrl}
        lookups={lookups}
        canManageProcesses={can(context, "inventory.production.manage")}
      />
    </>
  );
}
