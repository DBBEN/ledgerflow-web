"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { parseInput } from "@/lib/action";
import { fail, type ActionResult } from "@/lib/errors";
import { getOrgContext } from "@/lib/org-context";
import { createClient } from "@/lib/supabase/server";

const issueSchema = z
  .object({
    issued: z.boolean(),
    certificateNo: z.string().trim().max(60),
    issuedDate: z.union([z.iso.date(), z.literal("")]),
    notes: z.string().trim().max(1000),
  })
  .refine((v) => !v.issued || v.issuedDate !== "", { path: ["issuedDate"], message: "Enter the date issued" });

// Marks a BIR 2307 we owe a vendor as issued (or back to pending).
export async function updateIssuedCertificate(orgSlug: string, certificateId: string, input: unknown): Promise<ActionResult> {
  const { organization } = await getOrgContext(orgSlug);
  const parsed = parseInput(issueSchema, input);
  if (!parsed.ok) return parsed;
  const v = parsed.data;
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("withholding_certificates")
    .update({
      status: v.issued ? "issued" : "expected",
      certificate_no: v.certificateNo || null,
      issued_date: v.issued ? v.issuedDate : null,
      notes: v.notes || null,
    })
    .eq("id", certificateId)
    .eq("organization_id", organization.id)
    .eq("direction", "issued")
    .select("id");
  if (error) return fail(error);
  if (!data?.length) return { ok: false, error: "You don't have permission to do that." };
  revalidatePath(`/o/${orgSlug}/purchases/withholding`);
  return { ok: true, data: undefined };
}
