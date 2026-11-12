import type { Metadata } from "next";
import { NewStockDocument } from "@/features/inventory/stock/pages";

export const metadata: Metadata = { title: "New" };

export default function Page({ params }: { params: Promise<{ orgSlug: string }> }) {
  return <NewStockDocument params={params} type="inventory_adjustment" />;
}
