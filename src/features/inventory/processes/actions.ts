"use server";

import { revalidatePath } from "next/cache";
import { parseInput } from "@/lib/action";
import { fail, type ActionResult } from "@/lib/errors";
import { getOrgContext } from "@/lib/org-context";
import { createClient } from "@/lib/supabase/server";
import { nullableArg } from "@/lib/supabase/rpc-args";
import { processSchema } from "./schemas";

export type SavedProcess = { id: string; name: string; cost_basis: "per_hour" | "per_unit" | "fixed"; rate: string; unit: string | null };

export async function saveProcess(orgSlug: string, processId: string | null, input: unknown): Promise<ActionResult<SavedProcess>> {
  const { organization } = await getOrgContext(orgSlug);
  const parsed = parseInput(processSchema, input);
  if (!parsed.ok) return parsed;
  const v = parsed.data;
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("save_process", {
    p_organization_id: organization.id,
    p_process_id: nullableArg(processId),
    p_process: {
      name: v.name,
      description: v.description,
      cost_basis: v.costBasis,
      rate: v.rate.replace(/,/g, "") || "0",
      unit: v.unit,
      is_active: v.isActive,
    },
  });
  if (error || !data) return fail(error);
  revalidatePath(`/o/${orgSlug}/inventory`, "layout");
  return { ok: true, data: { id: data.id, name: data.name, cost_basis: data.cost_basis, rate: String(data.rate), unit: data.unit } };
}
