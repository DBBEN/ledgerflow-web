import type { Metadata } from "next";
import { BomList } from "@/features/inventory/production/pages";

export const metadata: Metadata = { title: "BOMs" };

export default function Page({ params }: { params: Promise<{ orgSlug: string }> }) {
  return <BomList params={params} />;
}
