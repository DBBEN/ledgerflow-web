import type { AuditEvent } from "./queries";

const TABLE_LABELS: Record<string, string> = {
  organizations: "organization",
  organization_settings: "preferences",
  branches: "branch",
  roles: "role",
  role_permissions: "role permission",
  organization_members: "member",
  organization_invitations: "invitation",
  accounts: "account",
  payment_terms: "payment term",
  tax_profiles: "tax profile",
  tax_codes: "tax code",
  document_sequences: "numbering",
  documents: "document",
  document_lines: "document line",
  journal_entries: "journal entry",
  contacts: "contact",
  items: "item",
  allocations: "allocation",
  withholding_certificates: "2307 certificate",
};

// Document columns the system maintains (totals, caches, posting bookkeeping); changes to
// these alone aren't shown as edits.
const SYSTEM_DOCUMENT_COLUMNS = new Set([
  "subtotal", "discount_total", "vatable_amount", "vat_exempt_amount", "zero_rated_amount", "tax_total",
  "withholding_total", "percentage_tax_total", "total", "balance_due", "contact_snapshot", "tax_profile_id",
  "current_entry_id", "posted_at", "posted_by", "voided_at", "voided_by", "number", "status", "sent_at",
  "prices_include_tax", "updated_at", "updated_by",
]);

const FIELD_LABELS: Record<string, string> = {
  document_date: "date", due_date: "due date", expiry_date: "expiry date", payment_terms_id: "terms",
  contact_id: "customer", reference: "reference", notes: "notes", terms_text: "terms text",
  cash_account_id: "deposit account", payment_method: "payment method", is_opening: "opening flag",
};

const STATUS_LABELS: Record<string, string> = {
  partially_paid: "Partially paid", paid: "Paid", open: "Open", closed: "Closed",
};

function field(data: unknown, key: string): string | null {
  if (!data || typeof data !== "object") return null;
  const value = (data as Record<string, unknown>)[key];
  return value === null || value === undefined ? null : String(value);
}

function describeDocumentUpdate(event: AuditEvent): string | null {
  const type = field(event.newData, "document_type");
  const oldStatus = field(event.oldData, "status");
  const newStatus = field(event.newData, "status");
  const number = field(event.newData, "number");

  if (oldStatus !== newStatus) {
    if (newStatus === "void") {
      const reason = field(event.newData, "void_reason");
      return reason ? `Voided: ${reason}` : "Voided";
    }
    if (oldStatus === "draft" && (newStatus === "posted" || newStatus === "open")) {
      return type === "quote" ? `Sent as ${number ?? "quote"}` : `Posted as ${number ?? "document"}`;
    }
    if (type === "quote") {
      if (newStatus === "accepted") return "Marked accepted";
      if (newStatus === "declined") return "Marked declined";
      if (newStatus === "closed") return "Converted to an invoice";
      return `Status changed to ${STATUS_LABELS[newStatus ?? ""] ?? newStatus}`;
    }
    if (newStatus === "paid" || newStatus === "partially_paid" || newStatus === "closed") {
      return `${STATUS_LABELS[newStatus]} after a payment or credit`;
    }
    if (newStatus === "open") return "Payment or credit removed; open again";
    return `Status changed from ${oldStatus} to ${newStatus}`;
  }
  if (event.changedColumns.includes("current_entry_id") && field(event.oldData, "current_entry_id")) return "Edited and re-posted";
  if (event.changedColumns.includes("sent_at")) return "Sent";

  const visible = event.changedColumns.filter((c) => !SYSTEM_DOCUMENT_COLUMNS.has(c));
  if (visible.length === 0) return null;
  return `Edited ${visible.map((c) => FIELD_LABELS[c] ?? c.replace(/_/g, " ")).join(", ")}`;
}

// One-line, human description of an audit event, or null when it isn't worth showing.
export function describeEvent(event: AuditEvent): string | null {
  const label = TABLE_LABELS[event.tableName] ?? event.tableName;
  const name =
    field(event.newData, "number") ?? field(event.newData, "name") ?? field(event.oldData, "name") ??
    field(event.newData, "display_name") ?? field(event.newData, "email") ?? "";

  if (event.tableName === "documents") {
    if (event.action === "insert") return "Created as draft";
    if (event.action === "delete") return "Draft deleted";
    return describeDocumentUpdate(event);
  }

  const verb = event.action === "insert" ? "Added" : event.action === "delete" ? "Removed" : "Changed";
  const detail = event.action === "update" && event.changedColumns.length ? ` (${event.changedColumns.join(", ")})` : "";
  return `${verb} ${label}${name ? ` ${name}` : ""}${detail}`;
}
