# 0003. One `documents` supertype for all transaction types

- Status: Accepted
- Date: 2026-10-28

## Context
Invoices, bills, credit notes, payments, expenses, journals and (later) inventory adjustments and
assembly orders all need numbering, status, contact, dates, currency, attachments, comments, an
audit timeline, global search, and a link to their downstream effects (journal entries now, stock
movements later). Polymorphic `source_type + source_id` columns can't have foreign keys.

## Decision
- One `documents` table holds the common header for every type, discriminated by the
  `document_type` enum. One `document_lines` table holds lines for every type.
- Downstream effects reference `documents.id` with real FKs: `journal_entries.document_id`,
  `allocations.source/target_document_id`, and later `stock_movements.document_id` /
  `document_line_id`.
- Type-specific columns that don't fit the common header go into 1:1 extension tables
  (`<type>_details`, PK = `document_id`) when they appear. Planned examples: `assembly_orders`,
  `work_orders`.
- The `document_type` enum includes planned types now, so adding inventory doesn't alter it.

## Consequences
- One tax engine, one posting entry point, one list/search query, one attachment model.
- Some columns are null for some types (e.g. `due_date` on payments). Per-type CHECK constraints
  keep them consistent.
- Large table over time: index `(organization_id, document_type, document_date)`; consider hash
  partitioning by `organization_id` much later.

## Alternatives considered
- Table per document type: clearer per table, but duplicates the tax engine, posting, search and
  attachments, and needs polymorphic links for downstream effects.
