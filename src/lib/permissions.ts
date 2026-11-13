// Permission keys, mirroring public.permissions (seeded in
// supabase/migrations/*_reference_data.sql). The UI uses them only to hide actions; RLS and
// RPCs enforce them.
export const PERMISSIONS = [
  "settings.organization.manage",
  "settings.users.manage",
  "settings.tax.manage",
  "settings.numbering.manage",
  "settings.lock_date.manage",
  "settings.currencies.manage",
  "accountant.accounts.manage",
  "accountant.journals.create",
  "accountant.journals.post",
  "accountant.journals.void",
  "accountant.opening_balances.manage",
  "accountant.budgets.manage",
  "contacts.records.manage",
  "items.records.manage",
  "sales.documents.create",
  "sales.documents.post",
  "sales.documents.void",
  "purchases.documents.create",
  "purchases.documents.post",
  "purchases.documents.void",
  "banking.accounts.manage",
  "banking.transactions.manage",
  "banking.reconciliations.manage",
  "reports.financial.view",
  "reports.financial.export",
  "audit.log.view",
  "attachments.files.manage",
  "approvals.documents.approve",
  "inventory.stock.manage",
  "inventory.production.manage",
  "inventory.fleet.manage",
  "pos.sales.create",
  "pos.registers.manage",
] as const;

export type Permission = (typeof PERMISSIONS)[number];

export function isPermission(value: string): value is Permission {
  return (PERMISSIONS as readonly string[]).includes(value);
}
