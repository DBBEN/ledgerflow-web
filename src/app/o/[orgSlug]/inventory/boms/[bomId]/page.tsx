import type { Metadata } from "next";
import { BomPage } from "@/features/inventory/production/pages";

export const metadata: Metadata = { title: "BOM" };

export default function Page({ params }: { params: Promise<{ orgSlug: string; bomId: string }> }) {
  return <BomPage params={params} />;
}
