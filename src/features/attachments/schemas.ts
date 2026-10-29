import { z } from "zod";

// Must match the bucket's limits in supabase/migrations/*_purchases_schema.sql.
export const ATTACHMENT_TYPES = ["image/jpeg", "image/png", "image/webp", "image/heic", "application/pdf"] as const;
export const ATTACHMENT_MAX_BYTES = 10 * 1024 * 1024;

export const attachmentSchema = z.object({
  storagePath: z.string().min(1),
  fileName: z.string().trim().min(1).max(200),
  contentType: z.enum(ATTACHMENT_TYPES, "Attach a JPG, PNG, WebP, HEIC image or a PDF"),
  sizeBytes: z.number().int().positive().max(ATTACHMENT_MAX_BYTES, "Files can be at most 10 MB"),
});

export type AttachmentInput = z.input<typeof attachmentSchema>;

// <organization>/<document>/<random>-<cleaned file name>, the layout the Storage policies check.
export function attachmentPath(organizationId: string, documentId: string, fileName: string, random: string) {
  const cleaned = fileName.normalize("NFKD").replace(/[^\w.-]+/g, "_").replace(/_+/g, "_").slice(-80) || "file";
  return `${organizationId}/${documentId}/${random}-${cleaned}`;
}
