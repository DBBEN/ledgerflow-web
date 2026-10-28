import type { Metadata } from "next";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { PageHeader } from "@/components/shared/page-header";
import { can, getOrgContext } from "@/lib/org-context";
import { createClient } from "@/lib/supabase/server";
import { formatAddress } from "@/features/organizations/schemas";
import { OrganizationForm } from "@/features/settings/components/organization-form";

export const metadata: Metadata = { title: "Organization settings" };

export default async function OrganizationSettingsPage({ params }: { params: Promise<{ orgSlug: string }> }) {
  const { orgSlug } = await params;
  const context = await getOrgContext(orgSlug);
  const { organization } = context;
  const supabase = await createClient();
  const { data: branches } = await supabase
    .from("branches")
    .select("id, branch_code, name, registered_address, is_head_office")
    .eq("organization_id", organization.id)
    .order("branch_code");

  return (
    <>
      <PageHeader title="Organization" />
      <div className="space-y-6">
        <Card>
          <CardHeader>
            <CardTitle className="text-base">Profile</CardTitle>
          </CardHeader>
          <CardContent>
            <OrganizationForm
              orgSlug={orgSlug}
              disabled={!can(context, "settings.organization.manage")}
              defaultValues={{
                name: organization.name,
                fiscalYearStartMonth: organization.fiscal_year_start_month,
                timezone: organization.timezone,
              }}
            />
          </CardContent>
        </Card>
        <Card>
          <CardHeader>
            <CardTitle className="text-base">Books</CardTitle>
            <CardDescription>These are fixed once transactions are posted.</CardDescription>
          </CardHeader>
          <CardContent>
            <dl className="grid gap-4 text-sm sm:grid-cols-3">
              <div>
                <dt className="text-muted-foreground">Base currency</dt>
                <dd className="font-medium">{organization.base_currency}</dd>
              </div>
              <div>
                <dt className="text-muted-foreground">Country</dt>
                <dd className="font-medium">{organization.country_code}</dd>
              </div>
              <div>
                <dt className="text-muted-foreground">Books start</dt>
                <dd className="font-medium">{organization.books_start_date}</dd>
              </div>
            </dl>
          </CardContent>
        </Card>
        <Card>
          <CardHeader>
            <CardTitle className="text-base">Branches</CardTitle>
            <CardDescription>Each BIR-registered branch has its own branch code. Adding branches comes in a later phase.</CardDescription>
          </CardHeader>
          <CardContent>
            <ul className="divide-y text-sm">
              {(branches ?? []).map((b) => (
                <li key={b.id} className="flex flex-wrap items-baseline gap-x-3 py-2">
                  <span className="font-mono text-xs">{b.branch_code}</span>
                  <span className="font-medium">{b.name}</span>
                  {b.is_head_office ? <span className="text-xs text-muted-foreground">Head office</span> : null}
                  <span className="w-full text-muted-foreground sm:w-auto">{formatAddress(b.registered_address)}</span>
                </li>
              ))}
            </ul>
          </CardContent>
        </Card>
      </div>
    </>
  );
}
