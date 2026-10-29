import "server-only";
import type { PaymentGateway } from "./types";

// A pretend gateway for development and end-to-end tests: its checkout is a page of the portal
// with Pay and Cancel buttons, which report the outcome directly. Never offered in production
// unless PAYMENTS_TEST_MODE=1.
export const testGateway: PaymentGateway = {
  key: "test",
  label: "Test payments (no real money)",
  currencies: ["PHP", "USD", "EUR", "JPY", "SGD", "HKD", "AUD", "GBP", "CNY"],
  async createCheckout(r) {
    return { reference: `test_${r.intentId}`, url: r.testCheckoutUrl };
  },
  async parseWebhook() {
    return null;
  },
};
