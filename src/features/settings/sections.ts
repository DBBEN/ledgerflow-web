import { ACCESS, type Access } from "@/lib/access";

// Settings sections and who sees them, in menu order. Organization is shown, read-only, to anyone
// who has any settings access; the rest only to those who can manage them.
export const SETTINGS_SECTIONS = [
  { href: "organization", label: "Organization", access: ACCESS.settings },
  { href: "tax", label: "Tax", access: ["settings.tax.manage"] },
  { href: "payment-terms", label: "Payment terms", access: ["settings.organization.manage"] },
  { href: "reminders", label: "Payment reminders", access: ["settings.organization.manage"] },
  { href: "payment-methods", label: "Payment methods", access: ["settings.organization.manage"] },
  { href: "approvals", label: "Approvals", access: ["settings.organization.manage"] },
  { href: "currencies", label: "Currencies", access: ["settings.currencies.manage"] },
  { href: "inventory", label: "Inventory", access: ["accountant.accounts.manage"] },
  { href: "pos", label: "Point of sale", access: ["pos.registers.manage"] },
  { href: "users", label: "Users & roles", access: ["settings.users.manage"] },
  { href: "numbering", label: "Numbering", access: ["settings.numbering.manage"] },
  { href: "lock-date", label: "Lock date", access: ["settings.lock_date.manage"] },
  { href: "audit-log", label: "Audit log", access: ["audit.log.view"] },
] as const satisfies readonly { href: string; label: string; access: Access }[];

export type SettingsSection = (typeof SETTINGS_SECTIONS)[number]["href"];

export function settingsAccess(href: SettingsSection): Access {
  return SETTINGS_SECTIONS.find((s) => s.href === href)!.access;
}
