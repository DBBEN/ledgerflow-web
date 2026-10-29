import type { Metadata } from "next";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { EmptyState } from "@/components/shared/empty-state";
import { PageHeader } from "@/components/shared/page-header";
import { can, getOrgContext, requireAccess } from "@/lib/org-context";
import { createClient } from "@/lib/supabase/server";
import { settingsAccess } from "@/features/settings/sections";
import { trimRate } from "@/features/currencies/rates";
import { AddExchangeRateForm, DeleteExchangeRateButton } from "@/features/currencies/components/exchange-rate-form";

export const metadata: Metadata = { title: "Currencies" };

export default async function CurrenciesPage({ params }: { params: Promise<{ orgSlug: string }> }) {
  const { orgSlug } = await params;
  const context = await getOrgContext(orgSlug);
  requireAccess(context, settingsAccess("currencies"));
  const base = context.organization.base_currency;
  const supabase = await createClient();
  const [{ data: currencies }, { data: rates }] = await Promise.all([
    supabase.from("currencies").select("code, name").neq("code", base).order("code"),
    supabase
      .from("exchange_rates")
      .select("id, currency_code, rate_date, rate::text, source")
      .eq("organization_id", context.organization.id)
      .order("rate_date", { ascending: false })
      .order("currency_code")
      .limit(500),
  ]);
  const canManage = can(context, "settings.currencies.manage");
  const todayDate = new Date().toLocaleDateString("en-CA", { timeZone: context.organization.timezone });

  return (
    <>
      <PageHeader
        title="Currencies"
        description={`Your books are in ${base}. A customer or vendor set to another currency is invoiced and paid in it; each document takes the latest rate on or before its date (you can change it on the document). Differences when payments arrive at another rate are posted to Realized Foreign Exchange Gain or Loss.`}
      />
      <Card>
        <CardHeader>
          <CardTitle className="text-base">Exchange rates</CardTitle>
          {canManage ? <AddExchangeRateForm orgSlug={orgSlug} currencies={currencies ?? []} baseCurrency={base} today={todayDate} /> : null}
        </CardHeader>
        <CardContent className="overflow-x-auto">
          {!rates?.length ? (
            <EmptyState title="No rates yet" description="Record the rate for each currency you deal in, for example from the BSP reference rate." />
          ) : (
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Date</TableHead>
                  <TableHead>Currency</TableHead>
                  <TableHead className="text-right">Rate ({base} per 1 unit)</TableHead>
                  {canManage ? <TableHead className="w-12" /> : null}
                </TableRow>
              </TableHeader>
              <TableBody>
                {rates.map((r) => (
                  <TableRow key={r.id}>
                    <TableCell>{r.rate_date}</TableCell>
                    <TableCell>{r.currency_code}</TableCell>
                    <TableCell className="text-right tabular-nums">{trimRate(r.rate)}</TableCell>
                    {canManage ? (
                      <TableCell>
                        <DeleteExchangeRateButton orgSlug={orgSlug} rateId={r.id} />
                      </TableCell>
                    ) : null}
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          )}
        </CardContent>
      </Card>
    </>
  );
}
