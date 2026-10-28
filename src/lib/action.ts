import "server-only";
import { z } from "zod";
import type { ActionResult } from "@/lib/errors";

// Parses Server Action input with the shared Zod schema. Returns field errors in the same
// shape the forms display.
export function parseInput<S extends z.ZodType>(
  schema: S,
  input: unknown,
): { ok: true; data: z.output<S> } | Extract<ActionResult, { ok: false }> {
  const result = schema.safeParse(input);
  if (result.success) return { ok: true, data: result.data };
  const flat = z.flattenError(result.error);
  const fieldErrors = flat.fieldErrors as Record<string, string[]>;
  const first = flat.formErrors[0] ?? Object.values(fieldErrors).flat()[0] ?? "Check the highlighted fields.";
  return { ok: false, error: first, fieldErrors };
}
