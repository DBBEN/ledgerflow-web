# 0010. Inventory costing method (planned, Phase 7+)

- Status: Accepted as design — nothing is built
- Date: 2026-10-28

## Context
Inventory, assemblies and manufacturing come later, but the core must not need restructuring.

## Decision
- Stock is an append-only `stock_movements` ledger (signed quantity in base UoM, unit and total cost,
  source `document_id` + `document_line_id`, optional lot/serial). On-hand and valuation are derived.
- Costing method per organization in `inventory_settings.costing_method`:
  - **Weighted average (default):** moving average recomputed per item and warehouse on each inbound.
  - **FIFO (option):** inbound movements create `cost_layers`; outbound movements consume them via
    `cost_layer_consumptions`.
- Changing method after any movement exists is blocked (it would need a revaluation document).
- Backdated movements trigger an async recost of later outbound movements and adjusting
  COGS/Inventory entries, never on or before the lock date.
- Posting rules are in ARCHITECTURE.md §8.4.

## Consequences
- Sales/purchase document tables stay unchanged; their posting functions gain an inventory branch.

## Alternatives considered
- Periodic inventory (count at period end): simpler, but no per-sale COGS and poor BOM support.
- Standard costing: deferred; could be added later as a third method with variance accounts.
