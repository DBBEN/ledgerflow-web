import "server-only";
import { createHmac, timingSafeEqual } from "node:crypto";
import { toDecimal } from "@/lib/money";
import type { GatewayEvent, PaymentGateway } from "./types";

// PayMongo (Philippines): GCash, Maya, cards and QR Ph through hosted Checkout Sessions.
// PAYMONGO_SECRET_KEY creates sessions; PAYMONGO_WEBHOOK_SECRET verifies the webhook for
// checkout_session.payment.paid, registered at /api/payments/paymongo/webhook.
const API = "https://api.paymongo.com/v1";

// "1,234.50" → 123450 (centavos), the integer PayMongo expects.
export function toCentavos(amount: string) {
  return toDecimal(amount).times(100).toDecimalPlaces(0).toNumber();
}

// Paymongo-Signature: "t=<unix time>,te=<test signature>,li=<live signature>", each an
// HMAC-SHA256 of "<t>.<raw body>" with the webhook secret.
export function verifyPaymongoSignature(header: string | null, rawBody: string, secret: string) {
  if (!header) return false;
  const parts = Object.fromEntries(header.split(",").map((p) => p.split("=", 2) as [string, string]));
  if (!parts.t) return false;
  const expected = createHmac("sha256", secret).update(`${parts.t}.${rawBody}`).digest("hex");
  return [parts.te, parts.li].some((sig) => {
    if (!sig || sig.length !== expected.length) return false;
    return timingSafeEqual(Buffer.from(sig), Buffer.from(expected));
  });
}

export function paymongoEvent(body: unknown): GatewayEvent | null {
  const event = (body as { data?: { attributes?: { type?: string; data?: { id?: string; attributes?: Record<string, unknown> } } } })?.data?.attributes;
  if (event?.type !== "checkout_session.payment.paid" || !event.data?.id) return null;
  const payments = (event.data.attributes?.payments ?? []) as { attributes?: { amount?: number; status?: string } }[];
  const centavos = payments.filter((p) => p.attributes?.status !== "failed").reduce((total, p) => total + (p.attributes?.amount ?? 0), 0);
  return { reference: event.data.id, status: "paid", amount: toDecimal(centavos).div(100).toFixed(2) };
}

export const paymongo: PaymentGateway = {
  key: "paymongo",
  label: "PayMongo (GCash, Maya, cards, QR Ph)",
  currencies: ["PHP"],
  async createCheckout(r) {
    const key = process.env.PAYMONGO_SECRET_KEY;
    if (!key) throw new Error("PAYMONGO_SECRET_KEY is not set");
    const response = await fetch(`${API}/checkout_sessions`, {
      method: "POST",
      headers: { authorization: `Basic ${Buffer.from(`${key}:`).toString("base64")}`, "content-type": "application/json" },
      body: JSON.stringify({
        data: {
          attributes: {
            line_items: [{ name: r.description, amount: toCentavos(r.amount), currency: r.currency, quantity: 1 }],
            payment_method_types: ["gcash", "paymaya", "card", "qrph"],
            description: r.description,
            reference_number: r.intentId,
            success_url: r.successUrl,
            cancel_url: r.cancelUrl,
            send_email_receipt: false,
            billing: r.customerEmail ? { email: r.customerEmail } : undefined,
            metadata: { intent_id: r.intentId },
          },
        },
      }),
    });
    const body = (await response.json().catch(() => ({}))) as { data?: { id: string; attributes: { checkout_url: string } }; errors?: { detail: string }[] };
    if (!response.ok || !body.data) throw new Error(body.errors?.[0]?.detail ?? `PayMongo HTTP ${response.status}`);
    return { reference: body.data.id, url: body.data.attributes.checkout_url };
  },
  async parseWebhook(rawBody, headers) {
    const secret = process.env.PAYMONGO_WEBHOOK_SECRET;
    if (!secret || !verifyPaymongoSignature(headers.get("paymongo-signature"), rawBody, secret)) throw new Error("Invalid signature");
    return paymongoEvent(JSON.parse(rawBody));
  },
};
