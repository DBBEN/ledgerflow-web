"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { FormError } from "@/components/shared/form-error";
import { formatMoney, isMoneyString, toDecimal } from "@/lib/money";
import { closeSession, openSession } from "../actions";

export function OpenSessionForm({ orgSlug, registerId, registerName }: { orgSlug: string; registerId: string; registerName: string }) {
  const router = useRouter();
  const [float, setFloat] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();
  return (
    <form
      className="flex flex-wrap items-end gap-2"
      onSubmit={(e) => {
        e.preventDefault();
        startTransition(async () => {
          setError(null);
          const result = await openSession(orgSlug, { registerId, openingFloat: float || "0" });
          if (!result.ok) return setError(result.error);
          toast.success(`${registerName} is open`);
          router.refresh();
        });
      }}
    >
      <div className="grid gap-1.5">
        <Label htmlFor={`float-${registerId}`}>Cash in the drawer</Label>
        <Input id={`float-${registerId}`} inputMode="decimal" placeholder="0.00" className="w-36" value={float} onChange={(e) => setFloat(e.target.value)} />
      </div>
      <Button type="submit" disabled={pending}>
        {pending ? "Opening…" : `Open ${registerName}`}
      </Button>
      <FormError message={error} />
    </form>
  );
}

export function CloseSessionForm({ orgSlug, sessionId, expected, currency }: { orgSlug: string; sessionId: string; expected: string; currency: string }) {
  const router = useRouter();
  const [counted, setCounted] = useState("");
  const [notes, setNotes] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();
  const diff = isMoneyString(counted, 2) ? toDecimal(counted).minus(expected) : null;
  return (
    <div className="grid max-w-md gap-4">
      <FormError message={error} />
      <div className="grid gap-1.5">
        <Label htmlFor="counted">Cash counted in the drawer</Label>
        <Input id="counted" inputMode="decimal" value={counted} onChange={(e) => setCounted(e.target.value)} />
        {diff ? (
          <p className={`text-sm ${diff.isZero() ? "text-muted-foreground" : "text-destructive"}`}>
            {diff.isZero() ? "Matches the expected cash." : `${diff.isNegative() ? "Short" : "Over"} by ${formatMoney(diff.abs(), currency)}`}
          </p>
        ) : null}
      </div>
      <div className="grid gap-1.5">
        <Label htmlFor="close-notes">Notes</Label>
        <Textarea id="close-notes" rows={2} value={notes} onChange={(e) => setNotes(e.target.value)} />
      </div>
      <div>
        <Button
          disabled={pending || !diff}
          onClick={() =>
            startTransition(async () => {
              setError(null);
              const result = await closeSession(orgSlug, sessionId, { countedCash: counted, notes });
              if (!result.ok) return setError(result.error);
              toast.success("Register closed");
              router.refresh();
            })
          }
        >
          {pending ? "Closing…" : "Close register"}
        </Button>
      </div>
    </div>
  );
}

export function PrintButton() {
  return (
    <Button className="print:hidden" onClick={() => window.print()}>
      Print
    </Button>
  );
}
