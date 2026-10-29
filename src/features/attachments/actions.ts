"use server";

import { revalidatePath } from "next/cache";
import { parseInput } from "@/lib/action";
import { fail, type ActionResult } from "@/lib/errors";
import { getOrgContext } from "@/lib/org-context";
import { createClient } from "@/lib/supabase/server";
import { ATTACHMENT_BUCKET } from "./queries";
import { attachmentSchema } from "./schemas";

// Records a file the browser has already uploaded to Storage. RLS on both the table and the
// bucket decides who may attach; the path must sit under this organization and document.
export async function recordAttachment(orgSlug: string, documentId: string, input: unknown): Promise<ActionResult> {
  const { organization } = await getOrgContext(orgSlug);
  const parsed = parseInput(attachmentSchema, input);
  if (!parsed.ok) return parsed;
  const supabase = await createClient();
  const { error } = await supabase.from("attachments").insert({
    organization_id: organization.id,
    document_id: documentId,
    storage_path: parsed.data.storagePath,
    file_name: parsed.data.fileName,
    content_type: parsed.data.contentType,
    size_bytes: parsed.data.sizeBytes,
  });
  if (error) {
    await supabase.storage.from(ATTACHMENT_BUCKET).remove([parsed.data.storagePath]);
    return fail(error);
  }
  revalidatePath(`/o/${orgSlug}`, "layout");
  return { ok: true, data: undefined };
}

export async function deleteAttachment(orgSlug: string, attachmentId: string): Promise<ActionResult> {
  const { organization } = await getOrgContext(orgSlug);
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("attachments")
    .delete()
    .eq("id", attachmentId)
    .eq("organization_id", organization.id)
    .select("storage_path");
  if (error) return fail(error);
  if (!data?.length) return { ok: false, error: "You don't have permission to do that." };
  await supabase.storage.from(ATTACHMENT_BUCKET).remove(data.map((d) => d.storage_path));
  revalidatePath(`/o/${orgSlug}`, "layout");
  return { ok: true, data: undefined };
}
