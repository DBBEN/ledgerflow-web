import { createHmac } from "node:crypto";
import { describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
const { paymongoEvent, toCentavos, verifyPaymongoSignature } = await import("./paymongo");

describe("PayMongo", () => {
  it("charges in centavos", () => {
    expect(toCentavos("11200.00")).toBe(1120000);
    expect(toCentavos("0.05")).toBe(5);
  });

  it("verifies the webhook signature (test or live)", () => {
    const body = JSON.stringify({ data: {} });
    const sig = createHmac("sha256", "whsk_secret").update(`1700000000.${body}`).digest("hex");
    expect(verifyPaymongoSignature(`t=1700000000,te=${sig},li=`, body, "whsk_secret")).toBe(true);
    expect(verifyPaymongoSignature(`t=1700000000,te=,li=${sig}`, body, "whsk_secret")).toBe(true);
    expect(verifyPaymongoSignature(`t=1700000000,te=${sig},li=`, `${body} `, "whsk_secret")).toBe(false);
    expect(verifyPaymongoSignature(null, body, "whsk_secret")).toBe(false);
  });

  it("reads a paid checkout session", () => {
    const event = {
      data: { attributes: { type: "checkout_session.payment.paid", data: { id: "cs_123", attributes: { payments: [{ attributes: { amount: 1120000, status: "paid" } }] } } } },
    };
    expect(paymongoEvent(event)).toEqual({ reference: "cs_123", status: "paid", amount: "11200.00" });
    expect(paymongoEvent({ data: { attributes: { type: "payment.failed" } } })).toBeNull();
  });
});
