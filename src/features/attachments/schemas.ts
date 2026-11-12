import { z } from "zod";

// Must match the bucket's limits (supabase/migrations/*_attachments_everywhere.sql) and the
// per-document limit enforced by private.check_attachment_limit.
export const ATTACHMENT_TYPES = [
  "image/jpeg",
  "image/png",
  "image/webp",
  "image/heic",
  "application/pdf",
  "text/csv",
  "application/vnd.ms-excel",
  "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  "application/msword",
  "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
] as const;
export type AttachmentType = (typeof ATTACHMENT_TYPES)[number];
export const ATTACHMENT_MAX_BYTES = 10 * 1024 * 1024;
export const ATTACHMENT_MAX_FILES = 5;
export const ATTACHMENT_TYPES_LABEL = "an image, PDF, Excel, Word or CSV file";
export const ATTACHMENT_ACCEPT = [...ATTACHMENT_TYPES, ".csv", ".heic", ".xls", ".xlsx", ".doc", ".docx"].join(",");

// Browsers report some files without a type (CSV on Windows, HEIC); fall back to the extension.
const BY_EXTENSION: Record<string, AttachmentType> = {
  jpg: "image/jpeg",
  jpeg: "image/jpeg",
  png: "image/png",
  webp: "image/webp",
  heic: "image/heic",
  pdf: "application/pdf",
  csv: "text/csv",
  xls: "application/vnd.ms-excel",
  xlsx: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  doc: "application/msword",
  docx: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
};

export function attachmentType(fileName: string, browserType: string): AttachmentType | null {
  if ((ATTACHMENT_TYPES as readonly string[]).includes(browserType)) return browserType as AttachmentType;
  return BY_EXTENSION[fileName.split(".").pop()?.toLowerCase() ?? ""] ?? null;
}

export const attachmentSchema = z.object({
  storagePath: z.string().min(1),
  fileName: z.string().trim().min(1).max(200),
  contentType: z.enum(ATTACHMENT_TYPES, `Attach ${ATTACHMENT_TYPES_LABEL}`),
  sizeBytes: z.number().int().positive().max(ATTACHMENT_MAX_BYTES, "Files can be at most 10 MB"),
});

export type AttachmentInput = z.input<typeof attachmentSchema>;

// <organization>/<document>/<random>-<cleaned file name>, the layout the Storage policies check.
export function attachmentPath(organizationId: string, documentId: string, fileName: string, random: string) {
  const cleaned = fileName.normalize("NFKD").replace(/[^\w.-]+/g, "_").replace(/_+/g, "_").slice(-80) || "file";
  return `${organizationId}/${documentId}/${random}-${cleaned}`;
}
