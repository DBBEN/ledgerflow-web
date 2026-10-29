import type { Metadata } from "next";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { PageHeader } from "@/components/shared/page-header";
import { can, getOrgContext, requireAccess } from "@/lib/org-context";
import { settingsAccess } from "@/features/settings/sections";
import { createClient } from "@/lib/supabase/server";
import { AddPaymentTermForm, PaymentTermActions } from "@/features/settings/components/payment-terms-form";

export const metadata: Metadata = { title: "Payment terms" };

function describe(kind: string, days: number) {
  if (kind === "due_on_receipt") return "Due on the invoice date";
  if (kind === "end_of_month") return days ? `${days} days after the end of the invoice month` : "End of the invoice month";
  return `${days} days after the invoice date`;
}

export default async function PaymentTermsPage({ params }: { params: Promise<{ orgSlug: string }> }) {
  const { orgSlug } = await params;
  const context = await getOrgContext(orgSlug);
  requireAccess(context, settingsAccess("payment-terms"));
  const supabase = await createClient();
  const { data: terms } = await supabase
    .from("payment_terms")
    .select("id, name, kind, days, is_default, is_active")
    .eq("organization_id", context.organization.id)
    .order("is_active", { ascending: false })
    .order("days");
  const canManage = can(context, "settings.organization.manage");

  return (
    <>
      <PageHeader title="Payment terms" description="Used to set invoice due dates. The default applies to customers without their own terms." />
      <Card>
        <CardHeader>
          <CardTitle className="text-base">Terms</CardTitle>
          {canManage ? <AddPaymentTermForm orgSlug={orgSlug} /> : null}
        </CardHeader>
        <CardContent className="overflow-x-auto">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Name</TableHead>
                <TableHead>Due</TableHead>
                {canManage ? <TableHead /> : null}
              </TableRow>
            </TableHeader>
            <TableBody>
              {(terms ?? []).map((t) => (
                <TableRow key={t.id} className={t.is_active ? "" : "text-muted-foreground"}>
                  <TableCell>
                    {t.name} {t.is_default ? <Badge variant="secondary">Default</Badge> : null}
                    {!t.is_active ? <Badge variant="outline">Archived</Badge> : null}
                  </TableCell>
                  <TableCell>{describe(t.kind, t.days)}</TableCell>
                  {canManage ? (
                    <TableCell>
                      <PaymentTermActions orgSlug={orgSlug} termId={t.id} isDefault={t.is_default} isActive={t.is_active} />
                    </TableCell>
                  ) : null}
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </CardContent>
      </Card>
    </>
  );
}
