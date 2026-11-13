import { ACCESS, hasAccess, type Access } from "@/lib/access";
import {
  BanknoteIcon,
  BarChart3Icon,
  BookOpenIcon,
  ClipboardCheckIcon,
  LayoutDashboardIcon,
  PackageIcon,
  ReceiptIcon,
  ShoppingCartIcon,
  StoreIcon,
  type LucideIcon,
} from "lucide-react";

export type NavItem = {
  label: string;
  href?: string;
  icon: LucideIcon;
  comingIn?: string;
  // Shown only to roles with one of these permissions (src/lib/access.ts).
  access?: Access;
  children?: { label: string; href: string; access?: Access }[];
};

// `href` values are relative to /o/[orgSlug].
export const NAV: NavItem[] = [
  { label: "Dashboard", href: "/dashboard", icon: LayoutDashboardIcon, access: ACCESS.books },
  {
    label: "Point of sale",
    icon: StoreIcon,
    access: ACCESS.pos,
    children: [
      { label: "Till", href: "/pos" },
      { label: "Sessions", href: "/pos/sessions" },
    ],
  },
  {
    label: "Inventory",
    icon: PackageIcon,
    access: ACCESS.books,
    children: [
      { label: "Items", href: "/inventory/items" },
      { label: "Stock on hand", href: "/inventory/stock" },
      { label: "Adjustments", href: "/inventory/adjustments" },
      { label: "Stock transfers", href: "/inventory/transfers" },
      { label: "BOMs", href: "/inventory/boms" },
      { label: "Production", href: "/inventory/production" },
      { label: "Warehouses", href: "/inventory/warehouses" },
      { label: "Processes", href: "/inventory/processes" },
      { label: "Fleet", href: "/inventory/fleet" },
    ],
  },
  { label: "Approvals", href: "/approvals", icon: ClipboardCheckIcon, access: ACCESS.approvals },
  {
    label: "Sales",
    icon: ReceiptIcon,
    access: ACCESS.books,
    children: [
      { label: "Customers", href: "/sales/customers" },
      { label: "Quotes", href: "/sales/quotes" },
      { label: "Sales orders", href: "/sales/sales-orders" },
      { label: "Invoices", href: "/sales/invoices" },
      { label: "Recurring invoices", href: "/sales/recurring" },
      { label: "Sales receipts", href: "/sales/receipts" },
      { label: "Payments received", href: "/sales/payments" },
      { label: "Credit notes", href: "/sales/credit-notes" },
      { label: "Withholding (2307)", href: "/sales/withholding" },
    ],
  },
  {
    label: "Purchases",
    icon: ShoppingCartIcon,
    access: ACCESS.books,
    children: [
      { label: "Vendors", href: "/purchases/vendors" },
      { label: "Expenses", href: "/purchases/expenses" },
      { label: "Purchase orders", href: "/purchases/purchase-orders" },
      { label: "Bills", href: "/purchases/bills" },
      { label: "Recurring bills", href: "/purchases/recurring" },
      { label: "Payments made", href: "/purchases/payments" },
      { label: "Vendor credits", href: "/purchases/vendor-credits" },
      { label: "Withholding (2307)", href: "/purchases/withholding" },
    ],
  },
  {
    label: "Banking",
    icon: BanknoteIcon,
    access: ACCESS.banking,
    children: [
      { label: "Accounts", href: "/banking" },
      { label: "Transfers", href: "/banking/transfers", access: ACCESS.bankTransactions },
      { label: "Bank rules", href: "/banking/rules", access: ACCESS.bankTransactions },
    ],
  },
  {
    label: "Accountant",
    icon: BookOpenIcon,
    access: ACCESS.books,
    children: [
      { label: "Chart of accounts", href: "/accountant/accounts", access: ACCESS.chartOfAccounts },
      { label: "Manual journals", href: "/accountant/journals", access: ACCESS.journals },
      { label: "Opening balances", href: "/accountant/opening-balances", access: ACCESS.openingBalances },
      { label: "Budgets", href: "/accountant/budgets", access: ACCESS.budgets },
    ],
  },
  {
    label: "Reports",
    icon: BarChart3Icon,
    access: ACCESS.reports,
    children: [
      { label: "All reports", href: "/reports" },
      { label: "Profit and loss", href: "/reports/profit-and-loss" },
      { label: "Balance sheet", href: "/reports/balance-sheet" },
      { label: "Cash flow", href: "/reports/cash-flow" },
      { label: "Sales", href: "/reports/sales" },
      { label: "Expenses", href: "/reports/expenses" },
    ],
  },
];

// The menu for a role: items and children it can open; a section with no children left goes.
export function navFor(permissions: readonly string[]): NavItem[] {
  return NAV.filter((item) => hasAccess(permissions, item.access))
    .map((item) => (item.children ? { ...item, children: item.children.filter((c) => hasAccess(permissions, c.access)) } : item))
    .filter((item) => !item.children || item.children.length > 0);
}
