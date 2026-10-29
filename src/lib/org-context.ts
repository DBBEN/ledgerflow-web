import "server-only";
import { cache } from "react";
import { notFound } from "next/navigation";
import { requireUser } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import type { Tables } from "@/lib/db.types";
import { isPermission, type Permission } from "@/lib/permissions";
import { hasAccess, type Access } from "@/lib/access";

export type Organization = Pick<
  Tables<"organizations">,
  "id" | "slug" | "name" | "base_currency" | "country_code" | "books_start_date" | "lock_date" | "fiscal_year_start_month" | "timezone"
>;

export type OrgContext = {
  organization: Organization;
  role: { id: string; name: string; systemKey: string | null };
  permissions: Permission[];
  userId: string;
};

// Resolves the organization in the URL for the signed-in member. A slug the user isn't a
// member of is a 404 (RLS hides the organization entirely).
export const getOrgContext = cache(async (slug: string): Promise<OrgContext> => {
  const user = await requireUser(`/o/${slug}`);
  const supabase = await createClient();

  const { data: organization } = await supabase
    .from("organizations")
    .select("id, slug, name, base_currency, country_code, books_start_date, lock_date, fiscal_year_start_month, timezone")
    .eq("slug", slug)
    .maybeSingle();
  if (!organization) notFound();

  const { data: member } = await supabase
    .from("organization_members")
    .select("role_id")
    .eq("organization_id", organization.id)
    .eq("user_id", user.id)
    .eq("status", "active")
    .maybeSingle();
  if (!member) notFound();

  const [{ data: role }, { data: grants }] = await Promise.all([
    supabase.from("roles").select("id, name, system_key").eq("id", member.role_id).single(),
    supabase.from("role_permissions").select("permission_key").eq("role_id", member.role_id),
  ]);

  return {
    organization,
    role: { id: member.role_id, name: role?.name ?? "Member", systemKey: role?.system_key ?? null },
    permissions: (grants ?? []).map((g) => g.permission_key).filter(isPermission),
    userId: user.id,
  };
});

export function can(context: Pick<OrgContext, "permissions">, permission: Permission) {
  return context.permissions.includes(permission);
}

// A page of a part of the app the user's role doesn't open is a 404, as in the menu.
export function requireAccess(context: Pick<OrgContext, "permissions">, access: Access) {
  if (!hasAccess(context.permissions, access)) notFound();
}

export async function getMemberships() {
  const supabase = await createClient();
  const { data } = await supabase.from("organizations").select("id, slug, name").order("name");
  return data ?? [];
}
