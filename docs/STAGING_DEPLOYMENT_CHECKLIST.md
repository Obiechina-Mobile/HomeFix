# HomeFix staging deployment checklist

**Staging only. No deployment has been run.**

This checklist is a preparation guide, not authorization to change a hosted
database. Do not run a remote migration, migration repair, project creation, or
configuration change until the STOP gate at the end has been satisfied.
Never use the production project reference in a staging command.

## Current staging preparation status

- Supabase CLI `3.2.0` is installed as a local project dev dependency. Use
  `npx supabase`; no global CLI is required.
- The user confirmed that a separate HomeFix Staging project exists and that
  the local app URL matches its project reference.
- The last read-only inspection found local Supabase CLI link metadata pointing
  to Production. Do not run remote commands with that link. No CLI target was
  changed during foundation preparation; independently confirm a Staging link
  before any remote command.
- `supabase/.temp/` is ignored by `.gitignore`; its contents remain uninspected.
- The root `.env` Supabase URL was previously checked against the user-provided
  HomeFix Staging project reference without printing the URL or reading the
  public key. The `admin-web/.env.local` target remains unverified.
- No staging migration ledger or object inventory has been inspected. Applied
  versions and remote object definitions are unknown.
- Migration 7 has a local correction for the observed single-column
  `user_roles(user_id)` key and the legacy signup role trigger.

A local schema-only foundation migration now creates the HomeFix account
tables, role helper, RLS policies, and client grants before the existing
feature migrations. It contains no customer, provider, or admin records and
has not been deployed. Its PGlite test applies it and all fourteen existing
feature migrations in timestamp order against synthetic Supabase platform objects.
This does not establish that the hosted Staging schema or migration ledger
matches.

## 1. Supabase CLI on Windows

The official [Supabase CLI guide](https://supabase.com/docs/guides/local-development/cli/getting-started)
supports npm installation as a project dev dependency. HomeFix has
`supabase@3.2.0` pinned in `package.json` and `package-lock.json`; Node.js
`v24.21.0` satisfies the documented Node.js 20+ requirement. The local
version and help checks passed. Run it with `npx supabase`; do not install it
globally.

## 2. Create a separate staging project

**Dashboard action - not performed:** project creation can use plan quota or
incur charges. Review billing and obtain your own approval before creating one.

1. In Supabase Dashboard, choose the intended organization and create a
   separate project named clearly, such as `HomeFix Staging`.
2. Select the region and plan deliberately. Stop if the cost or plan is
   unclear.
3. Use a new, unique database password. Store it in an approved password
   manager; never send it in chat or commit it.
4. Record the staging project reference and URL. Verify the project name and
   reference in the Dashboard before any CLI linking.
5. Keep the production reference out of staging commands. If a Dashboard or
   CLI target shows the production project, stop immediately.
6. Do not restore an unsanitized production backup or copy customer/provider
   data.

The local foundation migration
`supabase/migrations/20261119150000_homefix_account_foundation.sql` must run
before the fourteen existing feature migrations. It checks for Supabase Auth,
Storage, and Realtime platform prerequisites rather than creating or changing
those platform objects. The migration is local-only until separately reviewed
and explicitly approved for Staging.

## 3. Migration 1 and 2 reconciliation

Do not treat matching object names as proof that a migration was applied.
Compare the complete definitions, not only table names or column lists. The
checks below are for a staging schema or an already approved schema-only
inventory. Do not run SQL against production as part of this procedure.

### Migration 1: provider verification foundation

File: `supabase/migrations/20261120160000_provider_verification_foundation.sql`

- [ ] **Prerequisites:** `auth.users.raw_user_meta_data` is `jsonb`;
      `public.provider_profiles.user_id` is a unique UUID; `public.user_roles`
      has UUID `user_id` and `role`; `storage.buckets` and `storage.objects`
      exist; RLS is enabled on `storage.objects`.
- [ ] **Tables and columns:** compare every column type, nullability, default,
      primary key, foreign key, check, and unique constraint on
      `public.provider_verification_requests` and
      `public.provider_approval_audit`. In particular verify the supported
      document types/statuses, provider/profile/reviewer references, storage
      path ownership check, pending-versus-reviewed state check, and audit
      references/status checks.
- [ ] **Indexes:** the migration declares no separate `CREATE INDEX`
      statements. Confirm the primary-key and `storage_file_path` uniqueness
      indexes implied by its constraints; do not count unrelated indexes as
      equivalent.
- [ ] **Views:** compare the definitions and `security_barrier` option for
      `public.provider_verification_status` and
      `public.admin_provider_verification_queue`. Confirm the former filters
      to the signed-in provider and the latter to an admin.
- [ ] **Function:** compare the full definition of
      `public.admin_decide_provider_verification(uuid, text, text)`, including
      `SECURITY DEFINER`, `search_path = pg_catalog`, admin role check,
      pending-only decision, audit insertion, and return shape. Verify
      `EXECUTE` is granted to `authenticated` and revoked from `PUBLIC`, `anon`,
      and other unintended roles.
- [ ] **Triggers:** this migration defines no table trigger. Confirm there is
      no unrelated trigger being counted as one of its effects.
- [ ] **RLS and policies:** both tables must have RLS enabled. Compare policy
      command, role, permissiveness, and full `USING`/`WITH CHECK` expressions:
      `provider_verification_requests_read_admin`,
      `provider_verification_requests_insert_own_pending`, and
      `provider_approval_audit_read_admin`.
- [ ] **Grants:** compare table/view grants and revokes exactly. Providers may
      submit only the intended request columns; audit reads and admin views
      must remain role-gated.
- [ ] **Storage:** compare `homefix-provider-verification-documents` bucket ID
      and name, `public = false`, MIME types `image/jpeg`, `image/png`,
      `application/pdf`, and 10 MiB size limit. Verify the upload-own-folder
      and admin-read permissive policies and all restrictive anonymous and
      authenticated select/insert/update/delete fences. Confirm customers and
      providers cannot read verification files and authenticated update/delete
      is denied.
- [ ] **Other effects:** this migration adds no Realtime membership. Confirm no
      extra tables, policies, triggers, or grants are being assumed as part of
      this migration.

### Migration 2: customer address persistence

File: `supabase/migrations/20261121203000_customer_address_persistence.sql`

- [ ] **Table and columns:** compare `public.customer_addresses`: UUID `id`,
      UUID `customer_id` referencing `auth.users(id)` with `ON DELETE CASCADE`,
      `label`, `address`, `is_default` default false, and timestamp defaults.
      Verify exact label/address length checks and primary key.
- [ ] **Indexes:** compare `customer_addresses_customer_created_idx` on
      `(customer_id, created_at DESC)` and the partial unique
      `customer_addresses_one_default_per_customer_idx` on `customer_id`
      where `is_default` is true.
- [ ] **Function and trigger:** compare
      `set_customer_address_updated_at()` and its
      `customer_addresses_set_updated_at` BEFORE UPDATE trigger. Verify the
      function's `search_path = pg_catalog` and that it is not directly
      executable by API roles.
- [ ] **RLS and policies:** RLS must be enabled. Compare the exact five
      policies: `customer_addresses_read_own`,
      `customer_addresses_read_admin`, `customer_addresses_insert_own`,
      `customer_addresses_update_own`, and
      `customer_addresses_delete_own`. Verify customer ownership and role
      conditions and admin read-only access.
- [ ] **Grants:** compare revokes and column-scoped grants. Authenticated users
      receive SELECT/DELETE, INSERT only on
      `(customer_id, label, address, is_default)`, and UPDATE only on
      `(label, address)`. Verify `set_customer_default_address(uuid)` is a
      `SECURITY DEFINER` function with `search_path = pg_catalog`, checks the
      customer role and ownership, locks per customer, and has EXECUTE only
      for `authenticated`.
- [ ] **Other effects:** this migration adds no Storage object or Realtime
      membership.

### Decision rule for migrations 1 and 2

1. Check the migration ledger with `supabase migration list --remote` only
   after the CLI is linked to the confirmed staging reference. This reads the
   ledger; it does not prove that the schema matches a migration.
2. Complete every applicable checklist item against the staging schema.
   Compare function definitions and policy expressions, not just names.
3. If any effect differs or cannot be verified, **do not** mark the migration
   applied and **do not** rerun it over existing objects. Stop for a reviewed
   forward-only reconciliation plan.
4. Only after every item matches exactly may you record that migration as
   applied in the **staging migration ledger**. `migration repair` changes that
   remote ledger even though it does not run the migration SQL. It is a
   staging database change and is behind the approval gate below.

## 4. Staging-only migration plan

The chain is timestamp ordered. Current dispositions are based on the
read-only audit; none of these statuses proves migration history.

| # | Migration | Staging plan |
|---|---|---|
| 1 | `20261120160000_provider_verification_foundation.sql` | Reconcile every effect above. If exact, record as applied in staging; otherwise stop and resolve the schema difference. |
| 2 | `20261121203000_customer_address_persistence.sql` | Reconcile every effect above. If exact, record as applied in staging; otherwise stop and resolve the schema difference. |
| 3 | `20261122134000_bookings_database_foundation.sql` | Apply after the account foundation and migration 2 are verified. It creates booking storage, ownership/admin RLS, status/eligibility triggers, and booking RPCs. |
| 4 | `20261122143200_provider_role_permissions_lockdown.sql` | Apply after 3. It validates existing provider/role policies and tightens write grants; its postflight must pass. |
| 5 | `20261122163000_booking_runtime_support.sql` | Apply after 3-4. Adds booking request idempotency, provider booking access, and booking Realtime membership. |
| 6 | `20261122180000_messaging_media_notifications_publication.sql` | Apply after 5. Adds conversations, messages, portfolio, notifications, media bucket/policies, RPCs/triggers, and Realtime memberships. |
| 7 | `20261122190000_production_readiness_reconciliation.sql` | Apply after 6 using the corrected local file. It reconciles explicit customer/provider signup roles, backfills missing role/profile rows without overwriting existing roles, and adds Realtime memberships. |
| 8 | `20261122200000_marketplace_catalog_feedback.sql` | Apply after 7. Adds service categories/prices, reviews, complaints, role-protected RPCs, and analytics. |
| 9 | `20261122210000_customer_provider_favorites.sql` | Apply after 8. Adds favorites and Realtime membership. |
| 10 | `20261123010000_marketplace_catalog_integrity.sql` | Apply after 9. Rejects nonexistent or inactive booking categories, restricts customer-visible prices to active categories currently selected by published providers, and removes the category-removal trigger that deleted provider service-price rows. |
| 11 | `20261123120000_provider_catalog_only.sql` | Apply after 10 only after its schema and policy preflight is reviewed. It validates existing catalog definitions and preserves compatible policies without deleting unknown policies. |
| 12 | `20261123190000_conversation_message_attachments.sql` | Apply after 11. Adds private conversation image storage, participant-scoped upload/read/delete policies, attachment metadata, and the validated attachment-send RPC. |
| 13 | `20261123200000_booking_service_selection.sql` | Apply after 12. Adds provider-service and quoted-price snapshots to bookings, server-side service ownership validation, and provider booking reads that include the quote. |
| 14 | `20261123200100_customer_profile_media.sql` | Apply after 13. Adds a private customer profile image bucket, owner-only Storage policies with restrictive access fences, and the `profiles.avatar_url` update grant under existing customer RLS. |

The expected schema-only baseline, migration ledger, and full set of staging
preflights must be reconciled before the chain is pushed.

## 5. Migration 7 safety review

The prior read-only Production inspection observed a single-column
`user_roles(user_id)` key. That observation does not verify a separate staging
baseline. The corrected local migration uses `ON CONFLICT (user_id)`; confirm
the same primary/unique key exists in staging before applying it.

- New signup metadata is accepted only for explicit `customer` or `provider`
  role creation. `admin` metadata returns without assigning a role; unknown or
  missing account types fall through without a role.
- The migration drops the observed legacy
  `on_auth_user_created_assign_role` trigger before installing the corrected
  trigger, preventing its non-provider-to-customer fallback from continuing.
- Backfill inserts a role only when no role row exists. Its conflict action is
  `DO NOTHING`; existing role rows are not updated. Profile rows are inserted
  with `ON CONFLICT DO NOTHING`, so existing profiles are not overwritten.
- The migration does not grant admin privileges. Admin-role assignment must
  remain a separate, controlled operation.
- The fixture baseline now has `PRIMARY KEY (user_id)` and models the legacy
  trigger. Its auth reconciliation regression test checks explicit
  customer/provider roles, no metadata-based admin or unknown role, and
  preservation of an existing admin role.

Do not apply a different/stale copy of migration 7.

## 6. Command groups

Run commands from the repository root:

```powershell
Set-Location 'C:\Users\dell\Desktop\homefix\HomeFix'
```

### Local checks - no remote connection

```powershell
npx supabase --version
npx supabase migration repair --help
npm.cmd run test:bookings-db
```

The help command is local and does not connect to Supabase. Confirm the
installed CLI's supported flags before any later remote command. The project
fixture test is local and does not connect to Supabase. The current CLI link
targets Production, so do not run remote commands until a separate staging
target has been confirmed and linked.

### Local CLI sign-in and link setup

Only after you have independently confirmed the staging reference:

```powershell
npx supabase login
npx supabase link <STAGING_PROJECT_REF>
```

Login stores CLI credentials locally; never paste tokens into chat or
environment examples. Linking selects a remote target for later commands. It
does not apply migrations, but it does contact the Supabase platform.

### Read-only remote verification - staging only

After confirming the Dashboard project name and reference match:

```powershell
npx supabase projects list
npx supabase migration list --remote
npx supabase db push --dry-run --remote
```

`projects list` and `migration list` inspect project/ledger state.
`db push --dry-run --remote` previews pending migrations without applying them.
Check every printed target and pending migration. The dry run must not include
migrations 1 or 2 if they have been verified and repaired as applied.
If either appears, do not push; return to reconciliation.

### Remote changes - staging only, not authorized by this checklist

The following commands change the linked remote staging database. Do not run
them until the STOP gate is satisfied.

If and only if migration 1's complete effects match the staging schema:

```powershell
npx supabase migration repair 20261120160000 --status applied --remote
```

If and only if migration 2's complete effects also match:

```powershell
npx supabase migration repair 20261121203000 --status applied --remote
```

Each repair changes only the staging migration ledger; it does not apply the
migration SQL. Verify the ledger again after each repair.

After repair decisions are complete and the dry run lists only the approved
pending sequence, the following applies **all pending migration files** in
order, not just one:

```powershell
npx supabase db push --remote
```

Never use `npx supabase db reset --remote`; it destroys the linked remote database.
Do not manually execute migration SQL out of order.

## 7. STOP - confirmation required before any staging database change

**Stop here. No migration or migration-repair command has been run.**

Before any remote database mutation, confirm all of the following:

- [ ] The staging project exists, and you approve any plan/charge associated
      with creating it.
- [ ] You provide/confirm the exact **staging** project reference and
      Dashboard project name. Do not send passwords, tokens, or service keys.
- [ ] The project has a reviewed, sanitized baseline with the prerequisites
      required by all fifteen local migrations, including the account foundation.
- [ ] The migration 1 and 2 reconciliation checklists pass, or a reviewed
      forward-only reconciliation plan is ready.
- [ ] You explicitly approve the first staging database change. That may be a
      `migration repair` ledger entry for migration 1/2, or applying the first
      genuinely pending migration after the dry-run review.
- [ ] You approve the exact dry-run pending migration list before
      `npx supabase db push --remote`, which applies every pending migration in
      sequence.

Until then, do not run `migration repair`, `db push`, `db reset --remote`, or
any Dashboard SQL/editor command that changes schema, data, permissions,
Storage, or Realtime.

## 8. Failure recovery and post-deployment checks

- Take/confirm a staging-only restore point before the first change. Do not
  copy or alter production data to recover staging.
- Each migration is wrapped in a transaction. If a migration fails, stop and
  inspect the error and staging ledger; do not mark it applied or blindly
  rerun it. Earlier successful migrations may already be applied.
- Fix schema drift with a reviewed forward-only migration. Do not edit an
  already-applied migration and do not use `db reset --remote` as a rollback.
- If staging cannot be safely reconciled, stop. A rebuild from an approved
  sanitized baseline requires a separate explicit decision; it is not part of
  this checklist.
- After successful staging migration, verify both private Storage buckets,
  exact policies, all required Realtime memberships, RLS/grants, Auth
  redirects, and Edge Function authorization. Then complete the staging smoke
  tests in [DEPLOYMENT.md](./DEPLOYMENT.md).
