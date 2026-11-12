"use client";

import { useState, useTransition } from "react";
import Link from "next/link";
import { PlusIcon, Trash2Icon } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { FormError } from "@/components/shared/form-error";
import { setupMoneyAccounts, type MoneyAccountsSetup } from "./actions";

type Row = MoneyAccountsSetup["accounts"][number];
const KINDS: { kind: Row["kind"]; label: string }[] = [
  { kind: "bank", label: "Bank account" },
  { kind: "e_wallet", label: "E-wallet" },
  { kind: "cash", label: "Cash / register" },
  { kind: "credit_card", label: "Credit card" },
];
// One-click additions for what most Philippine SMEs use.
const PRESETS: Row[] = [
  { kind: "bank", name: "BDO Savings", institution: "BDO", last4: "" },
  { kind: "bank", name: "Metrobank Current", institution: "Metrobank", last4: "" },
  { kind: "bank", name: "Landbank Savings", institution: "Landbank", last4: "" },
  { kind: "bank", name: "UnionBank Savings", institution: "UnionBank", last4: "" },
  { kind: "e_wallet", name: "GCash", institution: "GCash", last4: "" },
  { kind: "e_wallet", name: "Maya", institution: "Maya", last4: "" },
  { kind: "cash", name: "Cash register", institution: "", last4: "" },
  { kind: "credit_card", name: "Company credit card", institution: "", last4: "" },
];

export function MoneyAccountsForm({ orgSlug, existing }: { orgSlug: string; existing: string[] }) {
  const [mainBank, setMainBank] = useState({ name: "BPI Current Account", institution: "BPI", last4: "" });
  const [rows, setRows] = useState<Row[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();
  const taken = (name: string) => [...existing, ...rows.map((r) => r.name)].some((n) => n.toLowerCase() === name.toLowerCase());
  const setRow = (i: number, patch: Partial<Row>) => setRows((r) => r.map((row, j) => (j === i ? { ...row, ...patch } : row)));

  return (
    <div className="space-y-6">
      <FormError message={error} />
      <Card>
        <CardHeader>
          <CardTitle className="text-base">Your main bank account</CardTitle>
          <CardDescription>Your chart of accounts has one &ldquo;Cash in Bank&rdquo; account. Name it after your bank.</CardDescription>
        </CardHeader>
        <CardContent className="grid gap-4 sm:grid-cols-3">
          <div className="grid gap-1.5">
            <Label htmlFor="main-name">Account name</Label>
            <Input id="main-name" value={mainBank.name} onChange={(e) => setMainBank((b) => ({ ...b, name: e.target.value }))} />
          </div>
          <div className="grid gap-1.5">
            <Label htmlFor="main-bank">Bank</Label>
            <Input id="main-bank" value={mainBank.institution} onChange={(e) => setMainBank((b) => ({ ...b, institution: e.target.value }))} />
          </div>
          <div className="grid gap-1.5">
            <Label htmlFor="main-last4">Last 4 digits</Label>
            <Input id="main-last4" inputMode="numeric" maxLength={4} value={mainBank.last4} onChange={(e) => setMainBank((b) => ({ ...b, last4: e.target.value }))} />
          </div>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle className="text-base">Other accounts you use</CardTitle>
          <CardDescription>
            Already included: {existing.join(", ")}. Undeposited Funds holds payments received but not yet deposited in a bank.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="flex flex-wrap gap-2">
            {PRESETS.filter((p) => !taken(p.name)).map((p) => (
              <Button key={p.name} type="button" variant="outline" size="sm" onClick={() => setRows((r) => [...r, { ...p }])}>
                <PlusIcon />
                {p.name}
              </Button>
            ))}
            <Button type="button" variant="ghost" size="sm" onClick={() => setRows((r) => [...r, { kind: "bank", name: "", institution: "", last4: "" }])}>
              <PlusIcon />
              Another
            </Button>
          </div>
          {rows.length ? (
            <div className="space-y-2">
              {rows.map((row, i) => (
                <div key={i} className="grid gap-2 sm:grid-cols-[10rem_1fr_10rem_6rem_auto]">
                  <Select value={row.kind} onValueChange={(v) => setRow(i, { kind: v as Row["kind"] })}>
                    <SelectTrigger aria-label={`Kind of account ${i + 1}`}>
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      {KINDS.map((k) => (
                        <SelectItem key={k.kind} value={k.kind}>
                          {k.label}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                  <Input aria-label={`Name of account ${i + 1}`} placeholder="Name" value={row.name} onChange={(e) => setRow(i, { name: e.target.value })} />
                  <Input aria-label={`Bank or provider of account ${i + 1}`} placeholder="Bank / provider" value={row.institution} onChange={(e) => setRow(i, { institution: e.target.value })} />
                  <Input aria-label={`Last 4 digits of account ${i + 1}`} placeholder="Last 4" inputMode="numeric" maxLength={4} value={row.last4} onChange={(e) => setRow(i, { last4: e.target.value })} />
                  <Button type="button" variant="ghost" size="icon" aria-label={`Remove account ${i + 1}`} onClick={() => setRows((r) => r.filter((_, j) => j !== i))}>
                    <Trash2Icon />
                  </Button>
                </div>
              ))}
            </div>
          ) : null}
        </CardContent>
      </Card>

      <div className="flex flex-wrap gap-2">
        <Button
          disabled={pending}
          onClick={() =>
            startTransition(async () => {
              setError(null);
              const result = await setupMoneyAccounts(orgSlug, { mainBank, accounts: rows });
              if (result && !result.ok) setError(result.error);
            })
          }
        >
          {pending ? "Saving…" : "Save and continue"}
        </Button>
        <Button variant="ghost" asChild>
          <Link href={`/o/${orgSlug}/dashboard`}>Skip for now</Link>
        </Button>
      </div>
    </div>
  );
}
