import "server-only";
import { paymongo } from "./paymongo";
import { testGateway } from "./test-gateway";
import type { PaymentGateway } from "./types";

export type { PaymentGateway } from "./types";

export function testPaymentsAllowed() {
  return process.env.NODE_ENV !== "production" || process.env.PAYMENTS_TEST_MODE === "1";
}

// Gateways this deployment can use: configured by environment variables.
export function availableGateways(): PaymentGateway[] {
  const list: PaymentGateway[] = [];
  if (process.env.PAYMONGO_SECRET_KEY) list.push(paymongo);
  if (testPaymentsAllowed()) list.push(testGateway);
  return list;
}

export function gateway(key: string | null | undefined): PaymentGateway | null {
  return availableGateways().find((g) => g.key === key) ?? null;
}
