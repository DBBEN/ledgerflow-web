// Shared by server pages and client forms: which tax profile applies on a date.

export type TaxProfilePeriod = {
  from: string;
  to: string | null; // exclusive
  isVat: boolean;
  percentageTaxRate: string | null; // set only when percentage tax accrues on invoices
};

export function profileOn(profiles: TaxProfilePeriod[], date: string) {
  return profiles.find((p) => p.from <= date && (p.to === null || date < p.to)) ?? null;
}

export function today() {
  return new Date().toISOString().slice(0, 10);
}
