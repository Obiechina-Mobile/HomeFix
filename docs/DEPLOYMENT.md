# HomeFix deployment guide

This guide covers non-payment staging preparation only. The Dashboard
identifies the existing HomeFix `main` branch as **Production**; it is not the
staging target. Applied versions on a separate staging project cannot be
certified until that project is created and its history is inspected. Never
use the production project reference for staging commands. Follow
[STAGING_DEPLOYMENT_CHECKLIST.md](./STAGING_DEPLOYMENT_CHECKLIST.md) before
creating or linking a remote project. No project creation or deployment is
performed by this guide.

## 1. Configure frontend environments

For mobile, copy `.env.example` to `.env` and set `EXPO_PUBLIC_SUPABASE_URL` and
`EXPO_PUBLIC_SUPABASE_ANON_KEY` to the staging project URL and publishable
(anon) key.

For the admin app, copy `admin-web/.env.example` to `admin-web/.env.local` and
set `VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY` to the same staging
project.

These are frontend-public values. Never use a service-role key in the mobile
app, admin app, `.env.example`, or an EAS frontend variable. Keep local `.env`
files out of source control.

## 2. Prepare and review a staging database

The repository migrations, in order, are:

1. `20261120160000_provider_verification_foundation.sql`
2. `20261121203000_customer_address_persistence.sql`
3. `20261122134000_bookings_database_foundation.sql`
4. `20261122143200_provider_role_permissions_lockdown.sql`
5. `20261122163000_booking_runtime_support.sql`
6. `20261122180000_messaging_media_notifications_publication.sql`
7. `20261122190000_production_readiness_reconciliation.sql`
8. `20261122200000_marketplace_catalog_feedback.sql`
9. `20261122210000_customer_provider_favorites.sql`
10. `20261123010000_marketplace_catalog_integrity.sql`
11. `20261123120000_provider_catalog_only.sql`
12. `20261123190000_conversation_message_attachments.sql`
13. `20261123200000_booking_service_selection.sql`

Migration history and remote objects on the separate staging project are
unknown. Do not infer applied status from the historical inventory of the
Production project. Migration 10 corrects category validation and customer
price visibility and removes the category-removal trigger that deleted
provider service-price rows. Migration 11 checks the existing catalog schema
and policies before adding provider catalog access. Migration 12 adds private
conversation image attachments with participant-scoped Storage policies.
Migration 13 links bookings to a provider's priced service and snapshots the
quoted price. Migration 7 targets `user_roles(user_id)` as modeled by the local
fixture; verify the actual staging baseline before use.

Do not run migration 1 or 2 again unless a staging comparison proves their
effects are not already present. Do not mark either applied based only on
matching object names. See the [staging checklist](./STAGING_DEPLOYMENT_CHECKLIST.md)
for exact reconciliation, the first-change approval gate, and staging-only
commands.

Only after you confirm the separate staging project reference, reconcile its
baseline, review the dry-run, and approve the first staging database change
should the reviewed migrations be applied:

```text
npx supabase db push --remote
```

This command changes the linked remote database. Never run it against
production. Do not use `supabase db reset --remote`; it erases the remote
database.

After applying, repeat `npm run test:bookings-db`. Local PGlite fixtures validate
a synthetic baseline; they do not prove compatibility with the actual live
schema.

## 3. Confirm Storage buckets and policies

The migrations create these buckets as private. Confirm the settings after
staging deployment; do not make either bucket public.

| Bucket | Public | Allowed MIME types | Maximum object size |
|---|---|---|---|
| `homefix-provider-media` | No | `image/jpeg`, `image/png`, `image/webp`, `video/mp4`, `video/quicktime` | 50 MiB |
| `homefix-provider-verification-documents` | No | `image/jpeg`, `image/png`, `application/pdf` | 10 MiB |
| `homefix-message-media` | No | `image/jpeg`, `image/png`, `image/webp` | 10 MiB |

`homefix-provider-media` object names are scoped under
`{provider-auth-uid}/profile/` or `{provider-auth-uid}/portfolio/`. Providers
may upload and delete only their own objects. Providers can read their own
media; admins can read media; customers can read media only while the matching
provider is published. The application uses signed URLs for this private
bucket.

The migration-managed policies are `provider_media_upload_own`,
`provider_media_read_participant`, and `provider_media_delete_own`. Their
conditions require the provider role and the caller’s UID as the first object
path segment; customer reads additionally require `provider_profiles.is_published`.

Verification objects are scoped under the provider’s auth UID. A provider may
upload only to their own folder. Only an authenticated admin may read these
documents; customers and providers cannot read them back through Storage.
Do not grant public access or add broad authenticated read policies.

The permissive policies are `provider_verification_documents_upload_own_folder`
and `provider_verification_documents_read_admin`. Restrictive
`provider_verification_documents_*_fence_authenticated` and
`provider_verification_documents_*_fence_anon` policies prevent anonymous
access and prevent authenticated users from bypassing the UID/role checks;
authenticated update and delete access to this bucket is denied.

Conversation images use the private `homefix-message-media` bucket. Upload and
read access is limited to the participants of the referenced conversation.
Migration 12 adds restrictive policy fences so other permissive Storage
policies cannot grant access to unrelated conversations.

## 4. Confirm Realtime publication

The `supabase_realtime` publication should include these public tables:

- `bookings`, `profiles`, `user_roles`
- `provider_profiles`, `provider_verification_requests`
- `conversations`, `conversation_messages`, `notifications`
- `provider_portfolio_projects`, `provider_portfolio_media`
- `service_categories`, `provider_services`, `provider_reviews`
- `customer_complaints`, `customer_provider_favorites`

Keep RLS enabled. Realtime publication membership does not grant data access;
the existing RLS policies remain required.

## 5. Configure Supabase Auth email and redirects

1. Configure the signup confirmation email template. The app accepts either a
   numeric signup token or a Supabase confirmation link carrying
   `token_hash`/`type=signup` (or an access/refresh token pair).
2. Set the site URL and redirect allow-list to the exact callback URIs generated
   by the built app for `/(auth)/verify-email` and
   `/(auth)/reset-password`. Also allow the exact local development callback
   generated by Expo. Verify the full URI emitted by `Linking.createURL` in the
   target build; do not guess it from the route name.
3. Test email confirmation with a real staging account for each role. Confirm
   that a customer routes to customer home and a provider routes to onboarding.
4. Test recovery end-to-end: request a reset, open the email link on the device,
   set the password, then log in with the new password.

The registered app scheme is `homefix`. For a confirmation email that contains
only a numeric code, the Supabase template must include the signup token
(`{{ .Token }}`). Email delivery depends on the configured SMTP provider and
verified sender/domain.

## 6. Deploy the admin account email function

`admin-account-emails` requires a verified JWT and separately checks the
caller’s `admin` row. It uses the service-role key only inside the Edge
Function; that key must never be sent to a browser.

1. Set `ADMIN_DASHBOARD_ORIGIN` as a Supabase Edge Function secret to the exact
   HTTPS origin of the deployed admin dashboard (no path or trailing slash).
2. Confirm Supabase’s managed function environment provides `SUPABASE_URL`,
   `SUPABASE_ANON_KEY`, and `SUPABASE_SERVICE_ROLE_KEY`.
3. Deploy the function to the staging project:

   ```text
   npx supabase functions deploy admin-account-emails
   ```

4. Sign in as a staging admin and test the allowed account email actions.
   Confirm non-admin accounts are rejected. Keep JWT verification enabled.

## 7. Build the clients

For the admin dashboard, set its two `VITE_` variables in the deployment
platform, then run `npm run build` from `admin-web`.

For Android, configure the two `EXPO_PUBLIC_` values in the EAS environment
used by the selected build profile, then run:

```text
npx expo export --platform android
eas build --platform android --profile production
```

The repository already has an EAS project ID and development, preview, and
production profiles. Confirm EAS account/project ownership, signing
credentials, package ID, and release channel before creating a production
artifact. Apply the same Supabase/Auth redirect configuration to iOS if an iOS
build is planned.

## 8. Staging smoke tests and known non-payment limits

Use separate customer, provider, and admin test accounts:

1. Register customer and provider accounts; verify each email and confirm role
   separation after app restart.
2. Complete provider profile, category/service pricing, portfolio upload, and
   verification submission. Confirm an unapproved or unpublished provider is
   not visible to customers.
3. As a customer, search published providers, save/remove a favorite, submit a
   booking, message the provider, and verify persisted booking and notification
   updates after signing out and back in.
4. Complete a booking with a provider service and confirm its price snapshot,
   send a private message image, complete a booking, submit one review, and
   submit a booking complaint. Confirm attachment privacy, review eligibility,
   and complaint privacy/status behavior.
5. As admin, moderate verification/publication, categories, reviews, and
   complaints. Verify dashboard metrics use staging database data.
6. Test password reset and provider/customer sign-out; ensure stale private
   state is not visible after switching accounts. Close and reopen the app with
   each authenticated role and confirm the restored session routes to that
   role's home screen without a sign-in prompt.

Push notifications, self-service account deletion, and a general support
inbox are not implemented. In-app booking, message, and verification
notifications are implemented. Payment processing, payment methods, revenue,
and payouts are explicitly out of scope.
