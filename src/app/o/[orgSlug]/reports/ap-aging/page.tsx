import type { Metadata } from "next";
import Link from "next/link";
import { DownloadIcon } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Table, TableBody, TableCell, TableFooter, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { EmptyState } from "@/components/shared/empty-state";
import { Money } from "@/components/shared/money";
import { PageHeader } from "@/components/shared/page-header";
import { getOrgContext } from "@/lib/org-context";
import { sum, toDecimal, type Decimal } from "@/lib/money";
import { createClient } from "@/lib/supabase/server";
import { documentHref } from "@/features/documents/paths";

export const metadata: Metadata = { title: "AP aging" };

const BUCKETS = [
  { key: "current", label: "Current" },
  { key: "1_30", label: "1–30 days" },
  { key: "31_60", label: "31–60 days" },
  { key: "61_90", label: "61–90 days" },
  { key: "over_90", label: "Over 90" },
  { key: "credit", label: "Credits and prepayments" },
] as const;

// Open payables by vendor and age, computed from the ledger (ADR-0008).
export default async function ApAgingPage({
  params,
  searchParams,
}: {
  params: Promise<{ orgSlug: string }>;
  searchParams: Promise<{ as_of?: string; detail?: string }>;
}) {
  const [{ orgSlug }, sp] = await Promise.all([params, searchParams]);
  const context = await getOrgContext(orgSlug);
  const asOf = sp.as_of && /^\d{4}-\d{2}-\d{2}$/.test(sp.as_of) ? sp.as_of : new Date().toISOString().slice(0, 10);
  const detail = sp.detail === "1";
  const supabase = await createClient();
  const { data } = await supabase
    .rpc("ap_aging", { p_organization_id: context.organization.id, p_as_of: asOf })
    .select("document_id, document_type, number, reference, contact_id, contact_name, document_date, due_date, balance::text, days_overdue, bucket");
  const rows = data ?? [];
  const currency = context.organization.base_currency;

  const vendors = new Map<string, { name: string; buckets: Record<string, Decimal>; total: Decimal }>();
  for (const r of rows) {
    const c = vendors.get(r.contact_id) ?? { name: r.contact_name, buckets: {}, total: toDecimal(0) };
    c.buckets[r.bucket] = (c.buckets[r.bucket] ?? toDecimal(0)).plus(toDecimal(r.balance));
    c.total = c.total.plus(toDecimal(r.balance));
    vendors.set(r.contact_id, c);
  }
  const bucketTotal = (key: string) => sum(rows.filter((r) => r.bucket === key).map((r) => r.balance));
  const grand = sum(rows.map((r) => r.balance));

  return (
    <>
      <PageHeader
        title="AP aging"
        description={`Unpaid bills and unused vendor credits as of ${asOf}, by days past due.`}
        actions={
          <Button variant="outline" asChild>
            <a href={`/api/reports/${orgSlug}/ap-aging?as_of=${asOf}`}>
              <DownloadIcon />
              Export CSV
            </a>
          </Button>
        }
      />
      <form className="mb-4 flex flex-wrap items-center gap-2">
        <Input type="date" name="as_of" defaultValue={asOf} aria-label="As of" className="w-44" />
        {detail ? <input type="hidden" name="detail" value="1" /> : null}
        <Button type="submit" variant="outline">
          Update
        </Button>
        <Button variant="ghost" asChild>
          <Link href={`?as_of=${asOf}${detail ? "" : "&detail=1"}`}>{detail ? "Summary" : "Show bills"}</Link>
        </Button>
      </form>

      {rows.length === 0 ? (
        <EmptyState title="Nothing outstanding" description="No unpaid bills or unused vendor credits on this date." />
      ) : detail ? (
        <div className="overflow-x-auto rounded-lg border">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Vendor</TableHead>
                <TableHead>Document</TableHead>
                <TableHead className="hidden md:table-cell">Vendor ref.</TableHead>
                <TableHead>Due</TableHead>
                <TableHead className="text-right">Days overdue</TableHead>
                <TableHead className="text-right">Balance</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {rows.map((r) => (
                <TableRow key={r.document_id}>
                  <TableCell>{r.contact_name}</TableCell>
                  <TableCell>
                    <Link className="font-mono text-xs hover:underline" href={documentHref(orgSlug, r.document_type, r.document_id)}>
                      {r.number}
                    </Link>
                  </TableCell>
                  <TableCell className="hidden text-muted-foreground md:table-cell">{r.reference}</TableCell>
                  <TableCell>{r.due_date ?? r.document_date}</TableCell>
                  <TableCell className="text-right tabular-nums">{r.bucket === "credit" ? "" : r.days_overdue}</TableCell>
                  <TableCell className="text-right">
                    <Money value={r.balance} currency={currency} />
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </div>
      ) : (
        <div className="overflow-x-auto rounded-lg border">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Vendor</TableHead>
                {BUCKETS.map((b) => (
                  <TableHead key={b.key} className="text-right">
                    {b.label}
                  </TableHead>
                ))}
                <TableHead className="text-right">Total</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {[...vendors.entries()].map(([id, c]) => (
                <TableRow key={id}>
                  <TableCell>
                    <Link className="hover:underline" href={`/o/${orgSlug}/purchases/vendors/${id}`}>
                      {c.name}
                    </Link>
                  </TableCell>
                  {BUCKETS.map((b) => (
                    <TableCell key={b.key} className="text-right">
                      <Money value={c.buckets[b.key] ?? 0} currency={currency} blankZero />
                    </TableCell>
                  ))}
                  <TableCell className="text-right font-medium">
                    <Money value={c.total} currency={currency} />
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
            <TableFooter>
              <TableRow>
                <TableCell>Total</TableCell>
                {BUCKETS.map((b) => (
                  <TableCell key={b.key} className="text-right">
                    <Money value={bucketTotal(b.key)} currency={currency} blankZero />
                  </TableCell>
                ))}
                <TableCell className="text-right">
                  <Money value={grand} currency={currency} />
                </TableCell>
              </TableRow>
            </TableFooter>
          </Table>
        </div>
      )}
    </>
  );
}
