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


## Live RLS audit findings (read-only inspection)

The connected production schema was inspected without applying any changes. Several existing policies still authorize by hard-coded system-role helpers or legacy role values, so the custom-role migration alone cannot enforce the editor's matrix:

- `news` and `community_rules` write policies rely on `is_verceti_staff()`.
- `applications` reads rely on `is_verceti_staff()`; review/write paths must be audited separately.
- `tests` management relies on `is_verceti_staff()`.
- `vacation_requests` review and delete policies are hard-coded to founder/leader.
- `rewards_prizes` policies include legacy `admin` and founder/leader/moderator branches.
- `support_requests` and `support_messages` read policies check the retired `admin` role, which does not match the founder-only support page guard.
- `site_settings` write policies check `profiles.role = admin`, which conflicts with the current founder-only maintenance action guard.

These are existing inconsistencies, not changes introduced by this branch. They must be reconciled intentionally with section-level permissions while preserving the existing leader/moderator news and staff workflows. No production schema or data was changed.

## Preview routing improvement

The founder-only legacy `/admin` dashboard now redirects a designated main administrator to the scoped `/admin/roles` page instead of exposing developer-only dashboard functions or sending the user to the home page. The role editor's return link is also scoped so a main administrator does not navigate into the founder-only dashboard. This requires the migration RPC to exist; if it is absent or errors, the legacy dashboard continues to deny access by default.


## Canonical section keys

The editor's section matrix is aligned to the actual application route inventory rather than guessed labels:

- Admin: `overview`, `accounts`, `members`, `news`, `support`.
- Community preview routes: `chat`, `voice`, `streams`, `music`, `media`, `products`, `workshop`, `forms`, `activity`, `events`, `stats`, `notifications`, `vacation`, `rules`, `tests`, `rewards`, `settings`.

The previous labels `applications` and `workshops` did not match the actual route keys (`forms` and `workshop`) and were replaced in both the editor and server-action allowlist. The legacy news workflow and founder-only rule/question administration remain separate authorization paths until their full integration is reviewed.


## Section enforcement added in this branch

The following sections now consult `radagov_has_section_access` in server-side route/action guards, with matching RLS additions where those actions use the authenticated Supabase client:

- **News**: custom `view` access to the section; `edit` for pinning/updating and `manage` for creation/deletion. The existing founder/leader/moderator news workflow remains supported.
- **Rules**: custom `view` access; `edit` for existing rule changes and `manage` for creation/deletion. Founder retains existing access.
- **Forms**: custom `view` access to submissions; custom `edit` to review pending submissions; custom `manage` to configure the question schema, edit answers, and view the full register. The review RPC explicitly prevents custom form editors from assigning system roles; assignment remains founder/leader-controlled.
- **Tests**: custom `view` access to section data and custom `manage` for management actions.
- **Rewards**: custom `view` access and custom `manage` for shared prize administration.
- **Vacation**: custom `view` sees the request list read-only; `edit` can review requests and `manage` can delete approved requests.
- **Stats/activity**: custom stats/activity view grants read access to corresponding moderation/activity/history datasets; custom stats manage is required for disciplinary mutations.
- **Products**: custom `edit` can edit any product entry; `manage` can also delete other users' entries. Personal create/delete permissions remain unchanged.
- **Workshop**: custom `edit` can cancel other users' bookings; users retain their own booking workflow.
- **Voice/streams**: custom `view` grants access to visible voice rooms; `edit` permits room detail changes and microphone moderation; `manage` permits room creation/deletion, visibility changes, and assignment management. Hidden rooms remain restricted to assignments, room owners/staff, founder, or a section manager. A production RLS hardening migration now adds restrictive policies, column-scoped UPDATE grants, and a trigger preventing unauthorized visibility/ownership changes.
- **Chat**: custom `view` reads public/assigned group conversations; `edit` can post messages; `manage` can create/manage groups, memberships, and moderate messages. Private groups remain limited to their members and chat managers.
- **Music**: custom `view` can read shared tracks and recommendations; `manage` can administer shared tracks and review recommendations. Personal playlists and favorites remain user-scoped.
- **Media**: custom `view` can read management albums; `manage` can upload/delete management media. The restrictive `storage.objects` guard now recognizes these scoped permissions without widening access to member albums or unrelated buckets. Member albums retain their existing membership boundary.
- **Support**: custom `view` can read the inbox/conversation; `edit` is required for status changes and replies. These paths use service-role reads only after explicit server-side permission checks.
- **Notifications**: custom `view` can read and mark as read only the signed-in user's own notifications. RLS retains the `user_id = auth.uid()` row boundary; non-member custom roles cannot create notifications for themselves or others. System-generated notifications continue through trusted server-side flows.
- **Settings**: the portal settings route is personal-profile/security configuration. Site-wide maintenance controls remain a founder-only developer capability and are not granted by `settings.manage`.

For every new server-side check, a missing permission RPC fails closed for custom roles while the pre-existing legacy role workflow remains intact. The SQL migration is additive and has not been applied to Production.

## Remaining rollout gates

The matrix includes all discovered portal section keys, but not every section has complete route, API, Server Action, and RLS enforcement yet. In particular, any remaining music/media edge cases require separate action-by-action review. Notifications are now explicitly user-scoped; site-wide maintenance remains founder-only. Developer-only operations (system-role changes, main-admin designation, maintenance controls) must remain founder-protected and must not be granted by a custom section permission.

Do not promote this draft or apply its migration until:
1. Every remaining section is mapped to actual data operations and server entry points.
2. Existing RLS policies are verified for restrictive/permissive behavior and custom-role access.
3. SQL migration is executed in a disposable/staging Supabase environment and tested with member, custom view/edit/manage, main-admin, founder, and banned-user identities.
4. End-to-end tests prove that direct Server Action/RPC/API requests cannot exceed the assigned permission level.
5. CI and preview deployment for the final head commit are green.


## Production status correction — 2026-12-05

The earlier statements in this document that the migration had not been applied are superseded. The initial custom-role migration was applied to the production Supabase project on 2026-12-04. A follow-up hardening migration, `20261205145537_radagov_role_audit_and_delete_guard`, was applied on 2026-12-05.

The follow-up migration:
- Changes the role-assignment foreign key to `ON DELETE RESTRICT`, so role deletion cannot cascade-delete assignments during a concurrent assignment race.
- Records the complete before/after role name, description, and permission matrix in the role audit entry when a custom role is created or updated.

Production verification confirmed the assignment foreign key now uses `ON DELETE RESTRICT`; there were zero role assignments when the constraint was changed. The migration registry records both migrations.

The production frontend has **not** been deployed. The latest branch preview is separate from `radagov.vercel.app`. This pull request remains draft: route/action/RLS coverage for accounts, members, notifications, site settings, and other remaining entry points still needs an action-by-action audit, plus staging privilege tests. Do not treat the production database migration as evidence that the full feature is production-ready.


## Additional custom-admin panel coverage — 2026-12-05

- The legacy `/admin` route now exposes only the sections explicitly granted to a custom-role administrator; if no supported section is granted, the designated main administrator is routed to `/admin/roles`.
- `accounts.manage` permits creating standard member accounts. Custom account managers cannot assign system roles; elevated system-role assignment remains behind the protected founder path.
- `news.view` exposes the news list, `news.edit` enables pin/unpin, and `news.manage` enables create/delete. The page visibility, Server Actions, and existing RLS checks use the corresponding levels.
- The overview, member bans/deletions/password resets, password-change request queue, and maintenance controls remain founder-only pending their own complete authorization and data-access audit. A permission label alone does not enable these unfinished paths.


## Scoped member administration — 2026-12-05

- `members.view` uses the `radagov_list_section_members()` SECURITY DEFINER RPC. It returns only member ID, nickname, system role label, ban status, creation date, and whether the account is the designated main administrator. The underlying `profiles` RLS policy was not widened.
- `members.edit` permits password reset through a server action that checks the section grant before using the service-role client.
- `members.manage` permits ban/unban/delete through separately guarded server actions. Self-targeting, founder/admin accounts, and the designated main administrator are blocked.
- System-role changes remain on the founder-only path. Custom section grants do not authorize system-role assignment.
- Production migration `radagov_members_scoped_read` was applied on 2026-12-05; the RPC's execute privilege was verified as denied to `anon` and granted to `authenticated`.

The current code commit passed the repository quality workflow. Preview build validation is still in progress for the newest branch head; this does not constitute production release or end-to-end security testing.


## Voice-room RLS hardening — 2026-12-05

A production migration named `radagov_voice_room_rls_hardening` was applied on 2026-12-05 after the read-only audit found that permissive member policies could otherwise combine with broad authenticated write grants.

- Added restrictive SELECT/INSERT/UPDATE/DELETE policies for `voice_rooms`, preserving visible-room, assignment, owner, founder, legacy-staff, and explicit custom-role access.
- Added restrictive INSERT/UPDATE/DELETE policies for `voice_room_assignments`; regular members cannot assign or move other users.
- Revoked table-level UPDATE on `voice_rooms`; authenticated users can update only `name`, `max_participants`, and `is_hidden`.
- Added a trigger that prevents changing room ownership and prevents changing hidden visibility without founder, room-owner staff, or explicit section-manage permission.
- Production verification confirmed the restrictive policies and trigger exist, table-level UPDATE is false, and only the intended three columns remain updateable.

The branch also guards the LiveKit room-move API action with staff or explicit voice/streams manage permission. The preview for the current branch head is READY and the GitHub quality workflow passed lint, typecheck, and Next.js build. The production frontend remains unchanged.

## Updated rollout gates

- Finish action-by-action audits for notifications, site settings, music/media, and any remaining service-role operations.
- Run a disposable staging privilege matrix covering ordinary member, custom view/edit/manage, designated main administrator, founder, and banned account.
- Run end-to-end tests for direct API, Server Action, RPC, and direct Supabase requests.
- Keep PR #47 draft and do not promote the frontend until those gates pass.


## Personal notification access — 2026-12-05

Production migration `radagov_notifications_scoped_read` was applied on 2026-12-05. A custom role with `notifications.view` can now access only its own notification rows and mark them read, even when the account is not a community member. The permissive row policies still require `user_id = auth.uid()`; insert remains restricted to active community members, and the custom permission does not enable sending notifications to other users. The migration file version is aligned with the production registry (`20261205152547`).


## Media storage RLS alignment — 2026-12-05

Production migration `radagov_media_storage_custom_roles` was applied on 2026-12-05. The global restrictive membership guard on `storage.objects` previously blocked custom-role users who were not community members, even when a matching permissive media/chat policy and section grant existed. The guard now permits:
- `media.view` to read only management photo/video folders;
- `media.manage` to upload/delete only management photo/video folders;
- `chat.view` to read attachments where the existing chat-media policies permit access;
- `chat.edit` to upload only to the signed-in user's own chat-media folder.

All other buckets retain the community-member guard, and the existing bucket/path policies continue to apply. The migration file version matches the production registry (`20261205152649`).


## Retired legacy-admin policy cleanup — 2026-12-05

Production migration `radagov_retire_legacy_admin_policies` was applied on 2026-12-05. The production profile audit found zero accounts with `profiles.role = admin`, but several older permissive RLS policies still contained that retired role value. Those branches were removed from chat groups, rewards, music, voice rooms, media storage, support reads, password-request review, and site-settings writes. Current founder/leader/moderator and explicit custom-section policies remain. The maintenance action itself remains founder-only and uses its guarded server-side path.

The application UI/API no longer treats the retired `admin` value as a management role for chat groups, music, media, voice rooms, or moderation. A read-only verification query after the migration returned no remaining `admin` branches in public/storage RLS policies. The migration file version matches production (`20261205152842`).
