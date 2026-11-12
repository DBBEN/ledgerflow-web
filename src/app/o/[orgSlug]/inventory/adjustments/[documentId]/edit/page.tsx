import type { Metadata } from "next";
import { EditStockDocument } from "@/features/inventory/stock/pages";

export const metadata: Metadata = { title: "Edit" };

export default function Page({ params }: { params: Promise<{ orgSlug: string; documentId: string }> }) {
  return <EditStockDocument params={params} type="inventory_adjustment" />;
}
