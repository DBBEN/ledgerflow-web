import {
  BanknoteIcon,
  BarChart3Icon,
  BookOpenIcon,
  LayoutDashboardIcon,
  PackageIcon,
  ReceiptIcon,
  SettingsIcon,
  ShoppingCartIcon,
  type LucideIcon,
} from "lucide-react";

export type NavItem = {
  label: string;
  href?: string;
  icon: LucideIcon;
  comingIn?: string;
  children?: { label: string; href: string }[];
};

// `href` values are relative to /o/[orgSlug].
export const NAV: NavItem[] = [
  { label: "Dashboard", href: "/dashboard", icon: LayoutDashboardIcon },
  { label: "Items", href: "/items", icon: PackageIcon },
  {
    label: "Sales",
    icon: ReceiptIcon,
    children: [
      { label: "Customers", href: "/sales/customers" },
      { label: "Quotes", href: "/sales/quotes" },
      { label: "Invoices", href: "/sales/invoices" },
      { label: "Sales receipts", href: "/sales/receipts" },
      { label: "Payments received", href: "/sales/payments" },
      { label: "Credit notes", href: "/sales/credit-notes" },
      { label: "Withholding (2307)", href: "/sales/withholding" },
    ],
  },
  {
    label: "Purchases",
    icon: ShoppingCartIcon,
    children: [
      { label: "Vendors", href: "/purchases/vendors" },
      { label: "Expenses", href: "/purchases/expenses" },
      { label: "Purchase orders", href: "/purchases/purchase-orders" },
      { label: "Bills", href: "/purchases/bills" },
      { label: "Payments made", href: "/purchases/payments" },
      { label: "Vendor credits", href: "/purchases/vendor-credits" },
      { label: "Withholding (2307)", href: "/purchases/withholding" },
    ],
  },
  {
    label: "Banking",
    icon: BanknoteIcon,
    children: [
      { label: "Accounts", href: "/banking" },
      { label: "Transfers", href: "/banking/transfers" },
      { label: "Bank rules", href: "/banking/rules" },
    ],
  },
  {
    label: "Accountant",
    icon: BookOpenIcon,
    children: [
      { label: "Chart of accounts", href: "/accountant/accounts" },
      { label: "Manual journals", href: "/accountant/journals" },
      { label: "Opening balances", href: "/accountant/opening-balances" },
    ],
  },
  {
    label: "Reports",
    icon: BarChart3Icon,
    children: [
      { label: "All reports", href: "/reports" },
      { label: "Profit and loss", href: "/reports/profit-and-loss" },
      { label: "Balance sheet", href: "/reports/balance-sheet" },
      { label: "Cash flow", href: "/reports/cash-flow" },
      { label: "Sales", href: "/reports/sales" },
      { label: "Expenses", href: "/reports/expenses" },
    ],
  },
  { label: "Settings", href: "/settings/organization", icon: SettingsIcon },
];
