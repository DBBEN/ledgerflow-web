import type { Metadata } from "next";
import { Badge } from "@/components/ui/badge";
import { Card, CardAction, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { PageHeader } from "@/components/shared/page-header";
import { can, getOrgContext, requireAccess } from "@/lib/org-context";
import { settingsAccess } from "@/features/settings/sections";
import { createClient } from "@/lib/supabase/server";
import { REGISTRATION_LABELS, addressFromJson, fractionToPercent } from "@/features/organizations/schemas";
import { RegistrationChangeDialog, TaxDetailsForm, TaxPreferencesForm } from "@/features/settings/components/tax-forms";

export const metadata: Metadata = { title: "Tax settings" };

// "[2026-01-01,2026-07-01)" -> "2026-01-01 to 2026-06-30" (upper bound is exclusive).
function formatPeriod(range: string) {
  const [, lower, upper] = range.match(/^\[([^,]*),([^)\]]*)[)\]]$/) ?? [];
  if (!upper) return `From ${lower}`;
  const end = new Date(`${upper}T00:00:00Z`);
  end.setUTCDate(end.getUTCDate() - 1);
  return `${lower} to ${end.toISOString().slice(0, 10)}`;
}

export default async function TaxSettingsPage({ params }: { params: Promise<{ orgSlug: string }> }) {
  const { orgSlug } = await params;
  const context = await getOrgContext(orgSlug);
  requireAccess(context, settingsAccess("tax"));
  const orgId = context.organization.id;
  const supabase = await createClient();
  const [{ data: profiles }, { data: settings }, { data: codes }] = await Promise.all([
    supabase
      .from("tax_profiles")
      .select("id, effective_during::text, registration_type, vat_rate::text, percentage_tax_enabled, percentage_tax_rate::text, registered_name, tin, branch_code, business_style, registered_address, cas_permit_no")
      .eq("organization_id", orgId)
      .order("effective_during", { ascending: false }),
    supabase.from("organization_settings").select("withholding_enabled, prices_include_tax_default").eq("organization_id", orgId).single(),
    supabase.from("tax_codes").select("id, kind, code, atc_code, description, rate::text, is_active").eq("organization_id", orgId).order("kind").order("code"),
  ]);

  const current = (profiles ?? []).find((p) => p.effective_during.endsWith(",)")) ?? profiles?.[0];
  const canManage = can(context, "settings.tax.manage");
  if (!current) return null;

  return (
    <>
      <PageHeader title="Tax" description="Your BIR registration decides which tax fields and accounts LedgerFlow uses." />
      <div className="space-y-6">
        <Card>
          <CardHeader>
            <CardTitle className="text-base">Registration</CardTitle>
            <CardDescription>Each document uses the registration in effect on its date.</CardDescription>
            {canManage ? (
              <CardAction>
                <RegistrationChangeDialog orgSlug={orgSlug} current={current.registration_type} />
              </CardAction>
            ) : null}
          </CardHeader>
          <CardContent>
            <div className="overflow-x-auto">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Period</TableHead>
                    <TableHead>Registration</TableHead>
                    <TableHead>Rates</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {(profiles ?? []).map((p) => (
                    <TableRow key={p.id}>
                      <TableCell>
                        {formatPeriod(p.effective_during)} {p.id === current.id ? <Badge variant="secondary">Current</Badge> : null}
                      </TableCell>
                      <TableCell>{REGISTRATION_LABELS[p.registration_type]}</TableCell>
                      <TableCell className="text-muted-foreground">
                        {p.registration_type === "vat_registered"
                          ? `VAT ${fractionToPercent(p.vat_rate)}%`
                          : p.percentage_tax_enabled
                            ? `Percentage tax ${fractionToPercent(p.percentage_tax_rate)}%`
                            : "None"}
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </div>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle className="text-base">Registered details</CardTitle>
            <CardDescription>Printed on invoices. Corrections apply to the current period.</CardDescription>
          </CardHeader>
          <CardContent>
            <TaxDetailsForm
              orgSlug={orgSlug}
              taxProfileId={current.id}
              disabled={!canManage}
              defaultValues={{
                registeredName: current.registered_name,
                tin: current.tin ?? "",
                branchCode: current.branch_code,
                businessStyle: current.business_style ?? "",
                address: addressFromJson(current.registered_address),
                casPermitNo: current.cas_permit_no ?? "",
              }}
            />
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle className="text-base">Preferences</CardTitle>
          </CardHeader>
          <CardContent>
            <TaxPreferencesForm
              orgSlug={orgSlug}
              disabled={!can(context, "settings.organization.manage")}
              isVat={current.registration_type === "vat_registered"}
              withholdingEnabled={settings?.withholding_enabled ?? false}
              pricesIncludeTax={settings?.prices_include_tax_default ?? false}
            />
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle className="text-base">Tax codes</CardTitle>
            <CardDescription>Used on invoice and bill lines from Phase 2. Rates come from your country&apos;s reference data.</CardDescription>
          </CardHeader>
          <CardContent>
            {codes?.length ? (
              <div className="overflow-x-auto">
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead>Code</TableHead>
                      <TableHead>Description</TableHead>
                      <TableHead className="text-right">Rate</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {codes.map((c) => (
                      <TableRow key={c.id}>
                        <TableCell className="font-mono text-xs">{c.code}</TableCell>
                        <TableCell>{c.description}</TableCell>
                        <TableCell className="text-right tabular-nums">{fractionToPercent(c.rate)}%</TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              </div>
            ) : (
              <p className="text-sm text-muted-foreground">No tax codes apply to your current registration.</p>
            )}
          </CardContent>
        </Card>
      </div>
    </>
  );
}
