# Bookings migration security review

Reviewed `supabase/migrations/20261122134000_bookings_database_foundation.sql`
read-only. No SQL was executed and no deployment was performed.

## Findings

| # | Severity | File | Lines | Finding | Confidence |
|---|----------|------|-------|---------|------------|
| 1 | 🟡 MEDIUM | `supabase/migrations/20261122134000_bookings_database_foundation.sql` | 160-161 | The migration revokes all direct table privileges from `service_role` and grants it no replacements. This follows the repository's existing migration convention, but could break server-side integrations if any rely on direct service-role reads or writes. Confirm that booking access is intended to go exclusively through the authenticated RPCs. | 8/10 |
| 2 | 🟡 MEDIUM | `supabase/migrations/20261122134000_bookings_database_foundation.sql` | 282-319 | Provider publication/category and latest verification status are checked in separate statements before insert. Under concurrent profile or verification changes, eligibility could change between validation and insertion. Consider locking/revalidating the relevant rows within the transaction. | 8/10 |

## Review notes

- The migration uses the repository's direct `user_roles` checks (`user_id` and
  `role::text`); no established `homefix_user_has_role` helper was found.
- It references `auth.users(id)` for customers and
  `provider_profiles(user_id)` for providers, and preflights the expected
  provider-profile and verification columns.
- Creation uses `auth.uid()`, checks for a customer role, a published provider,
  the latest verification request's approved status, and category membership
  in `provider_profiles.category_ids`.
- RLS provides role-scoped customer/provider reads and admin reads. The
  migration grants authenticated users only `SELECT`; creation and status
  changes use the restricted security-definer RPCs.
- Status changes are limited by role, booking ownership, and an explicit
  transition map.
- The live database was not queried. Production safety remains contingent on
  confirming that its existing tables, column types, uniqueness, and server
  role-access requirements match the migration's assumptions.

## Conclusion

The migration has substantial protections but is **not confirmed safe to run
in production** until the live schema and service-role access requirements are
verified and the provider-eligibility concurrency concern is addressed or
accepted.
