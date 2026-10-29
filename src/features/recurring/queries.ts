import "server-only";
import { createClient } from "@/lib/supabase/server";
import type { Enums } from "@/lib/db.types";

const COLUMNS =
  "id, name, document_type, contact_id, frequency, interval_count, start_date, end_date, max_occurrences, next_run_date, occurrences, last_document_date, auto_post, auto_send, status, run_as, last_run_at, last_error, template, contacts(display_name)";

export async function listRecurringSchedules(organizationId: string, types: Enums<"document_type">[]) {
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("recurring_schedules")
    .select(COLUMNS)
    .eq("organization_id", organizationId)
    .in("document_type", types)
    .order("status")
    .order("next_run_date", { ascending: true, nullsFirst: false })
    .order("name");
  if (error) throw error;
  return data ?? [];
}

export async function getRecurringSchedule(organizationId: string, scheduleId: string) {
  const supabase = await createClient();
  const { data: schedule } = await supabase.from("recurring_schedules").select(COLUMNS).eq("organization_id", organizationId).eq("id", scheduleId).maybeSingle();
  if (!schedule) return null;
  const [documents, runAs] = await Promise.all([
    supabase
      .from("documents")
      .select("id, document_type, number, status, document_date, total::text, balance_due::text, sent_at")
      .eq("recurring_schedule_id", scheduleId)
      .order("document_date", { ascending: false })
      .limit(100),
    supabase.from("profiles").select("full_name, email").eq("id", schedule.run_as).maybeSingle(),
  ]);
  return { schedule, documents: documents.data ?? [], runAs: runAs.data };
}

export type RecurringScheduleDetail = NonNullable<Awaited<ReturnType<typeof getRecurringSchedule>>>;
export type RecurringScheduleRow = Awaited<ReturnType<typeof listRecurringSchedules>>[number];
