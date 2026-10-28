import { getOrgContext, can } from "@/lib/org-context";
import { SettingsNav } from "@/features/settings/components/settings-nav";

export default async function SettingsLayout({
  children,
  params,
}: {
  children: React.ReactNode;
  params: Promise<{ orgSlug: string }>;
}) {
  const { orgSlug } = await params;
  const context = await getOrgContext(orgSlug);
  const items = [
    { href: "organization", label: "Organization" },
    { href: "tax", label: "Tax" },
    { href: "payment-terms", label: "Payment terms" },
    { href: "users", label: "Users & roles" },
    { href: "numbering", label: "Numbering" },
    { href: "lock-date", label: "Lock date" },
    ...(can(context, "audit.log.view") ? [{ href: "audit-log", label: "Audit log" }] : []),
  ];

  return (
    <div className="flex flex-col gap-6 md:flex-row">
      <SettingsNav orgSlug={orgSlug} items={items} />
      <div className="min-w-0 flex-1">{children}</div>
    </div>
  );
}
