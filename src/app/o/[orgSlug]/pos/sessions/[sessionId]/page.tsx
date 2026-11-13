import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeftIcon } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Table, TableBody, TableCell, TableFooter, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Money } from "@/components/shared/money";
import { PageHeader } from "@/components/shared/page-header";
import { StatusBadge } from "@/components/shared/status-badge";
import { ACCESS } from "@/lib/access";
import { toDecimal } from "@/lib/money";
import { can, getOrgContext, requireAccess } from "@/lib/org-context";
import { createClient } from "@/lib/supabase/server";
import { CloseSessionForm } from "@/features/pos/components/session-forms";

export const metadata: Metadata = { title: "Till session" };

export default async function SessionPage({ params }: { params: Promise<{ orgSlug: string; sessionId: string }> }) {
  const { orgSlug, sessionId } = await params;
  const context = await getOrgContext(orgSlug);
  requireAccess(context, ACCESS.pos);
  const supabase = await createClient();
  const [{ data: session }, { data: summary }, { data: sales }] = await Promise.all([
    supabase
      .from("pos_sessions")
      .select("id, status, opened_by, opened_at, closed_at, opening_float::text, expected_cash::text, counted_cash::text, difference::text, closing_notes, over_short_document_id, pos_registers(name, cash_account_id)")
      .eq("organization_id", context.organization.id)
      .eq("id", sessionId)
      .maybeSingle(),
    supabase.rpc("pos_session_summary", { p_session_id: sessionId }),
    supabase
      .from("documents")
      .select("id, number, status, total::text, payment_method, reference, posted_at, cash_account_id")
      .eq("organization_id", context.organization.id)
      .eq("pos_session_id", sessionId)
      .order("posted_at", { ascending: false }),
  ]);
  if (!session) notFound();
  const currency = context.organization.base_currency;
  const tz = context.organization.timezone;
  const when = (v: string | null) => (v ? new Date(v).toLocaleString("en-PH", { timeZone: tz, dateStyle: "medium", timeStyle: "short" }) : "—");
  const cashSales = (sales ?? [])
    .filter((d) => d.status !== "void" && d.cash_account_id === session.pos_registers?.cash_account_id)
    .reduce((s, d) => s.plus(d.total), toDecimal(0));
  const expected = toDecimal(session.opening_float).plus(cashSales).toString();
  const mayClose = session.status === "open" && (session.opened_by === context.userId || can(context, "pos.registers.manage"));

  return (
    <>
      <Link href={`/o/${orgSlug}/pos/sessions`} className="mb-2 inline-flex items-center gap-1 text-sm text-muted-foreground hover:text-foreground">
        <ArrowLeftIcon className="size-4" />
        Till sessions
      </Link>
      <PageHeader
        title={session.pos_registers?.name ?? "Session"}
        description={`Opened ${when(session.opened_at)}${session.closed_at ? ` · closed ${when(session.closed_at)}` : ""}`}
        actions={session.status === "open" ? <Badge variant="secondary">Open</Badge> : <Badge variant="outline">Closed</Badge>}
      />
      <div className="grid gap-6 lg:grid-cols-3">
        <div className="space-y-6 lg:col-span-2">
          <Card>
            <CardHeader>
              <CardTitle className="text-base">Sales by payment</CardTitle>
            </CardHeader>
            <CardContent>
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Payment</TableHead>
                    <TableHead className="text-right">Sales</TableHead>
                    <TableHead className="text-right">Total</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {(summary ?? []).map((s) => (
                    <TableRow key={s.payment_method}>
                      <TableCell>{s.payment_method}</TableCell>
                      <TableCell className="text-right">{s.sales}</TableCell>
                      <TableCell className="text-right">
                        <Money value={String(s.total)} currency={currency} />
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </CardContent>
          </Card>
          <Card>
            <CardHeader>
              <CardTitle className="text-base">Receipts</CardTitle>
            </CardHeader>
            <CardContent>
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Receipt</TableHead>
                    <TableHead>Time</TableHead>
                    <TableHead className="hidden sm:table-cell">Payment</TableHead>
                    <TableHead className="text-right">Total</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {(sales ?? []).map((d) => (
                    <TableRow key={d.id}>
                      <TableCell>
                        <Link href={`/print/pos/${orgSlug}/${d.id}`} target="_blank" className="font-medium hover:underline">
                          {d.number}
                        </Link>{" "}
                        {d.status === "void" ? <StatusBadge status="void" /> : null}
                      </TableCell>
                      <TableCell>{when(d.posted_at)}</TableCell>
                      <TableCell className="hidden sm:table-cell">
                        {d.payment_method}
                        {d.reference ? ` · ${d.reference}` : ""}
                      </TableCell>
                      <TableCell className="text-right">
                        <Money value={d.total} currency={currency} />
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </CardContent>
          </Card>
        </div>
        <Card className="h-fit">
          <CardHeader>
            <CardTitle className="text-base">Cash in the drawer</CardTitle>
          </CardHeader>
          <CardContent className="space-y-4">
            <Table>
              <TableBody>
                <TableRow>
                  <TableCell>Opening float</TableCell>
                  <TableCell className="text-right">
                    <Money value={session.opening_float} currency={currency} />
                  </TableCell>
                </TableRow>
                <TableRow>
                  <TableCell>Cash sales</TableCell>
                  <TableCell className="text-right">
                    <Money value={cashSales.toString()} currency={currency} />
                  </TableCell>
                </TableRow>
              </TableBody>
              <TableFooter>
                <TableRow>
                  <TableCell>Expected</TableCell>
                  <TableCell className="text-right">
                    <Money value={session.expected_cash ?? expected} currency={currency} />
                  </TableCell>
                </TableRow>
                {session.counted_cash !== null ? (
                  <>
                    <TableRow>
                      <TableCell>Counted</TableCell>
                      <TableCell className="text-right">
                        <Money value={session.counted_cash} currency={currency} />
                      </TableCell>
                    </TableRow>
                    <TableRow>
                      <TableCell>Over / short</TableCell>
                      <TableCell className="text-right">
                        <Money value={session.difference ?? "0"} currency={currency} />
                      </TableCell>
                    </TableRow>
                  </>
                ) : null}
              </TableFooter>
            </Table>
            {session.over_short_document_id && can(context, "accountant.journals.create") ? (
              <Link href={`/o/${orgSlug}/accountant/journals/${session.over_short_document_id}`} className="text-sm underline">
                Over / short journal
              </Link>
            ) : null}
            {session.closing_notes ? <p className="text-sm text-muted-foreground">{session.closing_notes}</p> : null}
            {mayClose ? <CloseSessionForm orgSlug={orgSlug} sessionId={session.id} expected={expected} currency={currency} /> : null}
          </CardContent>
        </Card>
      </div>
    </>
  );
}
