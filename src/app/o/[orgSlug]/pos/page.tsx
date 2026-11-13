import type { Metadata } from "next";
import Link from "next/link";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { EmptyState } from "@/components/shared/empty-state";
import { PageHeader } from "@/components/shared/page-header";
import { ACCESS } from "@/lib/access";
import { can, getOrgContext, requireAccess } from "@/lib/org-context";
import { getTillData, listRegisters } from "@/features/pos/queries";
import { Till } from "@/features/pos/components/till";
import { OpenSessionForm } from "@/features/pos/components/session-forms";

export const metadata: Metadata = { title: "Point of sale" };

export default async function PosPage({ params, searchParams }: { params: Promise<{ orgSlug: string }>; searchParams: Promise<{ register?: string }> }) {
  const [{ orgSlug }, { register: chosen }] = await Promise.all([params, searchParams]);
  const context = await getOrgContext(orgSlug);
  requireAccess(context, ACCESS.pos);
  const orgId = context.organization.id;
  const registers = (await listRegisters(orgId)).filter((r) => r.is_active);
  const manager = can(context, "pos.registers.manage");
  // The register to sell on: the one asked for (if open and allowed), else the user's own open one.
  const usable = registers.filter((r) => r.openSession && (r.openSession.opened_by === context.userId || manager));
  const current = usable.find((r) => r.id === chosen) ?? usable.find((r) => r.openSession?.opened_by === context.userId);

  if (current?.openSession) {
    const data = await getTillData(orgId, current.id, context.organization.timezone);
    return (
      <>
        <PageHeader
          title={current.name}
          description={`Selling from ${current.warehouses?.name ?? ""} · opened ${new Date(current.openSession.opened_at).toLocaleString("en-PH", { timeZone: context.organization.timezone })}`}
          actions={
            <Button variant="outline" asChild>
              <Link href={`/o/${orgSlug}/pos/sessions/${current.openSession.id}`}>Close register</Link>
            </Button>
          }
        />
        <Till orgSlug={orgSlug} sessionId={current.openSession.id} currency={context.organization.base_currency} data={data} />
      </>
    );
  }

  return (
    <>
      <PageHeader title="Point of sale" description="Open a register with the cash in its drawer to start selling." />
      {!registers.length ? (
        <EmptyState
          title="No registers yet"
          description={manager ? "Add a register in Settings › Point of sale: where it sells from and where its cash goes." : "Ask an admin or accountant to set up a register."}
        />
      ) : (
        <div className="grid gap-4 md:grid-cols-2">
          {registers.map((r) => (
            <Card key={r.id}>
              <CardHeader>
                <CardTitle className="text-base">
                  {r.name} {r.openSession ? <Badge variant="secondary">Open</Badge> : null}
                </CardTitle>
                <CardDescription>
                  Sells from {r.warehouses?.name}; cash to {r.cash?.code} · {r.cash?.name}
                </CardDescription>
              </CardHeader>
              <CardContent>
                {r.openSession ? (
                  manager ? (
                    <Button variant="outline" asChild>
                      <Link href={`?register=${r.id}`}>Continue on this register</Link>
                    </Button>
                  ) : (
                    <p className="text-sm text-muted-foreground">Open by another cashier.</p>
                  )
                ) : (
                  <OpenSessionForm orgSlug={orgSlug} registerId={r.id} registerName={r.name} />
                )}
              </CardContent>
            </Card>
          ))}
        </div>
      )}
      {manager ? (
        <p className="mt-6 text-sm text-muted-foreground">
          <Link href={`/o/${orgSlug}/settings/pos`} className="underline">
            Set up registers
          </Link>
        </p>
      ) : null}
    </>
  );
}
