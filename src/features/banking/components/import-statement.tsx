"use client";

import { useMemo, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { UploadIcon } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { FormError } from "@/components/shared/form-error";
import { Money } from "@/components/shared/money";
import { formatMoney, sum, toDecimal } from "@/lib/money";
import { importStatement } from "../actions";
import { guessMapping, mapCsvRows, parseStatementFile, type CsvMapping, type ParsedFile, type StatementRow } from "../statement";

const NONE = "none";

function ColumnSelect({
  id,
  label,
  value,
  headers,
  optional,
  onChange,
}: {
  id: string;
  label: string;
  value: number | null;
  headers: string[];
  optional?: boolean;
  onChange: (v: number | null) => void;
}) {
  const current = value === null ? NONE : String(value);
  return (
    <div className="grid gap-1">
      <Label htmlFor={id} className="text-xs text-muted-foreground">
        {label}
      </Label>
      <Select value={current} onValueChange={(v) => onChange(v === NONE ? null : Number(v))}>
        <SelectTrigger id={id} className="w-44">
          <SelectValue>{value === null ? "None" : headers[value] || `Column ${value + 1}`}</SelectValue>
        </SelectTrigger>
        <SelectContent>
          {optional ? <SelectItem value={NONE}>None</SelectItem> : null}
          {headers.map((h, i) => (
            <SelectItem key={i} value={String(i)}>
              {h || `Column ${i + 1}`}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
    </div>
  );
}

// Upload → (CSV: map the columns) → preview → import. Duplicates of lines already imported are
// skipped by the database, so importing an overlapping statement is safe.
export function ImportStatement({ orgSlug, accountId, currency }: { orgSlug: string; accountId: string; currency: string }) {
  const router = useRouter();
  const [file, setFile] = useState<{ name: string; parsed: ParsedFile } | null>(null);
  const [mapping, setMapping] = useState<CsvMapping | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  const result = useMemo((): { rows: StatementRow[]; errors: { line: number; message: string }[] } => {
    if (!file) return { rows: [], errors: [] };
    if (file.parsed.format === "ofx") return { rows: file.parsed.rows, errors: [] };
    return mapping ? mapCsvRows(file.parsed.table, mapping) : { rows: [], errors: [] };
  }, [file, mapping]);

  const headers =
    file?.parsed.format === "csv"
      ? (mapping?.headerRow ? file.parsed.table[0] : file.parsed.table[0]?.map((_, i) => `Column ${i + 1}`)) ?? []
      : [];
  const set = (patch: Partial<CsvMapping>) => setMapping((m) => (m ? { ...m, ...patch } : m));
  const moneyIn = sum(result.rows.filter((r) => toDecimal(r.amount).isPositive()).map((r) => r.amount));
  const moneyOut = sum(result.rows.filter((r) => toDecimal(r.amount).isNegative()).map((r) => r.amount)).abs();

  return (
    <div className="space-y-6">
      <div className="rounded-lg border border-dashed p-6">
        <Label htmlFor="statement-file" className="mb-2 block font-medium">
          Statement file
        </Label>
        <p className="mb-3 text-sm text-muted-foreground">
          Download the statement from your online banking or e-wallet as CSV or OFX/QFX, then choose it here. Nothing is saved until you
          import.
        </p>
        <input
          id="statement-file"
          type="file"
          accept=".csv,.ofx,.qfx,text/csv"
          aria-label="Statement file"
          className="block text-sm file:mr-3 file:rounded-md file:border file:bg-background file:px-3 file:py-1.5 file:text-sm"
          onChange={async (e) => {
            setError(null);
            const f = e.target.files?.[0];
            if (!f) return;
            if (f.size > 5 * 1024 * 1024) return setError("The file is larger than 5 MB.");
            const parsed = parseStatementFile(f.name, await f.text());
            setFile({ name: f.name, parsed });
            setMapping(parsed.format === "csv" ? guessMapping(parsed.table) : null);
            if (parsed.format === "csv" && parsed.table.length === 0) setError("The file is empty.");
            if (parsed.format === "ofx" && parsed.rows.length === 0) setError("No transactions were found in this OFX file.");
          }}
        />
      </div>

      {file?.parsed.format === "csv" && mapping ? (
        <section className="space-y-3">
          <h2 className="text-sm font-semibold">Columns</h2>
          <div className="flex flex-wrap items-end gap-3">
            <ColumnSelect id="map-date" label="Date" value={mapping.date} headers={headers} onChange={(v) => set({ date: v ?? 0 })} />
            <div className="grid gap-1">
              <Label htmlFor="map-date-format" className="text-xs text-muted-foreground">
                Date format
              </Label>
              <Select value={mapping.dateFormat} onValueChange={(v: CsvMapping["dateFormat"]) => set({ dateFormat: v })}>
                <SelectTrigger id="map-date-format" className="w-36">
                  <SelectValue>{{ mdy: "MM/DD/YYYY", dmy: "DD/MM/YYYY", ymd: "YYYY-MM-DD" }[mapping.dateFormat]}</SelectValue>
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="mdy">MM/DD/YYYY</SelectItem>
                  <SelectItem value="dmy">DD/MM/YYYY</SelectItem>
                  <SelectItem value="ymd">YYYY-MM-DD</SelectItem>
                </SelectContent>
              </Select>
            </div>
            <ColumnSelect id="map-description" label="Description" value={mapping.description} headers={headers} onChange={(v) => set({ description: v ?? 0 })} />
            <ColumnSelect id="map-reference" label="Reference" value={mapping.reference} headers={headers} optional onChange={(v) => set({ reference: v })} />
            <div className="grid gap-1">
              <Label htmlFor="map-amount-mode" className="text-xs text-muted-foreground">
                Amounts
              </Label>
              <Select value={mapping.amountMode} onValueChange={(v: CsvMapping["amountMode"]) => set({ amountMode: v })}>
                <SelectTrigger id="map-amount-mode" className="w-48">
                  <SelectValue>{mapping.amountMode === "single" ? "One column (+ in, − out)" : "Separate in and out columns"}</SelectValue>
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="single">One column (+ in, − out)</SelectItem>
                  <SelectItem value="split">Separate in and out columns</SelectItem>
                </SelectContent>
              </Select>
            </div>
            {mapping.amountMode === "single" ? (
              <ColumnSelect id="map-amount" label="Amount" value={mapping.amount} headers={headers} onChange={(v) => set({ amount: v })} />
            ) : (
              <>
                <ColumnSelect id="map-out" label="Money out (debit)" value={mapping.moneyOut} headers={headers} onChange={(v) => set({ moneyOut: v })} />
                <ColumnSelect id="map-in" label="Money in (credit)" value={mapping.moneyIn} headers={headers} onChange={(v) => set({ moneyIn: v })} />
              </>
            )}
          </div>
          <div className="flex flex-wrap gap-6 text-sm">
            <label className="flex items-center gap-2">
              <Checkbox checked={mapping.headerRow} onCheckedChange={(v) => set({ headerRow: v === true })} />
              The first row has column names
            </label>
            {mapping.amountMode === "single" ? (
              <label className="flex items-center gap-2">
                <Checkbox checked={mapping.invert} onCheckedChange={(v) => set({ invert: v === true })} />
                Withdrawals are positive in this file
              </label>
            ) : null}
          </div>
        </section>
      ) : null}

      <FormError message={error} />

      {file && result.rows.length ? (
        <section className="space-y-3">
          <div className="flex flex-wrap items-baseline justify-between gap-2">
            <h2 className="text-sm font-semibold">Preview</h2>
            <p className="text-sm text-muted-foreground">
              {result.rows.length} line{result.rows.length === 1 ? "" : "s"} · in {formatMoney(moneyIn, currency)} · out {formatMoney(moneyOut, currency)}
              {result.errors.length ? ` · ${result.errors.length} skipped (${result.errors.slice(0, 3).map((e) => `row ${e.line}: ${e.message}`).join("; ")})` : ""}
            </p>
          </div>
          <div className="overflow-x-auto rounded-lg border">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Date</TableHead>
                  <TableHead>Description</TableHead>
                  <TableHead>Reference</TableHead>
                  <TableHead className="text-right">Amount</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {result.rows.slice(0, 10).map((r, i) => (
                  <TableRow key={i}>
                    <TableCell className="tabular-nums">{r.txn_date}</TableCell>
                    <TableCell className="whitespace-normal">{r.description}</TableCell>
                    <TableCell>{r.reference}</TableCell>
                    <TableCell className="text-right">
                      <Money value={r.amount} currency={currency} />
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </div>
          {result.rows.length > 10 ? <p className="text-xs text-muted-foreground">Showing the first 10 lines.</p> : null}
          <Button
            disabled={pending}
            onClick={() =>
              startTransition(async () => {
                setError(null);
                const r = await importStatement(orgSlug, accountId, { fileName: file.name, format: file.parsed.format, rows: result.rows });
                if (!r.ok) return setError(r.error);
                toast.success(`${r.data.imported} imported${r.data.skipped ? `, ${r.data.skipped} already there` : ""}`);
                router.push(`/o/${orgSlug}/banking/${accountId}`);
              })
            }
          >
            <UploadIcon />
            {pending ? "Importing…" : `Import ${result.rows.length} line${result.rows.length === 1 ? "" : "s"}`}
          </Button>
        </section>
      ) : null}
    </div>
  );
}
