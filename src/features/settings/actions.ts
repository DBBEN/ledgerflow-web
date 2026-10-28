"use server";

import { revalidatePath } from "next/cache";
import { parseInput } from "@/lib/action";
import { fail, type ActionResult } from "@/lib/errors";
import { getOrgContext } from "@/lib/org-context";
import { escapeHtml, sendEmail } from "@/lib/email";
import { siteUrl } from "@/lib/supabase/env";
import { createClient } from "@/lib/supabase/server";
import { nullableArg, numericArg } from "@/lib/supabase/rpc-args";
import { addressToJson, percentToFraction } from "@/features/organizations/schemas";
import {
  inviteSchema,
  lockDateSchema,
  organizationProfileSchema,
  registrationChangeSchema,
  sequenceSchema,
  taxDetailsSchema,
  taxPreferencesSchema,
} from "./schemas";

const NO_PERMISSION = { ok: false as const, error: "You don't have permission to do that." };

function revalidateOrg(orgSlug: string) {
  revalidatePath(`/o/${orgSlug}`, "layout");
}

export async function updateOrganizationProfile(orgSlug: string, input: unknown): Promise<ActionResult> {
  const { organization } = await getOrgContext(orgSlug);
  const parsed = parseInput(organizationProfileSchema, input);
  if (!parsed.ok) return parsed;
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("organizations")
    .update({ name: parsed.data.name, fiscal_year_start_month: parsed.data.fiscalYearStartMonth, timezone: parsed.data.timezone })
    .eq("id", organization.id)
    .select("id");
  if (error) return fail(error);
  if (!data?.length) return NO_PERMISSION;
  revalidateOrg(orgSlug);
  return { ok: true, data: undefined };
}

export async function updateTaxDetails(orgSlug: string, taxProfileId: string, input: unknown): Promise<ActionResult> {
  await getOrgContext(orgSlug);
  const parsed = parseInput(taxDetailsSchema, input);
  if (!parsed.ok) return parsed;
  const v = parsed.data;
  const supabase = await createClient();
  const { error } = await supabase.rpc("update_tax_profile", {
    p_tax_profile_id: taxProfileId,
    p_registered_name: v.registeredName,
    p_tin: v.tin,
    p_branch_code: v.branchCode,
    p_business_style: v.businessStyle,
    p_registered_address: addressToJson(v.address),
    p_cas_permit_no: v.casPermitNo,
  });
  if (error) return fail(error);
  revalidateOrg(orgSlug);
  return { ok: true, data: undefined };
}

export async function changeTaxRegistration(orgSlug: string, input: unknown): Promise<ActionResult> {
  const { organization } = await getOrgContext(orgSlug);
  const parsed = parseInput(registrationChangeSchema, input);
  if (!parsed.ok) return parsed;
  const v = parsed.data;
  const isVat = v.registrationType === "vat_registered";
  const supabase = await createClient();
  const { error } = await supabase.rpc("change_tax_registration", {
    p_organization_id: organization.id,
    p_effective_from: v.effectiveFrom,
    p_registration_type: v.registrationType,
    p_vat_rate: numericArg(isVat ? percentToFraction(v.vatRate) : null),
    p_percentage_tax_enabled: !isVat && v.percentageTaxEnabled,
    p_percentage_tax_rate: numericArg(!isVat && v.percentageTaxEnabled ? percentToFraction(v.percentageTaxRate) : null),
  });
  if (error) return fail(error);
  revalidateOrg(orgSlug);
  return { ok: true, data: undefined };
}

export async function updateTaxPreferences(orgSlug: string, input: unknown): Promise<ActionResult> {
  const { organization } = await getOrgContext(orgSlug);
  const parsed = parseInput(taxPreferencesSchema, input);
  if (!parsed.ok) return parsed;
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("organization_settings")
    .update({ withholding_enabled: parsed.data.withholdingEnabled, prices_include_tax_default: parsed.data.pricesIncludeTax })
    .eq("organization_id", organization.id)
    .select("organization_id");
  if (error) return fail(error);
  if (!data?.length) return NO_PERMISSION;
  revalidateOrg(orgSlug);
  return { ok: true, data: undefined };
}

export async function inviteMember(orgSlug: string, input: unknown): Promise<ActionResult<{ link: string }>> {
  const { organization } = await getOrgContext(orgSlug);
  const parsed = parseInput(inviteSchema, input);
  if (!parsed.ok) return parsed;
  const supabase = await createClient();
  const { data: token, error } = await supabase.rpc("create_invitation", {
    p_organization_id: organization.id,
    p_email: parsed.data.email,
    p_role_id: parsed.data.roleId,
  });
  if (error) return fail(error);
  revalidatePath(`/o/${orgSlug}/settings/users`);

  // The link is also shown in the UI, so a failed or unconfigured email isn't an error.
  const link = `${siteUrl()}/invite/${token}`;
  await sendEmail({
    to: [parsed.data.email],
    subject: `You're invited to ${organization.name} on LedgerFlow`,
    text: `You've been invited to join ${organization.name} on LedgerFlow. Accept the invitation: ${link}\n\nThe link expires in 7 days.`,
    html: `<p>You've been invited to join <strong>${escapeHtml(organization.name)}</strong> on LedgerFlow.</p><p><a href="${link}">Accept the invitation</a></p><p style="color:#666">The link expires in 7 days.</p>`,
  });
  return { ok: true, data: { link } };
}

export async function revokeInvitation(orgSlug: string, invitationId: string): Promise<ActionResult> {
  const { organization } = await getOrgContext(orgSlug);
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("organization_invitations")
    .update({ revoked_at: new Date().toISOString() })
    .eq("id", invitationId)
    .eq("organization_id", organization.id)
    .select("id");
  if (error) return fail(error);
  if (!data?.length) return NO_PERMISSION;
  revalidatePath(`/o/${orgSlug}/settings/users`);
  return { ok: true, data: undefined };
}

export async function changeMemberRole(orgSlug: string, memberId: string, roleId: string): Promise<ActionResult> {
  const { organization } = await getOrgContext(orgSlug);
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("organization_members")
    .update({ role_id: roleId })
    .eq("id", memberId)
    .eq("organization_id", organization.id)
    .select("id");
  if (error) return fail(error);
  if (!data?.length) return NO_PERMISSION;
  revalidateOrg(orgSlug);
  return { ok: true, data: undefined };
}

export async function removeMember(orgSlug: string, memberId: string): Promise<ActionResult> {
  const { organization } = await getOrgContext(orgSlug);
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("organization_members")
    .delete()
    .eq("id", memberId)
    .eq("organization_id", organization.id)
    .select("id");
  if (error) return fail(error);
  if (!data?.length) return NO_PERMISSION;
  revalidatePath(`/o/${orgSlug}/settings/users`);
  return { ok: true, data: undefined };
}

export async function updateSequence(orgSlug: string, sequenceId: string, input: unknown): Promise<ActionResult> {
  const { organization } = await getOrgContext(orgSlug);
  const parsed = parseInput(sequenceSchema, input);
  if (!parsed.ok) return parsed;
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("document_sequences")
    .update({ prefix: parsed.data.prefix, padding: parsed.data.padding, next_value: parsed.data.nextValue })
    .eq("id", sequenceId)
    .eq("organization_id", organization.id)
    .select("id");
  if (error) return fail(error);
  if (!data?.length) return NO_PERMISSION;
  revalidatePath(`/o/${orgSlug}/settings/numbering`);
  return { ok: true, data: undefined };
}

export async function setLockDate(orgSlug: string, input: unknown): Promise<ActionResult> {
  const { organization } = await getOrgContext(orgSlug);
  const parsed = parseInput(lockDateSchema, input);
  if (!parsed.ok) return parsed;
  const supabase = await createClient();
  const { error } = await supabase.rpc("set_lock_date", {
    p_organization_id: organization.id,
    p_lock_date: nullableArg(parsed.data.lockDate || null),
  });
  if (error) return fail(error);
  revalidateOrg(orgSlug);
  return { ok: true, data: undefined };
}
