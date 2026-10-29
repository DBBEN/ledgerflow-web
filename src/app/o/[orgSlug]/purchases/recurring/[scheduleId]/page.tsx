import type { Metadata } from "next";
import { RecurringDetailPage } from "@/features/recurring/components/schedule-pages";

export const metadata: Metadata = { title: "Recurring schedule" };

export default async function Page({ params }: { params: Promise<{ orgSlug: string; scheduleId: string }> }) {
  const { orgSlug, scheduleId } = await params;
  return <RecurringDetailPage orgSlug={orgSlug} area="purchases" scheduleId={scheduleId} />;
}
