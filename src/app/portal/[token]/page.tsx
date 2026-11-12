import { CheckCircle2Icon, FileTextIcon } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Money } from "@/components/shared/money";
import { StatusBadge } from "@/components/shared/status-badge";
import { sum, toDecimal } from "@/lib/money";
import type { Enums } from "@/lib/db.types";
import Link from "next/link";
import { getPortalSummary, type PortalDocument } from "@/features/portal/server";

export default async function PortalPage({
  params,
  searchParams,
}: {
  params: Promise<{ token: string }>;
  searchParams: Promise<{ reported?: string; error?: string }>;
}) {
  const [{ token }, { reported, error }] = await Promise.all([params, searchParams]);
  const summary = await getPortalSummary(token);
  if (!summary) {
    return (
      <Card>
        <CardHeader>
          <CardTitle role="heading" aria-level={1}>This link is no longer valid</CardTitle>
          <CardDescription>Ask the business that sent it for a new one.</CardDescription>
        </CardHeader>
      </Card>
    );
  }
  const open = summary.documents.filter((d) => d.status === "open" || d.status === "partially_paid");
  const paidDocs = summary.documents.filter((d) => d.status === "paid");
  const owed = (currency: string) =>
    sum(open.filter((d) => d.currency === currency).map((d) => (d.type === "credit_note" ? `-${d.balance}` : d.balance)));
  const currencies = [...new Set(open.map((d) => d.currency))];

  return (
    <div className="space-y-6">
      <div>
        <p className="text-sm text-muted-foreground">{summary.organization.name}</p>
        <h1 className="text-2xl font-semibold tracking-tight">{summary.customer.name}</h1>
      </div>

      {reported ? (
        <p className="flex items-center gap-2 rounded-md border border-emerald-600/30 bg-emerald-600/10 p-3 text-sm" role="status">
          <CheckCircle2Icon className="size-4 text-emerald-600" />
          Thank you. We&apos;ll check your payment and update the invoice once it is confirmed.
        </p>
      ) : null}
      {error ? (
        <p className="rounded-md border border-destructive/40 bg-destructive/5 p-3 text-sm" role="alert">
          {error}
        </p>
      ) : null}

      <Card>
        <CardHeader>
          <CardTitle className="text-base">Amount due</CardTitle>
          <CardDescription className="text-2xl font-semibold text-foreground">
            {currencies.length === 0 ? (
              <Money value="0" currency={summary.customer.currency} />
            ) : (
              currencies.map((c) => (
                <span key={c} className="mr-4 inline-block" data-testid="amount-due">
                  <Money value={owed(c)} currency={c} />
                </span>
              ))
            )}
          </CardDescription>
        </CardHeader>
        <CardContent className="overflow-x-auto">
          {open.length === 0 ? (
            <p className="text-sm text-muted-foreground">Nothing is due. Thank you!</p>
          ) : (
            <DocumentTable token={token} documents={open} payable={(d) => d.type === "invoice" && summary.payment_methods.length > 0 && toDecimal(d.balance).gt(0)} />
          )}
        </CardContent>
      </Card>

      {paidDocs.length ? (
        <Card>
          <CardHeader>
            <CardTitle className="text-base">Recently paid</CardTitle>
          </CardHeader>
          <CardContent className="overflow-x-auto">
            <DocumentTable token={token} documents={paidDocs} payable={() => false} />
          </CardContent>
        </Card>
      ) : null}
    </div>
  );
}

function DocumentTable({
  token,
  documents,
  payable,
}: {
  token: string;
  documents: PortalDocument[];
  payable: (d: PortalDocument) => boolean;
}) {
  return (
    <Table>
      <TableHeader>
        <TableRow>
          <TableHead>Number</TableHead>
          <TableHead className="hidden sm:table-cell">Date</TableHead>
          <TableHead>Due</TableHead>
          <TableHead>Status</TableHead>
          <TableHead className="text-right">Balance</TableHead>
          <TableHead />
        </TableRow>
      </TableHeader>
      <TableBody>
        {documents.map((d) => (
          <TableRow key={d.id}>
            <TableCell className="font-mono text-xs">
              {d.type === "credit_note" ? "Credit " : ""}
              {d.number}
            </TableCell>
            <TableCell className="hidden sm:table-cell">{d.date}</TableCell>
            <TableCell>{d.due_date ?? "—"}</TableCell>
            <TableCell>
              <StatusBadge status={d.status as Enums<"document_status">} documentType={d.type} dueDate={d.due_date} />
              {toDecimal(d.reported).gt(0) ? <div className="mt-1 text-xs text-muted-foreground">Payment reported, being checked</div> : null}
            </TableCell>
            <TableCell className="text-right">
              <Money value={d.status === "paid" ? d.total : d.type === "credit_note" ? `-${d.balance}` : d.balance} currency={d.currency} />
            </TableCell>
            <TableCell className="text-right">
              <div className="flex justify-end gap-2">
                <Button variant="outline" size="sm" asChild>
                  <a href={`/portal/${token}/documents/${d.id}/pdf`} target="_blank" rel="noreferrer">
                    <FileTextIcon />
                    PDF
                  </a>
                </Button>
                {payable(d) ? (
                  <Button size="sm" asChild>
                    <Link href={`/portal/${token}/pay/${d.id}`}>Pay {d.number}</Link>
                  </Button>
                ) : null}
              </div>
            </TableCell>
          </TableRow>
        ))}
      </TableBody>
    </Table>
  );
}
