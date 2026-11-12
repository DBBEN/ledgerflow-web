import type { Metadata } from "next";
import { BomPage } from "@/features/inventory/production/pages";

export const metadata: Metadata = { title: "New BOM" };

export default function Page({ params }: { params: Promise<{ orgSlug: string }> }) {
  return <BomPage params={params} />;
}
