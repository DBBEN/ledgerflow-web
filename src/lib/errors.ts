// Result type returned by every Server Action, and mapping of database errors to messages
// people can act on. Error codes are defined in supabase/migrations/*_ledger.sql.

export type ActionResult<T = undefined> =
  | { ok: true; data: T }
  | { ok: false; error: string; fieldErrors?: Record<string, string[]> };

export type DbError = { code?: string; message?: string; details?: string | null } | null | undefined;

const CODE_PREFIX: Record<string, string> = {
  LF001: "This period is locked.",
  LF002: "The entry doesn't balance.",
  LF003: "Posted transactions can't be changed this way.",
  LF004: "That action isn't available for this document's status.",
};

export function messageForDbError(error: DbError): string {
  if (!error) return "Something went wrong.";
  const message = error.message ?? "";
  switch (error.code) {
    case "LF001":
    case "LF002":
    case "LF003":
    case "LF004":
      return message || CODE_PREFIX[error.code];
    case "LF005":
    case "P0001":
      return message || "That isn't valid.";
    case "42501":
      return message.startsWith("Missing permission")
        ? "You don't have permission to do that."
        : "You don't have access to that.";
    case "23505":
      return uniqueViolationMessage(message, error.details ?? "");
    case "23514":
      return "Some values aren't valid.";
    case "23P01":
      return "That period overlaps an existing one.";
    case "PGRST116":
      return "Not found.";
    default:
      return "Something went wrong. Please try again.";
  }
}

function uniqueViolationMessage(message: string, details: string) {
  const text = `${message} ${details}`;
  if (text.includes("organizations_slug_key")) return "That web address is already taken.";
  if (text.includes("accounts_organization_id_code_key")) return "An account with that code already exists.";
  if (text.includes("organization_invitations_pending_idx")) return "There is already a pending invitation for that email.";
  if (text.includes("document_sequences")) return "That numbering setting already exists.";
  if (text.includes("budgets_organization_id_name_key")) return "A budget with that name already exists.";
  return "That already exists.";
}

export function fail(error: DbError): { ok: false; error: string } {
  return { ok: false, error: messageForDbError(error) };
}
