import type { Permission } from "@/lib/permissions";

// Which permissions open a part of the app: a user with any one of them sees it in the menu and
// can open its pages. This only shapes the UI; RLS and the RPCs enforce every action.
export type Access = readonly Permission[];

export const ACCESS = {
  banking: ["banking.accounts.manage", "banking.transactions.manage", "banking.reconciliations.manage"],
  bankTransactions: ["banking.transactions.manage"],
  chartOfAccounts: ["accountant.accounts.manage"],
  journals: ["accountant.journals.create", "accountant.journals.post", "accountant.journals.void"],
  openingBalances: ["accountant.opening_balances.manage"],
  budgets: ["accountant.budgets.manage"],
  approvals: ["approvals.documents.approve"],
  reports: ["reports.financial.view"],
  pos: ["pos.sales.create"],
  // The books: everything but the till. A cashier has none of these and sees only the POS.
  books: [
    "reports.financial.view",
    "sales.documents.create",
    "purchases.documents.create",
    "items.records.manage",
    "accountant.journals.create",
    "banking.transactions.manage",
  ],
  settings: [
    "settings.organization.manage",
    "settings.users.manage",
    "settings.tax.manage",
    "settings.numbering.manage",
    "settings.lock_date.manage",
    "settings.currencies.manage",
    "audit.log.view",
  ],
} as const satisfies Record<string, Access>;

export function hasAccess(permissions: readonly string[], access?: Access) {
  return !access || access.some((p) => permissions.includes(p));
}
