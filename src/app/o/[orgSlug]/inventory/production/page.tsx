import type { Metadata } from "next";
import { ProductionList } from "@/features/inventory/production/pages";

export const metadata: Metadata = { title: "Production" };

export default function Page({ params }: { params: Promise<{ orgSlug: string }> }) {
  return <ProductionList params={params} />;
}
