import Link from "next/link";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Money } from "@/components/shared/money";
import { createClient } from "@/lib/supabase/server";

// Payments customers reported that nobody has checked yet; each opens on its invoice.
export async function PendingReportsList({ orgSlug, organizationId }: { orgSlug: string; organizationId: string }) {
  const supabase = await createClient();
  const { data: reports } = await supabase
    .from("payment_reports")
    .select("id, amount::text, currency_code, paid_on, reference, document_id, contacts(display_name), documents!payment_reports_document_id_organization_id_fkey(number), payment_methods(name)")
    .eq("organization_id", organizationId)
    .eq("status", "pending")
    .order("created_at");
  if (!reports?.length) return null;

  return (
    <Card className="mb-6 border-amber-500/40">
      <CardHeader>
        <CardTitle className="text-base">Reported by customers ({reports.length})</CardTitle>
        <CardDescription>Check each against your account, then confirm it on the invoice.</CardDescription>
      </CardHeader>
      <CardContent>
        <ul className="divide-y text-sm">
          {reports.map((r) => (
            <li key={r.id} className="flex flex-wrap items-center justify-between gap-2 py-2">
              <span>
                <Link href={`/o/${orgSlug}/sales/invoices/${r.document_id}`} className="font-mono text-xs hover:underline">
                  {r.documents?.number}
                </Link>{" "}
                · {r.contacts?.display_name} · paid {r.paid_on}
                {r.payment_methods?.name ? ` by ${r.payment_methods.name}` : ""}
                {r.reference ? ` · ref ${r.reference}` : ""}
              </span>
              <Money value={r.amount} currency={r.currency_code} />
            </li>
          ))}
        </ul>
      </CardContent>
    </Card>
  );
}
