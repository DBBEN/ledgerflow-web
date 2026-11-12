import type { Metadata } from "next";
import { StockDocumentPage } from "@/features/inventory/stock/pages";

export const metadata: Metadata = { title: "Transfers" };

export default function Page({ params }: { params: Promise<{ orgSlug: string; documentId: string }> }) {
  return <StockDocumentPage params={params} type="transfer_order" />;
}
