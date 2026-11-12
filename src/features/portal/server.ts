import "server-only";
import { createAdminClient } from "@/lib/supabase/admin";
import { ATTACHMENT_BUCKET } from "@/features/attachments/queries";

// The customer portal has no sign-in: these helpers pass the link's token to the portal_*
// functions, which only the service role may call and which check the token (ADR-0016).

export type PortalDocument = {
  id: string;
  type: "invoice" | "credit_note";
  number: string;
  date: string;
  due_date: string | null;
  status: string;
  currency: string;
  total: string;
  balance: string;
  // Amount the customer reported paying that staff haven't confirmed yet.
  reported: string;
};

export type PortalPaymentMethod = {
  id: string;
  kind: "bank" | "e_wallet" | "qr" | "other";
  name: string;
  account_name: string | null;
  account_number: string | null;
  instructions: string | null;
  has_qr: boolean;
};

export type PortalSummary = {
  organization: { name: string };
  customer: { name: string; currency: string };
  payment_methods: PortalPaymentMethod[];
  documents: PortalDocument[];
};

export async function getPortalSummary(token: string): Promise<PortalSummary | null> {
  const { data, error } = await createAdminClient().rpc("portal_summary", { p_token: token });
  if (error || !data) return null;
  const summary = data as unknown as PortalSummary;
  return {
    ...summary,
    documents: summary.documents.map((d) => ({ ...d, total: String(d.total), balance: String(d.balance), reported: String(d.reported) })),
  };
}

// The QR image of a payment method, as bytes, for the portal to show.
export async function getPaymentMethodQr(token: string, methodId: string) {
  const admin = createAdminClient();
  const { data: path, error } = await admin.rpc("portal_payment_method_qr", { p_token: token, p_method_id: methodId });
  if (error || !path) return null;
  const { data: file } = await admin.storage.from(ATTACHMENT_BUCKET).download(path);
  return file;
}

export const PROOF_TYPES = ["image/jpeg", "image/png", "image/webp", "image/heic", "application/pdf"];
export const PROOF_MAX_BYTES = 10 * 1024 * 1024;

// Records a payment the customer reports, with an optional screenshot stored privately.
export async function reportPortalPayment(
  token: string,
  documentId: string,
  report: { amount: string; paidOn: string; paymentMethodId: string; reference: string; note: string },
  proof: File | null,
): Promise<{ ok: true } | { ok: false; error: string }> {
  const admin = createAdminClient();
  const { data: organizationId, error: linkError } = await admin.rpc("portal_organization", { p_token: token });
  if (linkError || !organizationId) return { ok: false, error: "This link is no longer valid." };

  let proofPath: string | null = null;
  if (proof && proof.size > 0) {
    if (!PROOF_TYPES.includes(proof.type)) return { ok: false, error: "The screenshot must be an image or a PDF." };
    if (proof.size > PROOF_MAX_BYTES) return { ok: false, error: "The screenshot must be 10 MB or less." };
    const safeName = proof.name.replace(/[^\w.-]+/g, "_").slice(-80) || "proof";
    proofPath = `${organizationId}/payment-reports/${crypto.randomUUID()}/${safeName}`;
    const { error: uploadError } = await admin.storage.from(ATTACHMENT_BUCKET).upload(proofPath, proof, { contentType: proof.type });
    if (uploadError) return { ok: false, error: "The screenshot could not be uploaded." };
  }

  const { error } = await admin.rpc("portal_report_payment", {
    p_token: token,
    p_document_id: documentId,
    p_report: {
      amount: report.amount.replace(/,/g, ""),
      paid_on: report.paidOn,
      payment_method_id: report.paymentMethodId,
      reference: report.reference,
      note: report.note,
      proof_path: proofPath,
    },
  });
  if (error) {
    if (proofPath) await admin.storage.from(ATTACHMENT_BUCKET).remove([proofPath]);
    return { ok: false, error: error.message };
  }
  return { ok: true };
}
