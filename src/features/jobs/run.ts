import "server-only";
import type { AdminClient } from "@/lib/supabase/admin";
import { escapeHtml, sendEmail } from "@/lib/email";
import { loadPdfData } from "@/features/sales/pdf/data";
import { pdfFilename, renderDocumentPdf } from "@/features/sales/pdf/document-pdf";
import { documentEmailDefaults, documentEmailHtml, reminderEmailDefaults } from "@/features/sales/documents/email-content";
import { orgToday } from "@/features/reports/params";

const LABELS: Record<string, string> = { invoice: "Invoice", credit_note: "Credit note", quote: "Quote", sales_receipt: "Sales receipt" };

// The daily job (ADR-0014): create the documents recurring schedules owe, queue the payment
// reminders due today, then deliver the emails waiting in the outbox. Each step is safe to repeat.
export async function runScheduledJobs(admin: AdminClient) {
  const { data: created, error } = await admin.rpc("run_due_recurring_schedules");
  if (error) throw new Error(`Recurring schedules: ${error.message}`);
  const { data: reminders, error: reminderError } = await admin.rpc("queue_payment_reminders");
  if (reminderError) throw new Error(`Payment reminders: ${reminderError.message}`);
  const emails = await deliverOutbox(admin);
  return { documentsCreated: created?.length ?? 0, remindersQueued: reminders ?? 0, ...emails };
}

async function deliverOutbox(admin: AdminClient) {
  const { data: batch, error } = await admin.rpc("claim_outbox_emails", { p_limit: 50 });
  if (error) throw new Error(`Email outbox: ${error.message}`);
  let sent = 0;
  let failed = 0;
  for (const item of batch ?? []) {
    const outcome = await deliverOne(admin, item).catch((e: unknown) => ({
      subject: "",
      provider: "log",
      status: "failed" as const,
      id: undefined,
      error: e instanceof Error ? e.message : String(e),
    }));
    await admin.rpc("complete_outbox_email", {
      p_outbox_id: item.id,
      p_subject: outcome.subject,
      p_provider: outcome.provider,
      p_status: outcome.status,
      p_provider_message_id: outcome.id ?? undefined,
      p_error: outcome.error ?? undefined,
    });
    if (outcome.status === "failed") failed++;
    else sent++;
  }
  return { emailsSent: sent, emailsFailed: failed };
}

async function deliverOne(admin: AdminClient, item: { organization_id: string; document_id: string; to_addresses: string[]; kind: string }) {
  const data = await loadPdfData(item.organization_id, item.document_id, admin);
  if (!data) throw new Error("Document not found");
  const { doc, contact } = data;
  const content =
    item.kind === "reminder" && doc.due_date
      ? reminderEmailDefaults({
          number: doc.number,
          contactName: contact?.display_name ?? "",
          balance: doc.balance_due,
          dueDate: doc.due_date,
          today: await orgTodayFor(admin, item.organization_id),
          currency: data.currency,
          sellerName: data.seller.name,
        })
      : documentEmailDefaults({
          label: LABELS[doc.document_type] ?? "Document",
          number: doc.number,
          contactName: contact?.display_name ?? "",
          total: doc.total,
          dueDate: doc.due_date,
          currency: data.currency,
          sellerName: data.seller.name,
        });
  const pdf = await renderDocumentPdf(data);
  const result = await sendEmail({
    to: item.to_addresses,
    subject: content.subject,
    text: content.message,
    html: documentEmailHtml(content.message, data.seller.name, escapeHtml),
    attachments: [{ filename: pdfFilename(data), content: pdf, contentType: "application/pdf" }],
  });
  return { subject: content.subject, ...result };
}

async function orgTodayFor(admin: AdminClient, organizationId: string) {
  const { data } = await admin.from("organizations").select("timezone").eq("id", organizationId).single();
  return orgToday(data?.timezone ?? "Asia/Manila");
}
