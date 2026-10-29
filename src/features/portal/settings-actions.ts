"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { parseInput } from "@/lib/action";
import { fail, type ActionResult } from "@/lib/errors";
import { getOrgContext } from "@/lib/org-context";
import { createClient } from "@/lib/supabase/server";
import { availableGateways } from "@/lib/payments";

const settingsSchema = z
  .object({ enabled: z.boolean(), provider: z.string(), accountId: z.string() })
  .superRefine((v, ctx) => {
    if (v.enabled && !availableGateways().some((g) => g.key === v.provider)) ctx.addIssue({ code: "custom", path: ["provider"], message: "Choose a payment provider" });
    if (v.enabled && !v.accountId) ctx.addIssue({ code: "custom", path: ["accountId"], message: "Choose where payments are deposited" });
  });

export async function saveOnlinePaymentSettings(orgSlug: string, input: unknown): Promise<ActionResult> {
  const { organization } = await getOrgContext(orgSlug);
  const parsed = parseInput(settingsSchema, input);
  if (!parsed.ok) return parsed;
  const supabase = await createClient();
  const { error } = await supabase.rpc("save_online_payment_settings", {
    p_organization_id: organization.id,
    p_settings: { enabled: parsed.data.enabled, provider: parsed.data.provider, account_id: parsed.data.accountId },
  });
  if (error) return fail(error);
  revalidatePath(`/o/${orgSlug}/settings/online-payments`);
  return { ok: true, data: undefined };
}
