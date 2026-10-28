"use client";

import { useState, useTransition } from "react";
import { UploadIcon } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { parseCsvObjects } from "@/lib/csv";
import type { ActionResult } from "@/lib/errors";

type ImportResult = ActionResult<{ imported: number; errors: { row: number; message: string }[] }>;

// Generic CSV import dialog: parses in the browser, sends rows to a Server Action.
export function CsvImportDialog({
  title,
  columns,
  onImport,
}: {
  title: string;
  columns: readonly string[];
  onImport: (rows: Record<string, string>[]) => Promise<ImportResult>;
}) {
  const [open, setOpen] = useState(false);
  const [errors, setErrors] = useState<{ row: number; message: string }[]>([]);
  const [pending, startTransition] = useTransition();

  return (
    <Dialog open={open} onOpenChange={(o) => { setOpen(o); if (!o) setErrors([]); }}>
      <DialogTrigger asChild>
        <Button variant="outline">
          <UploadIcon />
          Import CSV
        </Button>
      </DialogTrigger>
      <DialogContent className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>{title}</DialogTitle>
          <DialogDescription>
            Use these column headers (others are ignored): <span className="font-mono text-xs">{columns.join(", ")}</span>
          </DialogDescription>
        </DialogHeader>
        <input
          type="file"
          accept=".csv,text/csv"
          aria-label="CSV file"
          disabled={pending}
          className="text-sm"
          onChange={(e) => {
            const file = e.target.files?.[0];
            if (!file) return;
            startTransition(async () => {
              const rows = parseCsvObjects(await file.text());
              if (rows.length === 0) {
                toast.error("The file has no rows.");
                return;
              }
              const result = await onImport(rows);
              if (!result.ok) {
                toast.error(result.error);
                return;
              }
              setErrors(result.data.errors);
              toast.success(`Imported ${result.data.imported} of ${rows.length} rows`);
              if (result.data.errors.length === 0) setOpen(false);
            });
          }}
        />
        {pending ? <p className="text-sm text-muted-foreground">Importing…</p> : null}
        {errors.length ? (
          <div className="max-h-48 overflow-y-auto rounded border p-2 text-sm">
            <p className="mb-1 font-medium">Rows not imported</p>
            <ul className="space-y-1">
              {errors.map((e) => (
                <li key={e.row}>
                  Row {e.row}: {e.message}
                </li>
              ))}
            </ul>
          </div>
        ) : null}
        <Button variant="outline" onClick={() => setOpen(false)}>
          Close
        </Button>
      </DialogContent>
    </Dialog>
  );
}
