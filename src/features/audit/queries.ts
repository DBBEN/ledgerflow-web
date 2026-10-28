import "server-only";
import { createClient } from "@/lib/supabase/server";
import type { Json } from "@/lib/db.types";

export type AuditEvent = {
  id: number;
  tableName: string;
  recordId: string | null;
  action: "insert" | "update" | "delete";
  actorName: string;
  occurredAt: string;
  changedColumns: string[];
  oldData: Json | null;
  newData: Json | null;
};

async function withActorNames(
  rows: {
    id: number;
    table_name: string;
    record_id: string | null;
    action: string;
    actor_id: string | null;
    occurred_at: string;
    changed_columns: string[];
    old_data: Json | null;
    new_data: Json | null;
  }[],
): Promise<AuditEvent[]> {
  const supabase = await createClient();
  const actorIds = [...new Set(rows.map((r) => r.actor_id).filter((id): id is string => !!id))];
  const { data: profiles } = actorIds.length
    ? await supabase.from("profiles").select("id, full_name, email").in("id", actorIds)
    : { data: [] };
  const names = new Map((profiles ?? []).map((p) => [p.id, p.full_name || p.email]));

  return rows.map((r) => ({
    id: r.id,
    tableName: r.table_name,
    recordId: r.record_id,
    action: r.action as AuditEvent["action"],
    actorName: r.actor_id ? (names.get(r.actor_id) ?? "A former member") : "System",
    occurredAt: r.occurred_at,
    changedColumns: r.changed_columns,
    oldData: r.old_data,
    newData: r.new_data,
  }));
}

const COLUMNS = "id, table_name, record_id, action, actor_id, occurred_at, changed_columns, old_data, new_data";

// History of one document (header changes only; line changes are summarized by the header).
export async function getDocumentHistory(organizationId: string, documentId: string) {
  const supabase = await createClient();
  const { data } = await supabase
    .from("audit_log")
    .select(COLUMNS)
    .eq("organization_id", organizationId)
    .eq("table_name", "documents")
    .eq("record_id", documentId)
    .order("occurred_at", { ascending: false })
    .limit(100);
  return withActorNames(data ?? []);
}

export async function listAuditLog(organizationId: string, options: { table?: string; before?: number } = {}) {
  const supabase = await createClient();
  let query = supabase
    .from("audit_log")
    .select(COLUMNS)
    .eq("organization_id", organizationId)
    .order("id", { ascending: false })
    .limit(50);
  if (options.table) query = query.eq("table_name", options.table);
  if (options.before) query = query.lt("id", options.before);
  const { data, error } = await query;
  if (error) throw error;
  return withActorNames(data ?? []);
}
