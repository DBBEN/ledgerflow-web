"use server";

import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { parseInput } from "@/lib/action";
import { fail, type ActionResult } from "@/lib/errors";
import { getOrgContext } from "@/lib/org-context";
import { createClient } from "@/lib/supabase/server";
import { nullableArg } from "@/lib/supabase/rpc-args";
import { recurringHref } from "./paths";
import { recurringScheduleSchema, toRpcSettings } from "./schemas";

// Creates a schedule from a document (sourceDocumentId) or edits one's settings.
export async function saveRecurringSchedule(
  orgSlug: string,
  scheduleId: string | null,
  sourceDocumentId: string | null,
  input: unknown,
): Promise<ActionResult> {
  const { organization } = await getOrgContext(orgSlug);
  const parsed = parseInput(recurringScheduleSchema, input);
  if (!parsed.ok) return parsed;
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("save_recurring_schedule", {
    p_organization_id: organization.id,
    p_schedule_id: nullableArg(scheduleId),
    p_settings: toRpcSettings(parsed.data),
    p_source_document_id: sourceDocumentId ?? undefined,
  });
  if (error) return fail(error);
  revalidatePath(`/o/${orgSlug}`, "layout");
  if (!scheduleId) redirect(recurringHref(orgSlug, data.document_type, data.id));
  return { ok: true, data: undefined };
}

// Future documents of the schedule copy this one (its lines, terms and notes).
export async function setScheduleTemplate(orgSlug: string, scheduleId: string, documentId: string): Promise<ActionResult> {
  const { organization } = await getOrgContext(orgSlug);
  const supabase = await createClient();
  const { data: s } = await supabase.from("recurring_schedules").select("*").eq("id", scheduleId).maybeSingle();
  if (!s) return { ok: false, error: "Schedule not found." };
  const { error } = await supabase.rpc("save_recurring_schedule", {
    p_organization_id: organization.id,
    p_schedule_id: scheduleId,
    p_settings: {
      name: s.name, frequency: s.frequency, interval_count: s.interval_count, start_date: s.start_date, end_date: s.end_date,
      max_occurrences: s.max_occurrences, auto_post: s.auto_post, auto_send: s.auto_send,
    },
    p_source_document_id: documentId,
  });
  if (error) return fail(error);
  revalidatePath(`/o/${orgSlug}`, "layout");
  return { ok: true, data: undefined };
}

export async function setRecurringScheduleStatus(orgSlug: string, scheduleId: string, status: "active" | "paused" | "ended"): Promise<ActionResult> {
  await getOrgContext(orgSlug);
  const supabase = await createClient();
  const { error } = await supabase.rpc("set_recurring_schedule_status", { p_schedule_id: scheduleId, p_status: status });
  if (error) return fail(error);
  revalidatePath(`/o/${orgSlug}`, "layout");
  return { ok: true, data: undefined };
}

export async function deleteRecurringSchedule(orgSlug: string, scheduleId: string, listHref: string): Promise<ActionResult> {
  await getOrgContext(orgSlug);
  const supabase = await createClient();
  const { error } = await supabase.rpc("delete_recurring_schedule", { p_schedule_id: scheduleId });
  if (error) return fail(error);
  revalidatePath(`/o/${orgSlug}`, "layout");
  redirect(listHref);
}

// Creates what is due today now instead of waiting for the daily job. Auto-sent invoices are
// emailed by the daily job.
export async function runRecurringSchedulesNow(orgSlug: string): Promise<ActionResult<{ created: number }>> {
  const { organization } = await getOrgContext(orgSlug);
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("run_recurring_schedules", { p_organization_id: organization.id });
  if (error) return fail(error);
  revalidatePath(`/o/${orgSlug}`, "layout");
  return { ok: true, data: { created: data?.length ?? 0 } };
}
