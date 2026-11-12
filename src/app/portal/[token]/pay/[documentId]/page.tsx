import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeftIcon, BuildingIcon, QrCodeIcon, SmartphoneIcon, WalletIcon } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Money } from "@/components/shared/money";
import { toDecimal } from "@/lib/money";
import { getPortalSummary, type PortalPaymentMethod } from "@/features/portal/server";
import { reportPayment } from "@/features/portal/actions";

const ICONS = { bank: BuildingIcon, e_wallet: SmartphoneIcon, qr: QrCodeIcon, other: WalletIcon } as const;

// How to pay one invoice: the organization's accepted methods, then a form to report the payment.
export default async function PortalPayPage({
  params,
  searchParams,
}: {
  params: Promise<{ token: string; documentId: string }>;
  searchParams: Promise<{ error?: string }>;
}) {
  const [{ token, documentId }, { error }] = await Promise.all([params, searchParams]);
  const summary = await getPortalSummary(token);
  const doc = summary?.documents.find((d) => d.id === documentId && d.type === "invoice" && toDecimal(d.balance).gt(0));
  if (!summary || !doc) notFound();
  const today = new Date().toLocaleDateString("en-CA", { timeZone: "Asia/Manila" });
  const methods = summary.payment_methods;

  return (
    <div className="space-y-6">
      <Link href={`/portal/${token}`} className="inline-flex items-center gap-1 text-sm text-muted-foreground hover:underline">
        <ArrowLeftIcon className="size-4" />
        Back to {summary.customer.name}
      </Link>
      <div>
        <p className="text-sm text-muted-foreground">{summary.organization.name}</p>
        <h1 className="text-2xl font-semibold tracking-tight">Pay invoice {doc.number}</h1>
        <p className="mt-1 text-lg">
          Balance <Money value={doc.balance} currency={doc.currency} className="font-semibold" />
          {doc.due_date ? <span className="text-sm text-muted-foreground"> · due {doc.due_date}</span> : null}
        </p>
      </div>

      <section aria-labelledby="methods" className="space-y-3">
        <h2 id="methods" className="text-base font-medium">
          1. Pay using one of these
        </h2>
        <div className="grid gap-4 sm:grid-cols-2">
          {methods.map((m) => (
            <MethodCard key={m.id} token={token} method={m} />
          ))}
        </div>
      </section>

      <Card>
        <CardHeader>
          <CardTitle className="text-base" role="heading" aria-level={2}>
            2. Tell us you&apos;ve paid
          </CardTitle>
          <CardDescription>We&apos;ll check it against our account and mark the invoice paid.</CardDescription>
        </CardHeader>
        <CardContent>
          {error ? (
            <p className="mb-4 rounded-md border border-destructive/40 bg-destructive/5 p-3 text-sm" role="alert">
              {error}
            </p>
          ) : null}
          <form action={reportPayment.bind(null, token, doc.id)} className="grid gap-4 sm:grid-cols-2">
            <div className="grid gap-1.5">
              <Label htmlFor="paymentMethodId">Paid by</Label>
              <select
                id="paymentMethodId"
                name="paymentMethodId"
                required
                className="h-9 rounded-md border bg-background px-3 text-sm"
                defaultValue={methods[0]?.id}
              >
                {methods.map((m) => (
                  <option key={m.id} value={m.id}>
                    {m.name}
                  </option>
                ))}
              </select>
            </div>
            <div className="grid gap-1.5">
              <Label htmlFor="amount">Amount paid ({doc.currency})</Label>
              <Input id="amount" name="amount" inputMode="decimal" required defaultValue={toDecimal(doc.balance).toFixed(2)} className="text-right tabular-nums" />
            </div>
            <div className="grid gap-1.5">
              <Label htmlFor="paidOn">Date paid</Label>
              <Input id="paidOn" name="paidOn" type="date" required max={today} defaultValue={today} />
            </div>
            <div className="grid gap-1.5">
              <Label htmlFor="reference">Reference no.</Label>
              <Input id="reference" name="reference" placeholder="From your receipt or app" maxLength={100} />
            </div>
            <div className="grid gap-1.5 sm:col-span-2">
              <Label htmlFor="proof">Screenshot or receipt (optional)</Label>
              <Input id="proof" name="proof" type="file" accept="image/jpeg,image/png,image/webp,image/heic,application/pdf" />
              <p className="text-xs text-muted-foreground">An image or PDF, up to 10 MB.</p>
            </div>
            <div className="grid gap-1.5 sm:col-span-2">
              <Label htmlFor="note">Note (optional)</Label>
              <Textarea id="note" name="note" rows={2} maxLength={1000} />
            </div>
            <div className="sm:col-span-2">
              <Button type="submit">I&apos;ve paid</Button>
            </div>
          </form>
        </CardContent>
      </Card>
    </div>
  );
}

function MethodCard({ token, method }: { token: string; method: PortalPaymentMethod }) {
  const Icon = ICONS[method.kind];
  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center gap-2 text-base">
          <Icon className="size-4 text-muted-foreground" />
          {method.name}
        </CardTitle>
      </CardHeader>
      <CardContent className="space-y-2 text-sm">
        {method.account_name ? (
          <div>
            <div className="text-xs text-muted-foreground">Account name</div>
            <div>{method.account_name}</div>
          </div>
        ) : null}
        {method.account_number ? (
          <div>
            <div className="text-xs text-muted-foreground">{method.kind === "e_wallet" ? "Number" : "Account number"}</div>
            <div className="font-mono text-base">{method.account_number}</div>
          </div>
        ) : null}
        {method.has_qr ? (
          // eslint-disable-next-line @next/next/no-img-element -- private image streamed by the portal route
          <img src={`/portal/${token}/payment-methods/${method.id}/qr`} alt={`QR code for ${method.name}`} className="mx-auto size-48 rounded-md border bg-white object-contain p-2" />
        ) : null}
        {method.instructions ? <p className="whitespace-pre-wrap text-muted-foreground">{method.instructions}</p> : null}
      </CardContent>
    </Card>
  );
}
