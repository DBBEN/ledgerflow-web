import type { Metadata } from "next";
import { NewProductionOrder } from "@/features/inventory/production/pages";

export const metadata: Metadata = { title: "New production order" };

export default function Page({ params }: { params: Promise<{ orgSlug: string }> }) {
  return <NewProductionOrder params={params} />;
}
