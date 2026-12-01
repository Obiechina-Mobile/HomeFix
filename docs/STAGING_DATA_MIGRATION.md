# HomeFix source-to-staging migration

This runbook uses the Supabase Dashboard for source and destination SQL. It does
not connect to either database from this workspace, and the included scripts
have not been run against either project.

## Confirmed starting state

| Table | Source | Staging |
| --- | ---: | ---: |
| `auth.users` | 4 | 1 |
| `public.profiles` | 4 | 0 |
| `public.user_roles` | 4 | 1 |
| `public.provider_profiles` | 1 | 0 |
| `public.customer_addresses` | 2 | 0 |
| `public.provider_verification_requests` | 1 | 0 |
| `public.provider_approval_audit` | 1 | 0 |

The staging role is already present. Do not delete, update, or upsert it. Before
importing Auth users, compare source user IDs with staging IDs. A UUID collision
cannot represent two different accounts. If the existing staging admin's ID
matches a source account, preserve the staging account and stop to confirm
whether it is the same account; never replace its credentials or role.

## 1. Inspect Staging before changing schema

Open **Staging > SQL Editor** and run the read-only preflight and migration
history queries in [`staging-data-migration.sql`](../supabase/migration-tools/staging-data-migration.sql).
Confirm the admin role ID, applied migration versions, table presence, and
installed foreign-key definitions. The source and staging SQL Editor sessions
are separate; SQL cannot join the two projects.

The first local migration explicitly fails when any account-foundation object
already exists. Since staging already has a `user_roles` row, do not blindly
paste all 15 migrations. Compare `supabase_migrations.schema_migrations` with
the local files. Apply only migrations that are not recorded and whose own
preflight succeeds. If the history is missing or disagrees with the live
objects, stop and reconcile the schema first rather than replaying a migration.
Apply required files individually, in this exact timestamp order:

1. `20261119150000_homefix_account_foundation.sql`
2. `20261120160000_provider_verification_foundation.sql`
3. `20261121203000_customer_address_persistence.sql`
4. `20261122134000_bookings_database_foundation.sql`
5. `20261122143200_provider_role_permissions_lockdown.sql`
6. `20261122163000_booking_runtime_support.sql`
7. `20261122180000_messaging_media_notifications_publication.sql`
8. `20261122190000_production_readiness_reconciliation.sql`
9. `20261122200000_marketplace_catalog_feedback.sql`
10. `20261122210000_customer_provider_favorites.sql`
11. `20261123010000_marketplace_catalog_integrity.sql`
12. `20261123120000_provider_catalog_only.sql`
13. `20261123190000_conversation_message_attachments.sql`
14. `20261123200000_booking_service_selection.sql`
15. `20261123200100_customer_profile_media.sql`

The migration files are under [`supabase/migrations/`](../supabase/migrations/).
Do not treat this list as approval to replay already-applied migrations.

## 2. Establish what source data exists

In the **source** SQL Editor, run the source-side count query from
[`staging-data-migration.sql`](../supabase/migration-tools/staging-data-migration.sql).
It counts all tables used by the 15 migrations without returning row contents.
The seven counts above are confirmed; check the remaining tables too. The
seeded `service_categories` lookup table is expected to contain rows: compare
its IDs with Staging and reconcile intentional customizations separately. If
any other application table is non-empty, pause before transfer and include
its rows and foreign-key dependencies in the plan.

Run the identity-provider summary query there as well. If the four accounts
have only email/password identities, the Auth importer below can preserve their
IDs and password hashes. OAuth/SAML/other provider identities require a
separate reauthentication/linking plan.

## 3. Move Auth users without replacing Staging's admin

The Dashboard's **Authentication > Users** UI can create/invite users, but it
does not offer an import that sets both a chosen user UUID and existing
password hash. Do not insert directly into `auth.users` or `auth.identities`
from SQL. The supported non-database route is the server-side Supabase Auth
Admin API: `createUser` accepts an explicit `id` and `password_hash`. The
included [`import-staging-auth-users.mjs`](../scripts/import-staging-auth-users.mjs)
uses that API against the hard-coded Staging project only, preflights duplicate
IDs/emails/phones, and fails rather than overwriting an account.

1. In the **source** SQL Editor, run the Auth export query. Export only the
   four rows as CSV. It includes email/phone and the password hash, so keep the
   file local, encrypted/private, and out of chat, issue trackers, cloud
   notebooks, and source control. Never share it with us.
2. Copy the CSV to a private local path and name it `source-auth-users.csv`.
   Do not add it to the repository.
3. In a trusted local shell, set `STAGING_SUPABASE_URL` to
   `https://igcsfnbotuthkklxlqeu.supabase.co` and
   `STAGING_SUPABASE_SECRET_KEY` from the Staging Dashboard's project API
   settings. Keep the key only in the shell's protected environment; do not
   put it in a command, file, or chat. The script verifies the URL's exact
   project reference before it can call Auth.
4. From the `HomeFix` project directory, run:
   `node scripts/import-staging-auth-users.mjs C:\private\source-auth-users.csv`
5. The script reports counts only. Stop on any collision or API error; do not
   resolve it by deleting the Staging admin. This Auth API step is not a remote
   database/backup CLI operation.

The Auth API preserves supplied user UUIDs and supported password hashes;
users do not need to be told their old passwords. It does not migrate active
sessions, MFA factors, or arbitrary external-provider identity records. Users
may need to sign in again. Password hashes that are empty or use an unsupported
format will not preserve password login; those accounts need the normal
password-reset flow. The API also does not preserve original Auth timestamps.

If a source ID or email belongs to Staging's existing admin, the importer
refuses the whole run before creating accounts. Resolve that identity conflict
without changing the Staging account before proceeding. There is no safe way
to preserve two different accounts under the same UUID.

## 4. Transfer public application rows

After Auth users are present, run the six source-side SQL export blocks in
[`staging-data-migration.sql`](../supabase/migration-tools/staging-data-migration.sql).
Each returns SQL `INSERT` statements built with PostgreSQL-safe literal
quoting. Copy the results locally and execute them in the **Staging** SQL
Editor, in the order shown there, inside one transaction if the editor accepts
the generated statement batch.

The statements:

- only update a conflicting `public.user_roles` row when its current role is
  not `admin`, preserving the Staging admin role;
- upsert `profiles` and `provider_profiles` because the Auth signup trigger
  may have created minimal rows for imported users;
- insert addresses, verification requests, and audit rows without replacing
  existing primary-key rows.

The exports necessarily contain names, phone numbers, street addresses,
verification document paths, and possibly review notes. They are generated
only in the owner's Dashboard and are not needed in this chat. Keep them in
the same private local workspace as the Auth CSV and delete them securely when
the migration is verified.

Do not transfer seeded `service_categories` with this set. Migrations 9 and
12 seed/reconcile that catalog. Verify that every provider category ID from
the source exists in Staging before importing a provider profile.

## 5. Storage and other non-SQL data

The public SQL rows do not contain the actual file bytes. HomeFix uses these
private buckets:

- `homefix-provider-verification-documents` (identity documents; highly
  sensitive)
- `homefix-provider-media`
- `homefix-message-media`
- `homefix-customer-profile-media`

Use the source and Staging **Storage** Dashboard to download and upload needed
objects, preserving the exact object path. Upload files through Storage, not
by inserting rows into `storage.objects`. A SQL/metadata export alone cannot
copy the objects. The migration defines bucket metadata and policies; it does
not move stored bytes. Recheck that profile media paths still resolve after
upload. The app stores paths for customer/provider profile images and generates
short-lived signed URLs at runtime; if an exported field instead contains an
absolute source-project URL, replace it with the destination path or URL. If
the source count query finds any conversations, messages, portfolio rows, or
attachments, transfer their metadata in FK order and their Storage files
separately; do not assume those tables are empty.

## 6. Verify before app testing

Run the post-migration checks in
[`staging-data-migration.sql`](../supabase/migration-tools/staging-data-migration.sql)
against Staging. Expected minimums, assuming no Auth ID collision and no
additional Staging changes, are 5 Auth users and 5 role rows (the existing
admin plus the four source roles), 4 profiles, 1 provider profile, 2 addresses,
1 verification request, and 1 audit row. The verification insert trigger may
also create a Staging notification; that is expected. Check all foreign-key
orphan counts are zero and confirm the existing admin role still has its
original UUID.

Finally sign in to Staging with the existing admin, test one migrated customer
and provider account, verify private files as their intended users, and only
then point a staging build at the destination project.

## Relationships and app dependencies

The FK edges below determine the data load order. `NO ACTION` is PostgreSQL's
default where the migration declares no delete action.

| Child column | Referenced column | Delete/update behavior |
| --- | --- | --- |
| `user_roles.user_id` | `auth.users.id` | Delete cascades |
| `profiles.id` | `auth.users.id` | Delete cascades |
| `provider_profiles.user_id` | `auth.users.id` | Delete cascades |
| `customer_addresses.customer_id` | `auth.users.id` | Delete cascades |
| `provider_verification_requests.provider_user_id` | `auth.users.id` and `provider_profiles.user_id` | No action |
| `provider_verification_requests.reviewer_user_id` | `auth.users.id` | No action |
| `provider_approval_audit.request_id` | `provider_verification_requests.id` | No action |
| `provider_approval_audit.provider_user_id`, `admin_user_id` | `auth.users.id` | No action |
| `bookings.customer_id` | `auth.users.id` | Delete cascades |
| `bookings.provider_id` | `provider_profiles.user_id` | Delete restricted |
| `bookings.provider_service_id` (migration 14) | `provider_services.id` | Delete sets null |
| `provider_services.provider_id` | `provider_profiles.user_id` | Delete cascades |
| `provider_services.category_id` | `service_categories.id` | Update cascades; delete restricted |
| `provider_reviews.customer_id`, `provider_id`, `booking_id` | `auth.users.id`, `provider_profiles.user_id`, `bookings.id` | Delete cascades |
| `customer_complaints.customer_id`, `provider_id`, `booking_id` | `auth.users.id`, `provider_profiles.user_id`, `bookings.id` | Delete cascades |
| `customer_provider_favorites.customer_id`, `provider_id` | `auth.users.id`, `provider_profiles.user_id` | Delete cascades |
| `conversations.customer_id`, `provider_id` | `auth.users.id`, `provider_profiles.user_id` | Delete cascades |
| `conversations.booking_id` | `bookings.id` | Delete sets null |
| `conversation_messages.conversation_id` | `conversations.id` | Delete cascades |
| `conversation_messages.sender_id` | `auth.users.id` | Delete cascades |
| `provider_portfolio_projects.provider_id` | `provider_profiles.user_id` | Delete cascades |
| `provider_portfolio_media.project_id` | `provider_portfolio_projects.id` | Delete cascades |
| `notifications.user_id` | `auth.users.id` | Delete cascades |
| `notifications.booking_id`, `conversation_id` | `bookings.id`, `conversations.id` | Delete sets null |

Load parents before children: Auth users; roles/profiles/provider profiles;
service categories and provider services; addresses and verification requests;
bookings; approval audit, reviews, complaints, and favorites; conversations;
messages; portfolio projects then media; notifications. Migration-seeded
categories are a pre-existing parent and should be reconciled, not blindly
re-imported. Storage bytes and the paths referenced from verification,
portfolio, profile, and message records are separate from these SQL FKs.
`user_roles.user_id` is also its primary key (one role per account). Booking
`category_id`, provider `category_ids`, and Storage path columns are not
foreign keys; validate their references/paths separately.

Application consumers include customer account/address/profile flows in
[`CustomerDemoProvider.tsx`](../src/features/customer/CustomerDemoProvider.tsx),
provider/verification/media flows in
[`ProviderDemoProvider.tsx`](../src/features/provider/ProviderDemoProvider.tsx)
and [`providerMediaService.ts`](../src/features/provider/providerMediaService.ts),
booking/catalog/messaging/notification services in `src/features/`, and the
admin account, verification, booking, and overview screens in `admin-web/src/`.

## Supabase references

- [Managing Auth users](https://supabase.com/docs/guides/auth/managing-user-data)
- [Auth Admin createUser](https://supabase.com/docs/reference/javascript/auth-admin-createuser)
- [Auth Admin API types (`id` and `password_hash`)](https://github.com/supabase/auth-js/blob/master/src/lib/types.ts)
- [Migrating within Supabase](https://supabase.com/docs/guides/platform/migrating-within-supabase)
- [Storage migration guidance](https://supabase.com/docs/guides/platform/migrating-within-supabase/backup-restore#migrating-storage-objects)
