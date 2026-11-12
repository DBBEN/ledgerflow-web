import { redirect } from "next/navigation";

// Items moved under Inventory in Phase 7.
export default async function OldItemsPage({ params }: { params: Promise<{ orgSlug: string }> }) {
  const { orgSlug } = await params;
  redirect(`/o/${orgSlug}/inventory/items`);
}
