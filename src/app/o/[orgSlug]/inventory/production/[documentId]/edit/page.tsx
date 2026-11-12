import type { Metadata } from "next";
import { EditProductionOrder } from "@/features/inventory/production/pages";

export const metadata: Metadata = { title: "Edit production order" };

export default function Page({ params }: { params: Promise<{ orgSlug: string; documentId: string }> }) {
  return <EditProductionOrder params={params} />;
}
