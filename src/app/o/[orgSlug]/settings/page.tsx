import { redirect } from "next/navigation";
import { getOrgContext } from "@/lib/org-context";
import { hasAccess } from "@/lib/access";
import { SETTINGS_SECTIONS } from "@/features/settings/sections";

// /settings opens the first section the role can see (the layout 404s for roles with none).
export default async function SettingsIndexPage({ params }: { params: Promise<{ orgSlug: string }> }) {
  const { orgSlug } = await params;
  const context = await getOrgContext(orgSlug);
  const first = SETTINGS_SECTIONS.find((s) => hasAccess(context.permissions, s.access)) ?? SETTINGS_SECTIONS[0];
  redirect(`/o/${orgSlug}/settings/${first.href}`);
}
