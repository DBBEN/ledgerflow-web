"use server";

import { revalidatePath } from "next/cache";
import { parseInput } from "@/lib/action";
import { fail, type ActionResult } from "@/lib/errors";
import { getOrgContext } from "@/lib/org-context";
import { createClient } from "@/lib/supabase/server";
import { reminderSettingsSchema } from "./schemas";

export async function saveReminderSettings(orgSlug: string, input: unknown): Promise<ActionResult> {
  const { organization } = await getOrgContext(orgSlug);
  const parsed = parseInput(reminderSettingsSchema, input);
  if (!parsed.ok) return parsed;
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("organization_settings")
    .update({ payment_reminders: { enabled: parsed.data.enabled, days: [...parsed.data.days].sort((a, b) => a - b) } })
    .eq("organization_id", organization.id)
    .select("organization_id");
  if (error) return fail(error);
  if (!data?.length) return { ok: false, error: "You don't have permission to do that." };
  revalidatePath(`/o/${orgSlug}/settings/reminders`);
  return { ok: true, data: undefined };
}
