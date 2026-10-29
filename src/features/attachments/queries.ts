import "server-only";
import { createClient } from "@/lib/supabase/server";

export const ATTACHMENT_BUCKET = "attachments";

// A document's attachments with short-lived signed links (the bucket is private).
export async function listAttachments(organizationId: string, documentId: string) {
  const supabase = await createClient();
  const { data } = await supabase
    .from("attachments")
    .select("id, file_name, content_type, size_bytes, storage_path, created_at")
    .eq("organization_id", organizationId)
    .eq("document_id", documentId)
    .order("created_at");
  const rows = data ?? [];
  if (rows.length === 0) return [];
  const { data: signed } = await supabase.storage.from(ATTACHMENT_BUCKET).createSignedUrls(rows.map((r) => r.storage_path), 60 * 60);
  const urls = new Map((signed ?? []).map((s) => [s.path, s.signedUrl]));
  return rows.map((r) => ({ ...r, url: urls.get(r.storage_path) ?? null }));
}

export type Attachment = Awaited<ReturnType<typeof listAttachments>>[number];
