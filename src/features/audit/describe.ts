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
};

function field(data: unknown, key: string): string | null {
  if (!data || typeof data !== "object") return null;
  const value = (data as Record<string, unknown>)[key];
  return value === null || value === undefined ? null : String(value);
}

// One-line, human description of an audit event.
export function describeEvent(event: AuditEvent): string {
  const label = TABLE_LABELS[event.tableName] ?? event.tableName;
  const name =
    field(event.newData, "number") ?? field(event.newData, "name") ?? field(event.oldData, "name") ?? field(event.newData, "email") ?? "";

  if (event.tableName === "documents" && event.action === "update") {
    const oldStatus = field(event.oldData, "status");
    const newStatus = field(event.newData, "status");
    if (oldStatus !== newStatus) {
      if (newStatus === "posted") return `Posted as ${field(event.newData, "number") ?? "document"}`;
      if (newStatus === "void") {
        const reason = field(event.newData, "void_reason");
        return reason ? `Voided: ${reason}` : "Voided";
      }
      return `Status changed from ${oldStatus} to ${newStatus}`;
    }
    if (event.changedColumns.includes("current_entry_id")) return "Edited and re-posted";
    return `Edited ${event.changedColumns.filter((c) => c !== "total").join(", ") || "lines"}`;
  }
  if (event.tableName === "documents" && event.action === "insert") return "Created as draft";
  if (event.tableName === "documents" && event.action === "delete") return "Draft deleted";

  const verb = event.action === "insert" ? "Added" : event.action === "delete" ? "Removed" : "Changed";
  const detail = event.action === "update" && event.changedColumns.length ? ` (${event.changedColumns.join(", ")})` : "";
  return `${verb} ${label}${name ? ` ${name}` : ""}${detail}`;
}
