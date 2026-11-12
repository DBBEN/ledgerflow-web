import type { Permission } from "@/lib/permissions";

// What the header's + New menu offers, by group. Paths are relative to /o/[orgSlug]; an entry
// shows only to roles with its permission.
export type QuickCreateEntry = { label: string; href: string; permission: Permission };

export const QUICK_CREATE: { group: string; entries: QuickCreateEntry[] }[] = [
  {
    group: "Sales",
    entries: [
      { label: "Quote", href: "/sales/quotes/new", permission: "sales.documents.create" },
      { label: "Sales order", href: "/sales/sales-orders/new", permission: "sales.documents.create" },
      { label: "Invoice", href: "/sales/invoices/new", permission: "sales.documents.create" },
      { label: "Sales receipt", href: "/sales/receipts/new", permission: "sales.documents.create" },
      { label: "Payment received", href: "/sales/payments/new", permission: "sales.documents.post" },
      { label: "Customer", href: "/sales/customers/new", permission: "contacts.records.manage" },
    ],
  },
  {
    group: "Purchases",
    entries: [
      { label: "Expense", href: "/purchases/expenses/new", permission: "purchases.documents.create" },
      { label: "Purchase order", href: "/purchases/purchase-orders/new", permission: "purchases.documents.create" },
      { label: "Bill", href: "/purchases/bills/new", permission: "purchases.documents.create" },
      { label: "Payment made", href: "/purchases/payments/new", permission: "purchases.documents.post" },
      { label: "Vendor", href: "/purchases/vendors/new", permission: "contacts.records.manage" },
    ],
  },
  {
    group: "Banking and accounting",
    entries: [
      { label: "Transfer", href: "/banking/transfers/new", permission: "banking.transactions.manage" },
      { label: "Bank, e-wallet or cash account", href: "/banking?new=account", permission: "banking.accounts.manage" },
      { label: "Manual journal", href: "/accountant/journals/new", permission: "accountant.journals.create" },
    ],
  },
  {
    group: "Inventory",
    entries: [
      { label: "Item", href: "/inventory/items/new", permission: "items.records.manage" },
      { label: "Inventory adjustment", href: "/inventory/adjustments/new", permission: "inventory.stock.manage" },
      { label: "Transfer order", href: "/inventory/transfers/new", permission: "inventory.stock.manage" },
      { label: "BOM", href: "/inventory/boms/new", permission: "inventory.production.manage" },
      { label: "Production order", href: "/inventory/production/new", permission: "inventory.production.manage" },
    ],
  },
];

export function quickCreateFor(permissions: readonly string[]) {
  return QUICK_CREATE.map((g) => ({ group: g.group, entries: g.entries.filter((e) => permissions.includes(e.permission)) })).filter((g) => g.entries.length > 0);
}
