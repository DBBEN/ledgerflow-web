// Recurring invoices live under Sales; recurring bills and expenses under Purchases.
export function recurringArea(documentType: string): "sales" | "purchases" {
  return documentType === "invoice" ? "sales" : "purchases";
}

export function recurringHref(orgSlug: string, documentType: string, scheduleId?: string) {
  const base = `/o/${orgSlug}/${recurringArea(documentType)}/recurring`;
  return scheduleId ? `${base}/${scheduleId}` : base;
}

export const RECURRING_TYPE_LABELS: Record<string, string> = { invoice: "Invoice", bill: "Bill", expense: "Expense" };
