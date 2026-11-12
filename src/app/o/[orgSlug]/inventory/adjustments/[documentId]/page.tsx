import type { Metadata } from "next";
import { StockDocumentPage } from "@/features/inventory/stock/pages";

export const metadata: Metadata = { title: "Adjustments" };

export default function Page({ params }: { params: Promise<{ orgSlug: string; documentId: string }> }) {
  return <StockDocumentPage params={params} type="inventory_adjustment" />;
}
