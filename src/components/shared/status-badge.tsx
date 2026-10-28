import { Badge } from "@/components/ui/badge";
import type { Enums } from "@/lib/db.types";

const LABELS: Partial<Record<Enums<"document_status">, string>> = {
  draft: "Draft",
  posted: "Posted",
  open: "Open",
  partially_paid: "Partially paid",
  paid: "Paid",
  void: "Void",
};

export function StatusBadge({ status }: { status: Enums<"document_status"> }) {
  const variant = status === "void" ? "destructive" : status === "draft" ? "outline" : "secondary";
  return <Badge variant={variant}>{LABELS[status] ?? status}</Badge>;
}
