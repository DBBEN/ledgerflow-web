import type { Metadata } from "next";
import { RecurringListPage } from "@/features/recurring/components/schedule-pages";

export const metadata: Metadata = { title: "Recurring bills and expenses" };

export default async function Page({ params }: { params: Promise<{ orgSlug: string }> }) {
  const { orgSlug } = await params;
  return <RecurringListPage orgSlug={orgSlug} area="purchases" />;
}
