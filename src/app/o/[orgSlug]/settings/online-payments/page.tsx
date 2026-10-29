import type { Metadata } from "next";
import Link from "next/link";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Money } from "@/components/shared/money";
import { PageHeader } from "@/components/shared/page-header";
import { getOrgContext, requireAccess } from "@/lib/org-context";
import { createClient } from "@/lib/supabase/server";
import { availableGateways } from "@/lib/payments";
import { settingsAccess } from "@/features/settings/sections";
import { OnlinePaymentSettingsForm } from "@/features/portal/components/online-payment-settings-form";

export const metadata: Metadata = { title: "Online payments" };

export default async function OnlinePaymentsPage({ params }: { params: Promise<{ orgSlug: string }> }) {
  const { orgSlug } = await params;
  const context = await getOrgContext(orgSlug);
  requireAccess(context, settingsAccess("online-payments"));
  const orgId = context.organization.id;
  const supabase = await createClient();
  const [{ data: settings }, { data: accounts }, { data: intents }] = await Promise.all([
    supabase.from("organization_settings").select("online_payments").eq("organization_id", orgId).single(),
    supabase
      .from("accounts")
      .select("id, code, name")
      .eq("organization_id", orgId)
      .eq("is_active", true)
      .or("account_subtype.in.(cash,bank,e_wallet),system_key.eq.undeposited_funds")
      .order("code"),
    supabase
      .from("payment_intents")
      .select("id, created_at, provider, status, amount::text, currency_code, error, payment_document_id, invoice:documents!payment_intents_document_id_organization_id_fkey(id, number), contacts(display_name)")
      .eq("organization_id", orgId)
      .order("created_at", { ascending: false })
      .limit(50),
  ]);
  const current = (settings?.online_payments ?? {}) as { enabled?: boolean; provider?: string | null; account_id?: string | null };
  const providers = availableGateways().map((g) => ({ key: g.key, label: g.label, currencies: g.currencies }));

  return (
    <>
      <PageHeader
        title="Online payments"
        description="Customers pay from their portal link (open a customer and choose Create link). Paid invoices are recorded automatically."
      />
      <div className="space-y-6">
        <Card>
          <CardContent className="pt-6">
            <OnlinePaymentSettingsForm
              orgSlug={orgSlug}
              initial={{ enabled: current.enabled ?? false, provider: current.provider ?? providers[0]?.key ?? "", accountId: current.account_id ?? "" }}
              providers={providers}
              accounts={accounts ?? []}
            />
          </CardContent>
        </Card>
        <Card>
          <CardHeader>
            <CardTitle className="text-base">Recent online payments</CardTitle>
            <CardDescription>A payment the books couldn&apos;t record (for example in a locked period) shows why; record it by hand.</CardDescription>
          </CardHeader>
          <CardContent className="overflow-x-auto">
            {!intents?.length ? (
              <p className="text-sm text-muted-foreground">None yet.</p>
            ) : (
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Started</TableHead>
                    <TableHead>Customer</TableHead>
                    <TableHead>Invoice</TableHead>
                    <TableHead>Status</TableHead>
                    <TableHead className="text-right">Amount</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {intents.map((i) => (
                    <TableRow key={i.id}>
                      <TableCell>{new Date(i.created_at).toLocaleString("en-PH", { dateStyle: "medium", timeStyle: "short" })}</TableCell>
                      <TableCell>{i.contacts?.display_name}</TableCell>
                      <TableCell className="font-mono text-xs">
                        {i.invoice ? (
                          <Link href={`/o/${orgSlug}/sales/invoices/${i.invoice.id}`} className="hover:underline">
                            {i.invoice.number}
                          </Link>
                        ) : null}
                      </TableCell>
                      <TableCell>
                        <Badge variant={i.error ? "destructive" : i.status === "paid" ? "secondary" : "outline"}>
                          {i.error ? "Paid, not recorded" : i.status === "paid" ? "Paid" : i.status === "pending" ? "Started" : i.status === "failed" ? "Failed" : "Cancelled"}
                        </Badge>
                        {i.error ? <div className="mt-1 max-w-xs text-xs text-destructive">{i.error}</div> : null}
                      </TableCell>
                      <TableCell className="text-right">
                        <Money value={i.amount} currency={i.currency_code} />
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            )}
          </CardContent>
        </Card>
      </div>
    </>
  );
}
