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
      { label: "Payments received", href: "/sales/payments" },
      { label: "Credit notes", href: "/sales/credit-notes" },
      { label: "Withholding (2307)", href: "/sales/withholding" },
    ],
  },
  { label: "Purchases", icon: ShoppingCartIcon, comingIn: "Phase 3" },
  { label: "Banking", icon: BanknoteIcon, comingIn: "Phase 5" },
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
    children: [{ label: "AR aging", href: "/reports/ar-aging" }],
  },
  { label: "Settings", href: "/settings/organization", icon: SettingsIcon },
];
