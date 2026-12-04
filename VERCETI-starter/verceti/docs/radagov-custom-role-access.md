# RADAGOV custom roles and section permissions

## Scope

Build a server-enforced role and permission editor for the RADAGOV administration area.

## Required behavior

- Developer is a protected system identity. Existing `founder` authorization must be preserved as the developer authority until an explicit, verified identity migration is reviewed.
- Main administrator may create, rename, edit, and delete custom roles and assign them to members.
- Custom roles have per-section permissions: `none`, `view`, `edit`, and `manage`.
- Protected system roles cannot be renamed, deleted, assigned by ordinary administrators, or have their authority reduced.
- A user's effective access is checked on the server for every protected page, Server Action, and database operation. Hiding navigation items is not an authorization boundary.
- Role changes are audited with actor, target, before/after values, and timestamp.

## Implementation sequence

1. Inventory every RADAGOV route, Server Action, RPC, and relevant Row Level Security policy. Build a canonical section-key registry from actual routes.
2. Introduce custom-role and role-permission tables plus user-role assignment in a reviewed Supabase migration. Add restrictive RLS and narrowly scoped security-definer RPCs.
3. Preserve the current founder identity as immutable developer authority. Introduce a separately protected main-administrator capability only after the actual trusted account identity is verified; never infer it from a display name or client input.
4. Add a role editor under `/admin/roles` with create, edit, delete, per-section permission matrix, and assignment UI.
5. Enforce permissions in server-side guards and database policies/RPCs. Default-deny unknown sections and missing permissions.
6. Test privilege escalation, self-promotion, protected-role mutation, role deletion with assigned users, and direct requests to restricted routes/actions.

## Security constraints

- No client-supplied role or permission is trusted.
- The service-role key is server-only and is not used to bypass authorization checks on behalf of arbitrary users.
- Role deletion must be blocked while assigned, or require explicit reassignment in the same transaction.
- Developer authority is immutable to the main administrator and all custom roles.
- No production migration or deployment is part of this preparation branch.


## Initial repository and database audit

The current implementation is not ready for a UI-only extension:

- `src/app/admin/page.tsx` gates the whole panel with `current_verceti_role() = founder`.
- `src/app/admin/actions.ts` has a founder-only `requireAdmin()`; sensitive actions use the service-role client for account and profile mutations.
- `requireNewsManager()` separately permits founder, leader, and moderator, so section-level access must preserve this existing workflow rather than flatten all staff checks into one generic admin flag.
- `src/middleware.ts` currently treats founder/admin as maintenance bypass roles; this is a separate capability from access to the admin panel.
- The current database has a `profiles.role` enum and existing RPCs/RLS policies. In particular, `change_member_role` and multiple policies explicitly enforce founder-only behavior. Custom-role support must update these enforcement points transactionally; otherwise the UI and database will disagree.
- Existing role values include legacy `admin`, but a migration explicitly retired that role from staff authorization. It must not be reactivated as the new main-administrator identity.

## Implementation gate

The repository and live schema do not establish a verified main-administrator account separate from the protected founder/developer. A display name or nickname is not sufficient proof of identity. The next implementation step must therefore introduce a secure, founder-controlled designation flow (or receive a verified account UUID through an approved identity-verification process) before enabling main-administrator role-management authority.

No live database schema or user data was changed during this audit. The draft branch remains isolated from production.
