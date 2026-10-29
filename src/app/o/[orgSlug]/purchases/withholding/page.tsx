import type { Metadata } from "next";
import Link from "next/link";
import { FileTextIcon } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { EmptyState } from "@/components/shared/empty-state";
import { Money } from "@/components/shared/money";
import { PageHeader } from "@/components/shared/page-header";
import { can, getOrgContext } from "@/lib/org-context";
import { sum } from "@/lib/money";
import { cn } from "@/lib/utils";
import { createClient } from "@/lib/supabase/server";
import { IssueDialog } from "@/features/purchases/withholding/components/issue-dialog";

export const metadata: Metadata = { title: "Withholding certificates issued" };

function quarterLabel(from: string) {
  const month = Number(from.slice(5, 7));
  return `Q${Math.ceil(month / 3)} ${from.slice(0, 4)}`;
}

export default async function IssuedWithholdingPage({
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
      "id, period_from, period_to, status, certificate_no, issued_date, notes, contacts(id, display_name, tin), withholding_certificate_lines(income_payment::text, tax_withheld::text, tax_codes(code))",
    )
    .eq("organization_id", context.organization.id)
    .eq("direction", "issued")
    .order("period_from", { ascending: false });
  if (status === "expected" || status === "issued") query = query.eq("status", status);
  const { data: certificates } = await query;
  const currency = context.organization.base_currency;
  const base = `/o/${orgSlug}/purchases/withholding`;
  const canPost = can(context, "purchases.documents.post");

  return (
    <>
      <PageHeader
        title="Withholding certificates issued (2307)"
        description="Expanded withholding tax you withheld from vendors, per vendor and quarter. Give each vendor a BIR Form 2307 for it."
      />
      <div className="mb-4 flex gap-1" role="tablist" aria-label="Filter">
        {[{ key: undefined, label: "All" }, { key: "expected", label: "To issue" }, { key: "issued", label: "Issued" }].map((f) => (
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
        <EmptyState title="No certificates" description="They appear when you post a bill or expense with EWT, or withhold EWT on a payment." />
      ) : (
        <div className="overflow-x-auto rounded-lg border">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Vendor</TableHead>
                <TableHead>Quarter</TableHead>
                <TableHead className="hidden md:table-cell">ATC</TableHead>
                <TableHead className="text-right">Income payment</TableHead>
                <TableHead className="text-right">Tax withheld</TableHead>
                <TableHead>Status</TableHead>
                <TableHead />
              </TableRow>
            </TableHeader>
            <TableBody>
              {certificates.map((c) => (
                <TableRow key={c.id}>
                  <TableCell>
                    <Link href={`/o/${orgSlug}/purchases/vendors/${c.contacts?.id}`} className="hover:underline">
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
                    {c.status === "issued" ? (
                      <Badge variant="secondary">
                        Issued {c.issued_date}
                        {c.certificate_no ? ` · ${c.certificate_no}` : ""}
                      </Badge>
                    ) : (
                      <Badge variant="outline">To issue</Badge>
                    )}
                  </TableCell>
                  <TableCell className="text-right whitespace-nowrap">
                    <Button variant="ghost" size="sm" asChild>
                      <a href={`/api/withholding/${c.id}/pdf`} target="_blank" rel="noreferrer">
                        <FileTextIcon />
                        2307
                      </a>
                    </Button>
                    {canPost ? (
                      <IssueDialog orgSlug={orgSlug} certificate={{ ...c, label: `${c.contacts?.display_name ?? ""} · ${quarterLabel(c.period_from)}` }} />
                    ) : null}
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </div>
      )}
    </>
  );
}
