import type { Metadata } from "next";
import Link from "next/link";
import { Badge } from "@/components/ui/badge";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { EmptyState } from "@/components/shared/empty-state";
import { Money } from "@/components/shared/money";
import { PageHeader } from "@/components/shared/page-header";
import { can, getOrgContext } from "@/lib/org-context";
import { sum } from "@/lib/money";
import { cn } from "@/lib/utils";
import { createClient } from "@/lib/supabase/server";
import { CertificateDialog } from "@/features/sales/withholding/components/certificate-dialog";

export const metadata: Metadata = { title: "Withholding certificates" };

function quarterLabel(from: string) {
  const month = Number(from.slice(5, 7));
  return `Q${Math.ceil(month / 3)} ${from.slice(0, 4)}`;
}

export default async function WithholdingPage({
  params,
  searchParams,
}: {
  params: Promise<{ orgSlug: string }>;
  searchParams: Promise<{ status?: string }>;
}) {
  const [{ orgSlug }, { status }] = await Promise.all([params, searchParams]);
  const context = await getOrgContext(orgSlug);
  const supabase = await createClient();
  let query = supabase
    .from("withholding_certificates")
    .select(
      "id, period_from, period_to, status, certificate_no, received_date, notes, contacts(id, display_name, tin), withholding_certificate_lines(income_payment::text, tax_withheld::text, tax_codes(code))",
    )
    .eq("organization_id", context.organization.id)
    .eq("direction", "received")
    .order("period_from", { ascending: false });
  if (status === "expected" || status === "received") query = query.eq("status", status);
  const { data: certificates } = await query;
  const currency = context.organization.base_currency;
  const base = `/o/${orgSlug}/sales/withholding`;

  return (
    <>
      <PageHeader
        title="Withholding certificates (2307)"
        description="Tax your customers withheld from their payments, per customer and quarter. Collect the BIR Form 2307 for each to claim the credit."
      />
      <div className="mb-4 flex gap-1" role="tablist" aria-label="Filter">
        {[{ key: undefined, label: "All" }, { key: "expected", label: "Not yet received" }, { key: "received", label: "Received" }].map((f) => (
          <Link
            key={f.label}
            href={f.key ? `${base}?status=${f.key}` : base}
            role="tab"
            aria-selected={status === f.key}
            className={cn("rounded-md px-3 py-1.5 text-sm hover:bg-muted", status === f.key && "bg-muted font-medium")}
          >
            {f.label}
          </Link>
        ))}
      </div>
      {!certificates?.length ? (
        <EmptyState title="No certificates" description="They appear when you record a payment with tax withheld." />
      ) : (
        <div className="overflow-x-auto rounded-lg border">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Customer</TableHead>
                <TableHead>Quarter</TableHead>
                <TableHead className="hidden md:table-cell">ATC</TableHead>
                <TableHead className="text-right">Income payment</TableHead>
                <TableHead className="text-right">Tax withheld</TableHead>
                <TableHead>Status</TableHead>
                {can(context, "sales.documents.post") ? <TableHead /> : null}
              </TableRow>
            </TableHeader>
            <TableBody>
              {certificates.map((c) => (
                <TableRow key={c.id}>
                  <TableCell>
                    <Link href={`/o/${orgSlug}/sales/customers/${c.contacts?.id}`} className="hover:underline">
                      {c.contacts?.display_name}
                    </Link>
                    {c.contacts?.tin ? <div className="font-mono text-xs text-muted-foreground">{c.contacts.tin}</div> : null}
                  </TableCell>
                  <TableCell>{quarterLabel(c.period_from)}</TableCell>
                  <TableCell className="hidden font-mono text-xs md:table-cell">
                    {[...new Set(c.withholding_certificate_lines.map((l) => l.tax_codes?.code))].join(", ")}
                  </TableCell>
                  <TableCell className="text-right">
                    <Money value={sum(c.withholding_certificate_lines.map((l) => l.income_payment))} currency={currency} />
                  </TableCell>
                  <TableCell className="text-right">
                    <Money value={sum(c.withholding_certificate_lines.map((l) => l.tax_withheld))} currency={currency} />
                  </TableCell>
                  <TableCell>
                    {c.status === "received" ? (
                      <Badge variant="secondary">
                        Received {c.received_date}
                        {c.certificate_no ? ` · ${c.certificate_no}` : ""}
                      </Badge>
                    ) : (
                      <Badge variant="outline">Expected</Badge>
                    )}
                  </TableCell>
                  {can(context, "sales.documents.post") ? (
                    <TableCell className="text-right">
                      <CertificateDialog
                        orgSlug={orgSlug}
                        certificate={{ ...c, label: `${c.contacts?.display_name ?? ""} · ${quarterLabel(c.period_from)}` }}
                      />
                    </TableCell>
                  ) : null}
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </div>
      )}
    </>
  );
}
