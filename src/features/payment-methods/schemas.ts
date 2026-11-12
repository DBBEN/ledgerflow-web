import { z } from "zod";

export const PAYMENT_METHOD_KINDS = [
  { kind: "bank", label: "Bank account" },
  { kind: "e_wallet", label: "E-wallet (GCash, Maya, …)" },
  { kind: "qr", label: "QR Ph code" },
  { kind: "other", label: "Other" },
] as const;

export type PaymentMethodKind = (typeof PAYMENT_METHOD_KINDS)[number]["kind"];

export const QR_TYPES = ["image/png", "image/jpeg", "image/webp"] as const;
export const QR_MAX_BYTES = 2 * 1024 * 1024;

export const paymentMethodSchema = z.object({
  kind: z.enum(PAYMENT_METHOD_KINDS.map((k) => k.kind) as [PaymentMethodKind, ...PaymentMethodKind[]]),
  name: z.string().trim().min(1, "Enter a name, e.g. BPI Savings or GCash").max(80),
  accountName: z.string().trim().max(120),
  accountNumber: z.string().trim().max(60),
  instructions: z.string().trim().max(1000),
  depositAccountId: z.string().min(1, "Choose where these payments are recorded"),
  qrPath: z.string(),
  isActive: z.boolean(),
});

export type PaymentMethodInput = z.input<typeof paymentMethodSchema>;

// <organization>/payment-methods/<random>/<file>: the storage policies check the organization.
export function qrPath(organizationId: string, fileName: string, random: string) {
  const safe = fileName.replace(/[^\w.-]+/g, "_").slice(-80) || "qr.png";
  return `${organizationId}/payment-methods/${random}/${safe}`;
}
