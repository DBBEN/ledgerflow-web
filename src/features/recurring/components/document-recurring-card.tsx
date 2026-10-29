import Link from "next/link";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { createClient } from "@/lib/supabase/server";
import { recurringHref } from "../paths";
import { describeFrequency } from "../schemas";
import { UseAsTemplateButton } from "./schedule-actions";
import { ScheduleDialog } from "./schedule-dialog";

// On an invoice, bill or expense: the schedule that created it, or a way to make it recurring.
export async function DocumentRecurringCard({
  orgSlug,
  doc,
  canCreate,
  canPost,
}: {
  orgSlug: string;
  doc: { id: string; document_type: string; status: string; is_opening: boolean; document_date: string; recurring_schedule_id: string | null; contactName: string | null };
  canCreate: boolean;
  canPost: boolean;
}) {
  if (!["invoice", "bill", "expense"].includes(doc.document_type) || doc.is_opening) return null;

  if (doc.recurring_schedule_id) {
    const supabase = await createClient();
    const { data: s } = await supabase
      .from("recurring_schedules")
      .select("id, name, frequency, interval_count, next_run_date, status")
      .eq("id", doc.recurring_schedule_id)
      .maybeSingle();
    if (!s) return null;
    return (
      <Card>
        <CardHeader>
          <CardTitle className="text-base">Recurring</CardTitle>
        </CardHeader>
        <CardContent className="space-y-2 text-sm">
          <p>
            Created by{" "}
            <Link href={recurringHref(orgSlug, doc.document_type, s.id)} className="font-medium hover:underline">
              {s.name}
            </Link>{" "}
            ({describeFrequency(s.frequency, s.interval_count).toLowerCase()}
            {s.next_run_date ? `, next on ${s.next_run_date}` : ""}).
          </p>
          {canCreate && s.status !== "ended" && doc.status !== "void" ? (
            <UseAsTemplateButton orgSlug={orgSlug} scheduleId={s.id} documentId={doc.id} />
          ) : null}
        </CardContent>
      </Card>
    );
  }

  if (!canCreate || doc.status === "void") return null;
  const label = doc.document_type === "invoice" ? "invoice" : doc.document_type;
  return (
    <ScheduleDialog
      orgSlug={orgSlug}
      documentType={doc.document_type}
      sourceDocumentId={doc.id}
      canPost={canPost}
      triggerLabel="Make recurring"
      defaultValues={{
        name: `${doc.contactName ?? "Monthly"} ${label}`.trim(),
        frequency: "monthly",
        intervalCount: "1",
        startDate: nextMonth(doc.document_date),
        ends: "never",
        endDate: "",
        maxOccurrences: "",
        autoPost: false,
        autoSend: false,
      }}
    />
  );
}

// The same day next month (clamped to the month's end), as the first date of a new schedule.
function nextMonth(date: string) {
  const [y, m, d] = date.split("-").map(Number);
  const last = new Date(Date.UTC(y, m + 1, 0)).getUTCDate();
  const next = new Date(Date.UTC(y, m, Math.min(d, last)));
  return next.toISOString().slice(0, 10);
}
