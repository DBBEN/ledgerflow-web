import { getOrgContext, requireAccess } from "@/lib/org-context";
import { ACCESS, hasAccess } from "@/lib/access";
import { SettingsNav } from "@/features/settings/components/settings-nav";
import { SETTINGS_SECTIONS } from "@/features/settings/sections";

export default async function SettingsLayout({
  children,
  params,
}: {
  children: React.ReactNode;
  params: Promise<{ orgSlug: string }>;
}) {
  const { orgSlug } = await params;
  const context = await getOrgContext(orgSlug);
  requireAccess(context, ACCESS.settings);
  const items = SETTINGS_SECTIONS.filter((s) => hasAccess(context.permissions, s.access)).map(({ href, label }) => ({ href, label }));

  return (
    <div className="flex flex-col gap-6 md:flex-row">
      <SettingsNav orgSlug={orgSlug} items={items} />
      <div className="min-w-0 flex-1">{children}</div>
    </div>
  );
}
