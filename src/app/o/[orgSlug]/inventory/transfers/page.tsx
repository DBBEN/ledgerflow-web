import type { Metadata } from "next";
import { StockDocumentList } from "@/features/inventory/stock/pages";

export const metadata: Metadata = { title: "Transfers" };

export default function Page({ params }: { params: Promise<{ orgSlug: string }> }) {
  return <StockDocumentList params={params} type="transfer_order" />;
}
