import Link from "next/link";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Money } from "@/components/shared/money";
import { createClient } from "@/lib/supabase/server";
import { ATTACHMENT_BUCKET } from "@/features/attachments/queries";
import { ReportReview } from "./report-review";

// Payments the customer reported for an invoice from the portal, to confirm or decline.
export async function PaymentReportsCard({
  orgSlug,
  organizationId,
  documentId,
  baseCurrency,
  canReview,
}: {
  orgSlug: string;
  organizationId: string;
  documentId: string;
  baseCurrency: string;
  canReview: boolean;
}) {
  const supabase = await createClient();
  const { data: reports } = await supabase
    .from("payment_reports")
    .select("id, amount::text, currency_code, paid_on, reference, note, proof_path, status, decline_reason, payment_document_id, created_at, payment_methods(name, deposit_account_id)")
    .eq("document_id", documentId)
    .order("created_at", { ascending: false });
  if (!reports?.length) return null;
  const { data: accounts } = canReview
    ? await supabase
        .from("accounts")
        .select("id, code, name")
        .eq("organization_id", organizationId)
        .eq("is_active", true)
        .or("account_subtype.in.(cash,bank,e_wallet),system_key.eq.undeposited_funds")
        .order("code")
    : { data: [] };
  const proofs = reports.map((r) => r.proof_path).filter((p): p is string => Boolean(p));
  const { data: signed } = proofs.length ? await supabase.storage.from(ATTACHMENT_BUCKET).createSignedUrls(proofs, 600) : { data: [] };
  const proofUrl = (path: string | null) => (path ? ((signed ?? []).find((s) => s.path === path)?.signedUrl ?? undefined) : undefined);

  return (
    <Card>
      <CardHeader>
        <CardTitle className="text-base">Reported by the customer</CardTitle>
      </CardHeader>
      <CardContent>
        <ul className="divide-y text-sm">
          {reports.map((r) => (
            <li key={r.id} className="space-y-2 py-3 first:pt-0 last:pb-0">
              <div className="flex flex-wrap items-center gap-2">
                <Money value={r.amount} currency={r.currency_code} className="font-medium" />
                <span className="text-muted-foreground">
                  paid {r.paid_on}
                  {r.payment_methods?.name ? ` by ${r.payment_methods.name}` : ""}
                  {r.reference ? ` · ref ${r.reference}` : ""}
                </span>
                <Badge variant={r.status === "pending" ? "outline" : r.status === "confirmed" ? "secondary" : "destructive"}>
                  {r.status === "pending" ? "To check" : r.status === "confirmed" ? "Confirmed" : "Declined"}
                </Badge>
              </div>
              {r.note ? <p className="whitespace-pre-wrap text-muted-foreground">{r.note}</p> : null}
              {r.decline_reason ? <p className="text-muted-foreground">Declined: {r.decline_reason}</p> : null}
              <div className="flex flex-wrap items-center gap-3">
                {proofUrl(r.proof_path) ? (
                  <a href={proofUrl(r.proof_path)} target="_blank" rel="noreferrer" className="text-primary hover:underline">
                    View screenshot
                  </a>
                ) : null}
                {r.payment_document_id ? (
                  <Link href={`/o/${orgSlug}/sales/payments/${r.payment_document_id}`} className="text-primary hover:underline">
                    Payment recorded
                  </Link>
                ) : null}
              </div>
              {r.status === "pending" && canReview ? (
                <ReportReview
                  orgSlug={orgSlug}
                  accounts={accounts ?? []}
                  foreign={r.currency_code !== baseCurrency}
                  report={{ id: r.id, amount: r.amount, currency: r.currency_code, paidOn: r.paid_on, depositAccountId: r.payment_methods?.deposit_account_id ?? null }}
                />
              ) : null}
            </li>
          ))}
        </ul>
      </CardContent>
    </Card>
  );
}
