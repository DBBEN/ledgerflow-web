"use server";

import { revalidatePath } from "next/cache";
import { parseInput } from "@/lib/action";
import { fail, type ActionResult } from "@/lib/errors";
import { getOrgContext } from "@/lib/org-context";
import { createClient } from "@/lib/supabase/server";
import { nullableArg } from "@/lib/supabase/rpc-args";
import { fleetAssetSchema } from "./schemas";

export async function saveFleetAsset(orgSlug: string, assetId: string | null, input: unknown): Promise<ActionResult> {
  const { organization } = await getOrgContext(orgSlug);
  const parsed = parseInput(fleetAssetSchema, input);
  if (!parsed.ok) return parsed;
  const v = parsed.data;
  const supabase = await createClient();
  const { error } = await supabase.rpc("save_fleet_asset", {
    p_organization_id: organization.id,
    p_asset_id: nullableArg(assetId),
    p_asset: {
      kind: v.kind,
      name: v.name,
      status: v.status,
      plate_number: v.plateNumber,
      driver_name: v.driverName,
      capacity: v.capacity,
      process_id: v.processId,
      hourly_rate: v.hourlyRate.replace(/,/g, ""),
      notes: v.notes,
    },
  });
  if (error) return fail(error);
  revalidatePath(`/o/${orgSlug}/inventory/fleet`);
  return { ok: true, data: undefined };
}
