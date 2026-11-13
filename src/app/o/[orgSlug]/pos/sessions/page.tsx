import type { Metadata } from "next";
import Link from "next/link";
import { Badge } from "@/components/ui/badge";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { EmptyState } from "@/components/shared/empty-state";
import { Money } from "@/components/shared/money";
import { PageHeader } from "@/components/shared/page-header";
import { ACCESS } from "@/lib/access";
import { getOrgContext, requireAccess } from "@/lib/org-context";
import { createClient } from "@/lib/supabase/server";

export const metadata: Metadata = { title: "Till sessions" };

export default async function SessionsPage({ params }: { params: Promise<{ orgSlug: string }> }) {
  const { orgSlug } = await params;
  const context = await getOrgContext(orgSlug);
  requireAccess(context, ACCESS.pos);
  const supabase = await createClient();
  const { data: sessions } = await supabase
    .from("pos_sessions")
    .select("id, status, opened_at, closed_at, opening_float::text, expected_cash::text, counted_cash::text, difference::text, pos_registers(name), documents!documents_pos_session_fk(total::text, status)")
    .eq("organization_id", context.organization.id)
    .order("opened_at", { ascending: false })
    .limit(200);
  const tz = context.organization.timezone;
  const when = (v: string | null) => (v ? new Date(v).toLocaleString("en-PH", { timeZone: tz, dateStyle: "medium", timeStyle: "short" }) : "—");
  const currency = context.organization.base_currency;

  return (
    <>
      <PageHeader title="Till sessions" description="Each opening and closing of a register, with its sales and cash count." />
      {!sessions?.length ? (
        <EmptyState title="No sessions yet" description="Sessions appear when a register is opened." />
      ) : (
        <div className="overflow-x-auto rounded-lg border">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Register</TableHead>
                <TableHead>Opened</TableHead>
                <TableHead className="hidden md:table-cell">Closed</TableHead>
                <TableHead className="text-right">Sales</TableHead>
                <TableHead className="text-right">Total</TableHead>
                <TableHead className="text-right">Over / short</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {sessions.map((s) => {
                const sales = s.documents.filter((d) => d.status !== "void");
                const total = sales.reduce((sum, d) => sum + Number(d.total), 0);
                return (
                  <TableRow key={s.id}>
                    <TableCell>
                      <Link href={`/o/${orgSlug}/pos/sessions/${s.id}`} className="font-medium hover:underline">
                        {s.pos_registers?.name}
                      </Link>{" "}
                      {s.status === "open" ? <Badge variant="secondary">Open</Badge> : null}
                    </TableCell>
                    <TableCell>{when(s.opened_at)}</TableCell>
                    <TableCell className="hidden md:table-cell">{when(s.closed_at)}</TableCell>
                    <TableCell className="text-right">{sales.length}</TableCell>
                    <TableCell className="text-right">
                      <Money value={String(total)} currency={currency} />
                    </TableCell>
                    <TableCell className={`text-right ${s.difference && Number(s.difference) !== 0 ? "text-destructive" : ""}`}>
                      {s.difference !== null ? <Money value={s.difference} currency={currency} /> : "—"}
                    </TableCell>
                  </TableRow>
                );
              })}
            </TableBody>
          </Table>
        </div>
      )}
    </>
  );
}
