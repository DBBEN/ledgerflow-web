"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { parseInput } from "@/lib/action";
import { fail, type ActionResult } from "@/lib/errors";
import { getOrgContext } from "@/lib/org-context";
import { createClient } from "@/lib/supabase/server";

const receiptSchema = z.object({
  received: z.boolean(),
  certificateNo: z.string().trim().max(60),
  receivedDate: z.union([z.iso.date(), z.literal("")]),
  notes: z.string().trim().max(1000),
}).refine((v) => !v.received || v.receivedDate !== "", { path: ["receivedDate"], message: "Enter the date received" });

// Marks a BIR 2307 from a customer as received (or back to expected).
export async function updateCertificate(orgSlug: string, certificateId: string, input: unknown): Promise<ActionResult> {
  const { organization } = await getOrgContext(orgSlug);
  const parsed = parseInput(receiptSchema, input);
  if (!parsed.ok) return parsed;
  const v = parsed.data;
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("withholding_certificates")
    .update({
      status: v.received ? "received" : "expected",
      certificate_no: v.certificateNo || null,
      received_date: v.received ? v.receivedDate : null,
      notes: v.notes || null,
    })
    .eq("id", certificateId)
    .eq("organization_id", organization.id)
    .select("id");
  if (error) return fail(error);
  if (!data?.length) return { ok: false, error: "You don't have permission to do that." };
  revalidatePath(`/o/${orgSlug}/sales/withholding`);
  return { ok: true, data: undefined };
}
