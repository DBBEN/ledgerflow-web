import type { Metadata } from "next";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { EmptyState } from "@/components/shared/empty-state";
import { PageHeader } from "@/components/shared/page-header";
import { can, getOrgContext, requireAccess } from "@/lib/org-context";
import { createClient } from "@/lib/supabase/server";
import { settingsAccess } from "@/features/settings/sections";
import { ATTACHMENT_BUCKET } from "@/features/attachments/queries";
import { PAYMENT_METHOD_KINDS } from "@/features/payment-methods/schemas";
import { PaymentMethodDialog } from "@/features/payment-methods/components/payment-method-dialog";
import { DeletePaymentMethodButton } from "@/features/payment-methods/components/delete-payment-method-button";

export const metadata: Metadata = { title: "Payment methods" };

export default async function PaymentMethodsPage({ params }: { params: Promise<{ orgSlug: string }> }) {
  const { orgSlug } = await params;
  const context = await getOrgContext(orgSlug);
  requireAccess(context, settingsAccess("payment-methods"));
  const orgId = context.organization.id;
  const supabase = await createClient();
  const [{ data: methods }, { data: accounts }] = await Promise.all([
    supabase
      .from("payment_methods")
      .select("id, kind, name, account_name, account_number, instructions, qr_path, deposit_account_id, is_active, sort_order, deposit:accounts!payment_methods_deposit_account_id_organization_id_fkey(code, name)")
      .eq("organization_id", orgId)
      .order("sort_order")
      .order("name"),
    supabase
      .from("accounts")
      .select("id, code, name")
      .eq("organization_id", orgId)
      .eq("is_active", true)
      .or("account_subtype.in.(cash,bank,e_wallet),system_key.eq.undeposited_funds")
      .order("code"),
  ]);
  const paths = (methods ?? []).map((m) => m.qr_path).filter((p): p is string => Boolean(p));
  const { data: signed } = paths.length ? await supabase.storage.from(ATTACHMENT_BUCKET).createSignedUrls(paths, 600) : { data: [] };
  const qrUrl = (path: string | null) => (path ? (signed ?? []).find((s) => s.path === path)?.signedUrl ?? null : null);
  const canManage = can(context, "settings.organization.manage");
  const kindLabel = (k: string) => PAYMENT_METHOD_KINDS.find((x) => x.kind === k)?.label ?? k;

  return (
    <>
      <PageHeader
        title="Payment methods"
        description="How customers can pay you. They see these when they choose Pay on their portal link, then report what they paid for you to confirm."
        actions={
          canManage ? (
            <PaymentMethodDialog
              orgSlug={orgSlug}
              organizationId={orgId}
              accounts={accounts ?? []}
              initial={{ kind: "bank", name: "", accountName: context.organization.name, accountNumber: "", instructions: "", depositAccountId: "", qrPath: "", isActive: true }}
            />
          ) : null
        }
      />
      {!methods?.length ? (
        <EmptyState title="No payment methods yet" description="Add your bank accounts, GCash or Maya numbers and QR codes." />
      ) : (
        <div className="grid gap-4 md:grid-cols-2">
          {methods.map((m) => (
            <Card key={m.id} className={m.is_active ? "" : "opacity-60"}>
              <CardHeader>
                <CardTitle className="flex items-center gap-2 text-base">
                  {m.name}
                  {!m.is_active ? <Badge variant="outline">Hidden</Badge> : null}
                </CardTitle>
                <CardDescription>
                  {kindLabel(m.kind)} · recorded in {m.deposit?.code} {m.deposit?.name}
                </CardDescription>
              </CardHeader>
              <CardContent className="flex gap-4 text-sm">
                <div className="min-w-0 flex-1 space-y-1">
                  {m.account_name ? <div>{m.account_name}</div> : null}
                  {m.account_number ? <div className="font-mono">{m.account_number}</div> : null}
                  {m.instructions ? <p className="whitespace-pre-wrap text-muted-foreground">{m.instructions}</p> : null}
                  {canManage ? (
                    <div className="flex gap-1 pt-2">
                      <PaymentMethodDialog
                        orgSlug={orgSlug}
                        organizationId={orgId}
                        methodId={m.id}
                        accounts={accounts ?? []}
                        qrUrl={qrUrl(m.qr_path)}
                        initial={{
                          kind: m.kind as "bank",
                          name: m.name,
                          accountName: m.account_name ?? "",
                          accountNumber: m.account_number ?? "",
                          instructions: m.instructions ?? "",
                          depositAccountId: m.deposit_account_id,
                          qrPath: m.qr_path ?? "",
                          isActive: m.is_active,
                        }}
                      />
                      <DeletePaymentMethodButton orgSlug={orgSlug} methodId={m.id} name={m.name} />
                    </div>
                  ) : null}
                </div>
                {qrUrl(m.qr_path) ? (
                  // eslint-disable-next-line @next/next/no-img-element -- signed URL of a private image
                  <img src={qrUrl(m.qr_path)!} alt={`QR code for ${m.name}`} className="size-28 shrink-0 rounded-md border bg-white object-contain p-1" />
                ) : null}
              </CardContent>
            </Card>
          ))}
        </div>
      )}
    </>
  );
}
