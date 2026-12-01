-- HomeFix source-to-Staging helper queries.
-- Run only the labeled READ-ONLY / SOURCE blocks in the appropriate project's
-- Dashboard SQL Editor. The generated INSERT statements are not executed here.
-- Never paste output containing personal data or password hashes into chat.

-- =====================================================================
-- READ-ONLY: run in Staging before any schema/data change.
-- =====================================================================

-- Migration history. An empty result or missing relation is not proof that
-- migrations are unapplied; compare the live schema before deciding.
SELECT to_regclass('supabase_migrations.schema_migrations') AS history_table;

-- Run only if history_table above is non-NULL.
SELECT version, name
FROM supabase_migrations.schema_migrations
ORDER BY version;

-- Public tables used by the local migration set. NULL relation means the
-- table is absent; this query returns schema names only.
SELECT expected.table_name,
       to_regclass(format('public.%I', expected.table_name)) AS relation
FROM (VALUES
  ('user_roles'),
  ('profiles'),
  ('provider_profiles'),
  ('provider_verification_requests'),
  ('provider_approval_audit'),
  ('customer_addresses'),
  ('bookings'),
  ('service_categories'),
  ('provider_services'),
  ('provider_reviews'),
  ('customer_complaints'),
  ('customer_provider_favorites'),
  ('conversations'),
  ('conversation_messages'),
  ('provider_portfolio_projects'),
  ('provider_portfolio_media'),
  ('notifications')
) AS expected(table_name)
ORDER BY expected.table_name;

-- Exact installed foreign-key definitions; run in either project.
SELECT child.relname AS child_table,
       constraint_row.conname AS constraint_name,
       pg_get_constraintdef(constraint_row.oid) AS definition
FROM pg_constraint AS constraint_row
JOIN pg_class AS child ON child.oid = constraint_row.conrelid
JOIN pg_namespace AS child_schema ON child_schema.oid = child.relnamespace
WHERE constraint_row.contype = 'f'
  AND child_schema.nspname = 'public'
  AND child.relname IN (
    'user_roles', 'profiles', 'provider_profiles',
    'provider_verification_requests', 'provider_approval_audit',
    'customer_addresses', 'bookings', 'service_categories',
    'provider_services', 'provider_reviews', 'customer_complaints',
    'customer_provider_favorites', 'conversations',
    'conversation_messages', 'provider_portfolio_projects',
    'provider_portfolio_media', 'notifications'
  )
ORDER BY child.relname, constraint_row.conname;

-- Existing admin role: retain this user_id and role unchanged.
SELECT user_id, role
FROM public.user_roles
WHERE role = 'admin';

-- Run only after confirming the corresponding tables exist.
SELECT 'auth.users' AS table_name, count(*) AS row_count FROM auth.users
UNION ALL SELECT 'public.user_roles', count(*) FROM public.user_roles
UNION ALL SELECT 'public.profiles', count(*) FROM public.profiles
UNION ALL SELECT 'public.provider_profiles', count(*) FROM public.provider_profiles
UNION ALL SELECT 'public.customer_addresses', count(*) FROM public.customer_addresses
UNION ALL SELECT 'public.provider_verification_requests', count(*) FROM public.provider_verification_requests
UNION ALL SELECT 'public.provider_approval_audit', count(*) FROM public.provider_approval_audit;

-- =====================================================================
-- READ-ONLY: run in SOURCE. Counts only; no personal row values returned.
-- All tables should exist before running this query.
-- =====================================================================

SELECT 'user_roles' AS table_name, count(*) AS row_count FROM public.user_roles
UNION ALL SELECT 'profiles', count(*) FROM public.profiles
UNION ALL SELECT 'provider_profiles', count(*) FROM public.provider_profiles
UNION ALL SELECT 'customer_addresses', count(*) FROM public.customer_addresses
UNION ALL SELECT 'provider_verification_requests', count(*) FROM public.provider_verification_requests
UNION ALL SELECT 'provider_approval_audit', count(*) FROM public.provider_approval_audit
UNION ALL SELECT 'bookings', count(*) FROM public.bookings
UNION ALL SELECT 'service_categories', count(*) FROM public.service_categories
UNION ALL SELECT 'provider_services', count(*) FROM public.provider_services
UNION ALL SELECT 'provider_reviews', count(*) FROM public.provider_reviews
UNION ALL SELECT 'customer_complaints', count(*) FROM public.customer_complaints
UNION ALL SELECT 'customer_provider_favorites', count(*) FROM public.customer_provider_favorites
UNION ALL SELECT 'conversations', count(*) FROM public.conversations
UNION ALL SELECT 'conversation_messages', count(*) FROM public.conversation_messages
UNION ALL SELECT 'provider_portfolio_projects', count(*) FROM public.provider_portfolio_projects
UNION ALL SELECT 'provider_portfolio_media', count(*) FROM public.provider_portfolio_media
UNION ALL SELECT 'notifications', count(*) FROM public.notifications;

-- Identity-provider summary only; no identity emails or identity payloads.
SELECT provider, count(*) AS identities
FROM auth.identities
GROUP BY provider
ORDER BY provider;

-- Storage object counts only. File bytes do not move through SQL.
SELECT bucket_id, count(*) AS object_count
FROM storage.objects
WHERE bucket_id IN (
  'homefix-provider-verification-documents',
  'homefix-provider-media',
  'homefix-message-media',
  'homefix-customer-profile-media'
)
GROUP BY bucket_id
ORDER BY bucket_id;

-- Static catalog IDs are not personal data. Compare this list with Staging;
-- migrations seed the standard catalog, but intentional customizations need
-- an explicit reconciliation decision.
SELECT id
FROM public.service_categories
ORDER BY id;

-- =====================================================================
-- SOURCE EXPORT: Auth CSV for the trusted Auth Admin API importer.
-- Contains credentials hashes and PII; keep local and private.
-- =====================================================================

SELECT
  id,
  email,
  phone,
  encrypted_password,
  (email_confirmed_at IS NOT NULL) AS email_confirmed,
  (phone_confirmed_at IS NOT NULL) AS phone_confirmed,
  raw_user_meta_data,
  raw_app_meta_data
FROM auth.users
ORDER BY id;

-- =====================================================================
-- SOURCE EXPORT: execute each SELECT separately, save output privately,
-- then execute the generated statements in Staging in this order.
-- These are SQL text generators and do not write rows in Source.
-- =====================================================================

-- 1) Roles. DO NOTHING is intentional: it cannot replace Staging's admin.
SELECT format(
  'INSERT INTO public.user_roles (user_id, role) VALUES (%L::uuid, %L) ON CONFLICT (user_id) DO UPDATE SET role = EXCLUDED.role WHERE public.user_roles.role <> %L;',
  user_id, role, 'admin'
)
FROM public.user_roles
ORDER BY user_id;

-- 2) Customer profiles. Auth's signup trigger may already have made a row.
SELECT format(
  'INSERT INTO public.profiles (id, full_name, phone, avatar_url) VALUES (%L::uuid, %L, %L, %L) ON CONFLICT (id) DO UPDATE SET full_name = EXCLUDED.full_name, phone = EXCLUDED.phone, avatar_url = EXCLUDED.avatar_url;',
  id, full_name, phone, avatar_url
)
FROM public.profiles
ORDER BY id;

-- 3) Provider profiles. The signup trigger may already have made a minimal row.
SELECT format(
  'INSERT INTO public.provider_profiles (user_id, full_name, business_name, phone, location, category_ids, years_experience, biography, service_areas, availability, working_hours, profile_image_url, is_published) VALUES (%L::uuid, %L, %L, %L, %L, %L::text[], %L::integer, %L, %L::text[], %L, %L, %L, %L::boolean) ON CONFLICT (user_id) DO UPDATE SET full_name = EXCLUDED.full_name, business_name = EXCLUDED.business_name, phone = EXCLUDED.phone, location = EXCLUDED.location, category_ids = EXCLUDED.category_ids, years_experience = EXCLUDED.years_experience, biography = EXCLUDED.biography, service_areas = EXCLUDED.service_areas, availability = EXCLUDED.availability, working_hours = EXCLUDED.working_hours, profile_image_url = EXCLUDED.profile_image_url, is_published = EXCLUDED.is_published;',
  user_id, full_name, business_name, phone, location, category_ids,
  years_experience, biography, service_areas, availability, working_hours,
  profile_image_url, is_published
)
FROM public.provider_profiles
ORDER BY user_id;

-- 4) Addresses.
SELECT format(
  'INSERT INTO public.customer_addresses (id, customer_id, label, address, is_default, created_at, updated_at) VALUES (%L::uuid, %L::uuid, %L, %L, %L::boolean, %L::timestamptz, %L::timestamptz) ON CONFLICT (id) DO NOTHING;',
  id, customer_id, label, address, is_default, created_at, updated_at
)
FROM public.customer_addresses
ORDER BY id;

-- 5) Verification requests. The storage_file_path is metadata, not the file.
SELECT format(
  'INSERT INTO public.provider_verification_requests (id, provider_user_id, document_type, storage_file_path, status, admin_review_notes, submitted_at, reviewed_at, reviewer_user_id) VALUES (%L::uuid, %L::uuid, %L, %L, %L, %L, %L::timestamptz, %L::timestamptz, %L::uuid) ON CONFLICT (id) DO NOTHING;',
  id, provider_user_id, document_type, storage_file_path, status,
  admin_review_notes, submitted_at, reviewed_at, reviewer_user_id
)
FROM public.provider_verification_requests
ORDER BY id;

-- 6) Approval audit must follow verification requests.
SELECT format(
  'INSERT INTO public.provider_approval_audit (id, request_id, provider_user_id, admin_user_id, previous_status, new_status, decision_notes, created_at) VALUES (%L::uuid, %L::uuid, %L::uuid, %L::uuid, %L, %L, %L, %L::timestamptz) ON CONFLICT (id) DO NOTHING;',
  id, request_id, provider_user_id, admin_user_id, previous_status,
  new_status, decision_notes, created_at
)
FROM public.provider_approval_audit
ORDER BY id;

-- =====================================================================
-- READ-ONLY: Staging collision check.
-- Replace the sample VALUES with the four source Auth UUIDs. Returns IDs only.
-- Any result must be resolved before Auth import; never overwrite a match.
-- =====================================================================

WITH source_ids(id) AS (
  VALUES
    ('00000000-0000-0000-0000-000000000000'::uuid)
)
SELECT source_ids.id AS colliding_user_id
FROM source_ids
JOIN auth.users AS existing_user ON existing_user.id = source_ids.id;

-- =====================================================================
-- READ-ONLY: run in Staging after loading data. Check counts, then verify the
-- existing admin UUID/role still match the pre-migration result.
-- =====================================================================

SELECT 'auth.users' AS table_name, count(*) AS row_count FROM auth.users
UNION ALL SELECT 'public.user_roles', count(*) FROM public.user_roles
UNION ALL SELECT 'public.profiles', count(*) FROM public.profiles
UNION ALL SELECT 'public.provider_profiles', count(*) FROM public.provider_profiles
UNION ALL SELECT 'public.customer_addresses', count(*) FROM public.customer_addresses
UNION ALL SELECT 'public.provider_verification_requests', count(*) FROM public.provider_verification_requests
UNION ALL SELECT 'public.provider_approval_audit', count(*) FROM public.provider_approval_audit;

-- FK integrity for the transferred rows.
SELECT
  (SELECT count(*) FROM public.user_roles r
   LEFT JOIN auth.users u ON u.id = r.user_id WHERE u.id IS NULL) AS orphan_roles,
  (SELECT count(*) FROM public.profiles p
   LEFT JOIN auth.users u ON u.id = p.id WHERE u.id IS NULL) AS orphan_profiles,
  (SELECT count(*) FROM public.provider_profiles p
   LEFT JOIN auth.users u ON u.id = p.user_id WHERE u.id IS NULL) AS orphan_provider_profiles,
  (SELECT count(*) FROM public.customer_addresses a
   LEFT JOIN auth.users u ON u.id = a.customer_id WHERE u.id IS NULL) AS orphan_addresses,
  (SELECT count(*) FROM public.provider_verification_requests v
   LEFT JOIN auth.users u ON u.id = v.provider_user_id WHERE u.id IS NULL) AS orphan_verification_providers,
  (SELECT count(*) FROM public.provider_verification_requests v
   LEFT JOIN public.provider_profiles p ON p.user_id = v.provider_user_id
   WHERE p.user_id IS NULL) AS orphan_verification_profiles,
  (SELECT count(*) FROM public.provider_verification_requests v
   LEFT JOIN auth.users u ON u.id = v.reviewer_user_id
   WHERE v.reviewer_user_id IS NOT NULL AND u.id IS NULL) AS orphan_verification_reviewers,
  (SELECT count(*) FROM public.provider_approval_audit a
   LEFT JOIN public.provider_verification_requests v ON v.id = a.request_id
   WHERE v.id IS NULL) AS orphan_audit_requests,
  (SELECT count(*) FROM public.provider_approval_audit a
   LEFT JOIN auth.users u ON u.id = a.provider_user_id
   WHERE u.id IS NULL) AS orphan_audit_providers,
  (SELECT count(*) FROM public.provider_approval_audit a
   LEFT JOIN auth.users u ON u.id = a.admin_user_id WHERE u.id IS NULL) AS orphan_audit_admins;

-- Confirm all provider category IDs exist in Staging. Run after the import.
SELECT count(*) AS missing_provider_category_references
FROM public.provider_profiles p
CROSS JOIN LATERAL unnest(p.category_ids) AS categories(category_id)
LEFT JOIN public.service_categories c ON c.id = categories.category_id
WHERE c.id IS NULL;
