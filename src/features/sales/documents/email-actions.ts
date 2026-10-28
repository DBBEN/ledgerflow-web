"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { parseInput } from "@/lib/action";
import { fail, type ActionResult } from "@/lib/errors";
import { escapeHtml, sendEmail } from "@/lib/email";
import { getOrgContext } from "@/lib/org-context";
import { createClient } from "@/lib/supabase/server";
import { loadPdfData } from "../pdf/data";
import { pdfFilename, renderDocumentPdf } from "../pdf/document-pdf";

const emailSchema = z.object({
  to: z
    .string()
    .trim()
    .min(1, "Enter at least one email address")
    .transform((v) => v.split(/[,;\s]+/).filter(Boolean).map((e) => e.toLowerCase()))
    .refine((list) => list.length <= 10 && list.every((e) => z.email().safeParse(e).success), "Enter valid email addresses, separated by commas"),
  subject: z.string().trim().min(1, "Enter a subject").max(200),
  message: z.string().trim().max(5000),
});

// Emails a quote, invoice or credit note as a PDF attachment, logs the attempt, and marks the
// document as sent (which numbers and opens a draft quote).
export async function sendDocumentEmail(orgSlug: string, documentId: string, input: unknown): Promise<ActionResult<{ provider: string }>> {
  const { organization } = await getOrgContext(orgSlug);
  const parsed = parseInput(emailSchema, input);
  if (!parsed.ok) return parsed;
  const supabase = await createClient();

  // Quotes get their number when sent, so mark first; the PDF then shows the number.
  const { error: markError } = await supabase.rpc("mark_document_sent", { p_document_id: documentId });
  if (markError) return fail(markError);

  const data = await loadPdfData(organization.id, documentId);
  if (!data) return { ok: false, error: "Document not found." };
  const pdf = await renderDocumentPdf(data);
  const paragraphs = parsed.data.message.split(/\n{2,}/).map((p) => `<p>${escapeHtml(p).replace(/\n/g, "<br>")}</p>`).join("");

  const result = await sendEmail({
    to: parsed.data.to,
    subject: parsed.data.subject,
    text: parsed.data.message,
    html: `${paragraphs}<p style="color:#666;font-size:12px">${escapeHtml(data.seller.name)} · sent with LedgerFlow</p>`,
    attachments: [{ filename: pdfFilename(data), content: pdf, contentType: "application/pdf" }],
  });

  await supabase.from("email_messages").insert({
    organization_id: organization.id,
    document_id: documentId,
    to_addresses: parsed.data.to,
    subject: parsed.data.subject,
    provider: result.provider,
    provider_message_id: result.id ?? null,
    status: result.status,
    error: result.error ?? null,
  });
  revalidatePath(`/o/${orgSlug}`, "layout");

  if (result.status === "failed") return { ok: false, error: `The email could not be sent: ${result.error}` };
  return { ok: true, data: { provider: result.provider } };
}
