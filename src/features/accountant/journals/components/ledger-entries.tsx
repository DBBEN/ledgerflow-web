import { Badge } from "@/components/ui/badge";
import { Money } from "@/components/shared/money";
import type { LedgerEntry } from "../queries";

const KIND_LABELS: Record<LedgerEntry["kind"], string> = {
  original: "Entry",
  reversal: "Reversal",
  application: "Application",
  fx_revaluation: "FX revaluation",
};

// What the document did to the ledger: every entry it posted, including reversals from
// edits and voids (posted entries are never changed in place).
export function LedgerEntries({ entries, currency }: { entries: LedgerEntry[]; currency: string }) {
  if (entries.length === 0) {
    return <p className="text-sm text-muted-foreground">Nothing posted to the ledger yet.</p>;
  }
  return (
    <div className="space-y-4">
      {entries.map((entry) => (
        <div key={entry.id} className="rounded-lg border">
          <div className="flex flex-wrap items-center gap-2 border-b bg-muted/40 px-3 py-2 text-xs">
            <Badge variant={entry.kind === "reversal" ? "outline" : "secondary"}>{KIND_LABELS[entry.kind]}</Badge>
            <span>Dated {entry.entryDate}</span>
            <span className="text-muted-foreground">Posted {new Date(entry.postedAt).toLocaleString("en-PH")}</span>
            {entry.reversedBy ? <span className="text-muted-foreground">· reversed</span> : null}
          </div>
          <table className="w-full text-sm">
            <tbody>
              {entry.lines.map((line, i) => (
                <tr key={i} className="border-t first:border-t-0">
                  <td className="px-3 py-1.5">
                    <span className="font-mono text-xs text-muted-foreground">{line.accountCode}</span> {line.accountName}
                  </td>
                  <td className="w-32 px-3 py-1.5 text-right">
                    <Money value={line.debit} currency={currency} blankZero />
                  </td>
                  <td className="w-32 px-3 py-1.5 text-right">
                    <Money value={line.credit} currency={currency} blankZero />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ))}
    </div>
  );
}
