import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { PageHeader } from "@/components/shared/page-header";
import { can, getOrgContext } from "@/lib/org-context";
import { getItemFormLookups } from "@/features/items/queries";
import { EMPTY_ITEM } from "@/features/items/schemas";
import { ItemForm } from "@/features/items/components/item-form";

export const metadata: Metadata = { title: "New item" };

export default async function NewItemPage({ params }: { params: Promise<{ orgSlug: string }> }) {
  const { orgSlug } = await params;
  const context = await getOrgContext(orgSlug);
  if (!can(context, "items.records.manage")) notFound();
  const lookups = await getItemFormLookups(context.organization.id);
  return (
    <>
      <PageHeader title="New item" />
      <ItemForm
        orgSlug={orgSlug}
        organizationId={context.organization.id}
        defaultValues={EMPTY_ITEM}
        imageUrl={null}
        lookups={lookups}
        canManageProcesses={can(context, "inventory.production.manage")}
      />
    </>
  );
}
