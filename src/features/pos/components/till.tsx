"use client";

import { useMemo, useRef, useState, useTransition } from "react";
import Link from "next/link";
import { ImageIcon, MinusIcon, PlusIcon, PrinterIcon, ScanBarcodeIcon, Trash2Icon, XIcon } from "lucide-react";
import { toast } from "sonner";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Combobox } from "@/components/shared/combobox";
import { FormError } from "@/components/shared/form-error";
import { formatMoney, isMoneyString, toDecimal } from "@/lib/money";
import { calculateLines, type VatTreatment } from "@/lib/tax/calculate";
import { previewInput } from "@/features/sales/documents/schemas";
import { recordSale, type SaleResult } from "../actions";
import type { TillData } from "../queries";
import { QUICK_CASH } from "../schemas";

type CartLine = { itemId: string; quantity: string; discountPercent: string };

const qtyText = (v: string) => (isMoneyString(v, 6) ? toDecimal(v).toString() : v);

// The till: pick items (tap, search or scan), take payment, print the receipt.
export function Till({
  orgSlug,
  sessionId,
  currency,
  data,
}: {
  orgSlug: string;
  sessionId: string;
  currency: string;
  data: TillData;
}) {
  const [cart, setCart] = useState<CartLine[]>([]);
  const [search, setSearch] = useState("");
  const [scan, setScan] = useState("");
  const [contactId, setContactId] = useState("");
  const [payOpen, setPayOpen] = useState(false);
  const [option, setOption] = useState("cash");
  const [tendered, setTendered] = useState("");
  const [reference, setReference] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState<SaleResult | null>(null);
  const [pending, startTransition] = useTransition();
  const scanInput = useRef<HTMLInputElement>(null);
  const byId = useMemo(() => new Map(data.items.map((i) => [i.id, i])), [data.items]);
  const shown = data.items.filter((i) => {
    const q = search.trim().toLowerCase();
    return !q || i.name.toLowerCase().includes(q) || (i.sku ?? "").toLowerCase().includes(q) || (i.barcode ?? "") === q;
  });

  const totals = useMemo(() => {
    const input = previewInput(
      cart.map((l) => {
        const item = byId.get(l.itemId);
        return {
          itemId: l.itemId,
          description: item?.name ?? "",
          quantity: l.quantity,
          unitPrice: item?.price ?? "0",
          discountPercent: l.discountPercent,
          accountId: "",
          taxCodeId: item?.taxCodeId ?? "",
          withholdingCodeId: "",
        };
      }),
      {
        isVat: data.tax.isVat,
        pricesIncludeTax: data.tax.pricesIncludeTax,
        percentageTaxRate: null,
        isOpening: false,
        vatCodes: data.tax.vatCodes.map((c) => ({ id: c.id, rate: c.rate, vat_treatment: c.vat_treatment as VatTreatment | null })),
        withholdingCodes: [],
      },
    );
    return calculateLines(input);
  }, [cart, byId, data.tax]);
  const total = totals.totals.total;
  const change = option === "cash" && isMoneyString(tendered, 2) ? toDecimal(tendered).minus(total) : null;
  const chosen = data.paymentOptions.find((o) => o.value === option);

  const add = (itemId: string) =>
    setCart((c) => {
      const i = c.findIndex((l) => l.itemId === itemId);
      if (i < 0) return [...c, { itemId, quantity: "1", discountPercent: "" }];
      return c.map((l, j) => (j === i ? { ...l, quantity: toDecimal(isMoneyString(l.quantity, 6) ? l.quantity : "0").plus(1).toString() } : l));
    });
  const setLine = (i: number, patch: Partial<CartLine>) => setCart((c) => c.map((l, j) => (j === i ? { ...l, ...patch } : l)));
  const step = (i: number, by: number) =>
    setCart((c) =>
      c.flatMap((l, j) => {
        if (j !== i) return [l];
        const next = toDecimal(isMoneyString(l.quantity, 6) ? l.quantity : "0").plus(by);
        return next.lte(0) ? [] : [{ ...l, quantity: next.toString() }];
      }),
    );
  const onScan = () => {
    const code = scan.trim();
    if (!code) return;
    const item = data.items.find((i) => i.barcode === code || (i.sku ?? "").toLowerCase() === code.toLowerCase());
    if (item) add(item.id);
    else toast.error(`No item with barcode or SKU ${code}`);
    setScan("");
  };
  const newSale = () => {
    setCart([]);
    setContactId("");
    setOption("cash");
    setTendered("");
    setReference("");
    setDone(null);
    setError(null);
    scanInput.current?.focus();
  };
  const charge = () =>
    startTransition(async () => {
      setError(null);
      const result = await recordSale(orgSlug, sessionId, {
        contactId,
        lines: cart,
        payment: { option, tendered: option === "cash" ? tendered : "", reference },
      });
      if (!result.ok) return setError(result.error);
      setPayOpen(false);
      setDone(result.data);
    });

  return (
    <div className="grid gap-4 lg:grid-cols-[1fr_24rem]">
      <div className="space-y-3">
        <div className="flex flex-col gap-2 xl:flex-row">
          <div className="relative flex-1">
            <ScanBarcodeIcon className="pointer-events-none absolute top-2.5 left-2.5 size-4 text-muted-foreground" />
            <Input
              ref={scanInput}
              autoFocus
              aria-label="Scan barcode"
              placeholder="Scan a barcode or type a SKU, then Enter"
              className="pl-8"
              value={scan}
              onChange={(e) => setScan(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter") {
                  e.preventDefault();
                  onScan();
                }
              }}
            />
          </div>
          <Input aria-label="Search items" placeholder="Search items" className="xl:max-w-60" value={search} onChange={(e) => setSearch(e.target.value)} />
        </div>
        {shown.length === 0 ? (
          <p className="py-10 text-center text-sm text-muted-foreground">
            No items. Tick &ldquo;Show in point of sale&rdquo; on the items you sell here.
          </p>
        ) : (
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 xl:grid-cols-4">
            {shown.map((i) => {
              const out = i.tracked && i.onHand !== null && toDecimal(i.onHand).lte(0);
              return (
                <button
                  key={i.id}
                  type="button"
                  onClick={() => add(i.id)}
                  aria-label={`Add ${i.name}`}
                  className="flex flex-col overflow-hidden rounded-lg border bg-card text-left transition hover:border-primary hover:shadow-sm"
                >
                  <div className="flex aspect-[4/3] items-center justify-center bg-muted/40">
                    {/* eslint-disable-next-line @next/next/no-img-element -- signed URL from private storage */}
                    {i.imageUrl ? <img src={i.imageUrl} alt="" className="size-full object-cover" /> : <ImageIcon className="size-6 text-muted-foreground" />}
                  </div>
                  <div className="grid gap-0.5 p-2">
                    <span className="line-clamp-2 text-sm font-medium">{i.name}</span>
                    <span className="text-sm">{formatMoney(i.price, currency)}</span>
                    {i.tracked ? (
                      <span className={`text-xs ${out ? "text-destructive" : "text-muted-foreground"}`}>
                        {out ? "Out of stock" : `${qtyText(i.onHand ?? "0")} ${i.unit ?? ""} on hand`}
                      </span>
                    ) : null}
                  </div>
                </button>
              );
            })}
          </div>
        )}
      </div>

      <Card className="h-fit lg:sticky lg:top-20">
        <CardHeader>
          <CardTitle className="text-base">Current sale</CardTitle>
        </CardHeader>
        <CardContent className="space-y-3">
          {cart.length === 0 ? <p className="text-sm text-muted-foreground">Tap or scan items to add them.</p> : null}
          <ul className="space-y-2">
            {cart.map((l, i) => {
              const item = byId.get(l.itemId);
              const line = totals.lines[i];
              return (
                <li key={l.itemId} className="rounded-md border p-2">
                  <div className="flex items-start justify-between gap-2">
                    <span className="text-sm font-medium">{item?.name}</span>
                    <Button variant="ghost" size="icon-sm" aria-label={`Remove ${item?.name}`} onClick={() => setCart((c) => c.filter((_, j) => j !== i))}>
                      <XIcon />
                    </Button>
                  </div>
                  <div className="mt-1 flex items-center gap-1">
                    <Button variant="outline" size="icon-sm" aria-label={`One less ${item?.name}`} onClick={() => step(i, -1)}>
                      <MinusIcon />
                    </Button>
                    <Input
                      aria-label={`Quantity of ${item?.name}`}
                      inputMode="decimal"
                      className="h-8 w-16 text-center"
                      value={l.quantity}
                      onChange={(e) => setLine(i, { quantity: e.target.value })}
                    />
                    <Button variant="outline" size="icon-sm" aria-label={`One more ${item?.name}`} onClick={() => step(i, 1)}>
                      <PlusIcon />
                    </Button>
                    <Input
                      aria-label={`Discount % on ${item?.name}`}
                      inputMode="decimal"
                      placeholder="% off"
                      className="ml-1 h-8 w-16"
                      value={l.discountPercent}
                      onChange={(e) => setLine(i, { discountPercent: e.target.value })}
                    />
                    <span className="ml-auto text-sm">{line ? formatMoney(line.line_amount, currency) : ""}</span>
                  </div>
                  {item?.tracked && item.onHand !== null && isMoneyString(l.quantity, 6) && toDecimal(l.quantity).gt(item.onHand) ? (
                    <p className="mt-1 text-xs text-destructive">Only {qtyText(item.onHand)} on hand</p>
                  ) : null}
                </li>
              );
            })}
          </ul>
          <div className="space-y-1 border-t pt-3 text-sm">
            {data.tax.isVat ? (
              <div className="flex justify-between text-muted-foreground">
                <span>VAT</span>
                <span>{formatMoney(totals.totals.tax_total, currency)}</span>
              </div>
            ) : null}
            <div className="flex justify-between text-lg font-semibold">
              <span>Total</span>
              <span data-testid="pos-total">{formatMoney(total, currency)}</span>
            </div>
          </div>
          <Combobox
            ariaLabel="Customer"
            value={contactId}
            onChange={setContactId}
            placeholder="Walk-in customer"
            options={data.customers.map((c) => ({ value: c.id, label: c.name }))}
          />
          <div className="flex gap-2">
            <Button className="flex-1" size="lg" disabled={cart.length === 0} onClick={() => setPayOpen(true)}>
              Charge {formatMoney(total, currency)}
            </Button>
            <Button variant="outline" size="lg" aria-label="Clear sale" disabled={cart.length === 0} onClick={newSale}>
              <Trash2Icon />
            </Button>
          </div>
        </CardContent>
      </Card>

      <Dialog open={payOpen} onOpenChange={setPayOpen}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Payment · {formatMoney(total, currency)}</DialogTitle>
          </DialogHeader>
          <div className="space-y-4">
            <FormError message={error} />
            <div className="flex flex-wrap gap-2" role="group" aria-label="Payment method">
              {data.paymentOptions.map((o) => (
                <Button key={o.value} type="button" variant={option === o.value ? "default" : "outline"} aria-pressed={option === o.value} onClick={() => setOption(o.value)}>
                  {o.label}
                </Button>
              ))}
            </div>
            {option === "cash" ? (
              <div className="space-y-2">
                <Label htmlFor="tendered">Cash received</Label>
                <Input id="tendered" inputMode="decimal" autoFocus value={tendered} onChange={(e) => setTendered(e.target.value)} />
                <div className="flex flex-wrap gap-1">
                  <Button type="button" size="sm" variant="secondary" onClick={() => setTendered(toDecimal(total).toFixed(2))}>
                    Exact
                  </Button>
                  {QUICK_CASH.filter((v) => toDecimal(v).gte(total)).map((v) => (
                    <Button key={v} type="button" size="sm" variant="secondary" onClick={() => setTendered(v)}>
                      {formatMoney(v, currency)}
                    </Button>
                  ))}
                </div>
                <p className="text-lg">
                  Change:{" "}
                  <span className={`font-semibold ${change?.isNegative() ? "text-destructive" : ""}`} data-testid="pos-change">
                    {change ? formatMoney(change, currency) : "—"}
                  </span>
                </p>
              </div>
            ) : (
              <div className="space-y-2">
                {chosen?.qrUrl ? (
                  // eslint-disable-next-line @next/next/no-img-element -- signed URL from private storage
                  <img src={chosen.qrUrl} alt={`${chosen.label} QR code`} className="mx-auto size-48 rounded border object-contain" />
                ) : null}
                <Label htmlFor="reference">Reference number</Label>
                <Input id="reference" placeholder="Transaction or approval no." value={reference} onChange={(e) => setReference(e.target.value)} />
              </div>
            )}
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setPayOpen(false)}>
              Back
            </Button>
            <Button disabled={pending || (option === "cash" && (!change || change.isNegative()))} onClick={charge}>
              {pending ? "Recording…" : "Complete sale"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={done !== null} onOpenChange={(o) => (!o ? newSale() : null)}>
        <DialogContent className="sm:max-w-sm">
          <DialogHeader>
            <DialogTitle>Sale recorded · {done?.number}</DialogTitle>
          </DialogHeader>
          <div className="space-y-1 text-center">
            <p className="text-sm text-muted-foreground">Total {done ? formatMoney(done.total, currency) : ""}</p>
            {done && toDecimal(done.change).gt(0) ? (
              <p className="text-2xl font-semibold">
                Change <span data-testid="pos-done-change">{formatMoney(done.change, currency)}</span>
              </p>
            ) : null}
            <Badge variant="secondary">Paid</Badge>
          </div>
          <DialogFooter className="gap-2 sm:justify-between">
            <Button variant="outline" asChild>
              <Link href={done ? `/print/pos/${orgSlug}/${done.documentId}` : "#"} target="_blank">
                <PrinterIcon />
                Print receipt
              </Link>
            </Button>
            <Button onClick={newSale} autoFocus>
              New sale
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
