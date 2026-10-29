// The payment gateway interface (ADR-0016). A gateway opens a hosted checkout for an amount and
// reports the outcome through a webhook. Amounts are decimal strings in the invoice currency.

export type CheckoutRequest = {
  intentId: string;
  amount: string;
  currency: string;
  description: string;
  customerEmail?: string | null;
  successUrl: string;
  cancelUrl: string;
  // Where the built-in test gateway shows its checkout page.
  testCheckoutUrl: string;
};

export type Checkout = { reference: string; url: string };

export type GatewayEvent = { reference: string; status: "paid" | "failed" | "cancelled"; amount: string | null };

export type PaymentGateway = {
  key: string;
  label: string;
  // Currencies it can charge; documents in others can't be paid online through it.
  currencies: readonly string[];
  createCheckout(request: CheckoutRequest): Promise<Checkout>;
  // Verifies and reads a webhook call; null for events that don't concern a checkout.
  parseWebhook(rawBody: string, headers: Headers): Promise<GatewayEvent | null>;
};
