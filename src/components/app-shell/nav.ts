import {
  BanknoteIcon,
  BarChart3Icon,
  BookOpenIcon,
  LayoutDashboardIcon,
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
  { label: "Sales", icon: ReceiptIcon, comingIn: "Phase 2" },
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
  { label: "Reports", icon: BarChart3Icon, comingIn: "Phase 4" },
  { label: "Settings", href: "/settings/organization", icon: SettingsIcon },
];
