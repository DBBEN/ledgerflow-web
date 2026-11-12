import type { Metadata } from "next";
import { ProductionOrderPage } from "@/features/inventory/production/pages";

export const metadata: Metadata = { title: "Production order" };

export default function Page({ params }: { params: Promise<{ orgSlug: string; documentId: string }> }) {
  return <ProductionOrderPage params={params} />;
}
