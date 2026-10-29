import { Badge } from "@/components/ui/badge";
import type { Enums } from "@/lib/db.types";
import { cn } from "@/lib/utils";

const LABELS: Partial<Record<Enums<"document_status">, string>> = {
  draft: "Draft",
  pending_approval: "Awaiting approval",
  posted: "Posted",
  open: "Open",
  partially_paid: "Partially paid",
  paid: "Paid",
  void: "Void",
  accepted: "Accepted",
  declined: "Declined",
  expired: "Expired",
  closed: "Closed",
};

export function StatusBadge({
  status,
  documentType,
  dueDate,
}: {
  status: Enums<"document_status">;
  documentType?: Enums<"document_type">;
  dueDate?: string | null;
}) {
  const overdue =
    (documentType === "invoice" || documentType === "bill") && dueDate && (status === "open" || status === "partially_paid") && dueDate < new Date().toISOString().slice(0, 10);
  const label = overdue
    ? "Overdue"
    : documentType === "quote" && status === "open"
      ? "Sent"
      : documentType === "purchase_order" && status === "open"
        ? "Issued"
        : documentType === "sales_order" && status === "open"
          ? "Confirmed"
        : (LABELS[status] ?? status);
  const variant = status === "void" || overdue ? "destructive" : status === "draft" ? "outline" : "secondary";
  return (
    <Badge variant={variant} className={cn(status === "paid" && "bg-emerald-600/15 text-emerald-700 dark:text-emerald-400")}>
      {label}
    </Badge>
  );
}
