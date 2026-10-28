# 0012. Roles as permission sets per organization

- Status: Accepted
- Date: 2026-10-28

## Decision
- Global `permissions` (keys `<module>.<resource>.<action>`) seeded by migration.
- Per-org `roles` with `role_permissions`. Four system roles are created at onboarding
  (Admin, Accountant, Staff, Read-only); migrations re-sync their permission sets when new
  permissions are added. Custom roles can be added later without a schema change.
- One role per membership.
- Enforcement: RLS helpers and explicit checks inside RPCs. The UI uses the same keys for display only.
- Guard: an organization always keeps at least one active Admin.

## Alternatives considered
- Fixed role enum: no granular permissions, no custom roles later.
