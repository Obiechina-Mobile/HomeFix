-- Read-only schema diagnostics for the five reported mobile-app failures.
-- Run in the original project's Supabase Dashboard SQL Editor. No user rows
-- or secret values are selected.

WITH expected_columns (table_name, column_name) AS (
  VALUES
    ('bookings', 'id'),
    ('bookings', 'customer_id'),
    ('bookings', 'provider_id'),
    ('bookings', 'category_id'),
    ('bookings', 'description'),
    ('bookings', 'instructions'),
    ('bookings', 'service_address'),
    ('bookings', 'preferred_date'),
    ('bookings', 'preferred_time'),
    ('bookings', 'status'),
    ('bookings', 'created_at'),
    ('bookings', 'updated_at'),
    ('bookings', 'provider_service_id'),
    ('bookings', 'quoted_price_amount'),
    ('bookings', 'quoted_currency'),
    ('profiles', 'id'),
    ('profiles', 'full_name'),
    ('profiles', 'phone'),
    ('provider_profiles', 'user_id'),
    ('provider_profiles', 'category_ids'),
    ('provider_profiles', 'is_published'),
    ('conversations', 'id'),
    ('conversations', 'customer_id'),
    ('conversations', 'provider_id'),
    ('conversations', 'booking_id'),
    ('conversation_messages', 'id'),
    ('conversation_messages', 'conversation_id'),
    ('conversation_messages', 'sender_id'),
    ('conversation_messages', 'body'),
    ('conversation_messages', 'created_at'),
    ('conversation_messages', 'read_at'),
    ('conversation_messages', 'attachment_path'),
    ('service_categories', 'id'),
    ('service_categories', 'name'),
    ('service_categories', 'icon'),
    ('service_categories', 'is_active'),
    ('provider_services', 'id'),
    ('provider_services', 'provider_id'),
    ('provider_services', 'category_id'),
    ('provider_services', 'description'),
    ('provider_services', 'price_amount'),
    ('provider_services', 'currency'),
    ('notifications', 'id'),
    ('notifications', 'user_id'),
    ('notifications', 'notification_type'),
    ('notifications', 'title'),
    ('notifications', 'body'),
    ('notifications', 'created_at'),
    ('notifications', 'read_at'),
    ('notifications', 'booking_id'),
    ('notifications', 'conversation_id'),
    ('customer_provider_favorites', 'customer_id'),
    ('customer_provider_favorites', 'provider_id'),
    ('customer_provider_favorites', 'created_at'),
    ('provider_portfolio_projects', 'id'),
    ('provider_portfolio_projects', 'provider_id'),
    ('provider_portfolio_projects', 'title'),
    ('provider_portfolio_projects', 'category_id'),
    ('provider_portfolio_projects', 'description'),
    ('provider_portfolio_media', 'id'),
    ('provider_portfolio_media', 'project_id'),
    ('provider_portfolio_media', 'storage_path'),
    ('provider_portfolio_media', 'media_type'),
    ('provider_portfolio_media', 'sort_order')
),
expected_functions (signature) AS (
  VALUES
    ('public.create_customer_booking_with_service(uuid,uuid,text,text,text,text,date,time,uuid)'),
    ('public.create_customer_booking(uuid,text,text,text,text,date,time,uuid)'),
    ('public.get_provider_bookings_with_service()'),
    ('public.update_booking_status(uuid,text)'),
    ('public.create_customer_conversation(uuid,uuid)'),
    ('public.list_my_conversations()'),
    ('public.send_conversation_message(uuid,text)'),
    ('public.mark_conversation_read(uuid)'),
    ('public.mark_notification_read(uuid)'),
    ('public.mark_all_notifications_read()'),
    ('public.set_my_provider_favorite(uuid,boolean)'),
    ('public.save_my_provider_service(text,text,numeric,text)'),
    ('public.save_provider_portfolio_project(uuid,text,text,text,jsonb)'),
    ('public.delete_provider_portfolio_project(uuid)'),
    ('public.send_conversation_message_with_attachment(uuid,text,text)')
),
column_checks AS (
  SELECT
    'column'::text AS check_type,
    expected.table_name || '.' || expected.column_name AS object_name,
    CASE WHEN actual.column_name IS NULL THEN 'MISSING' ELSE 'present' END AS status,
    actual.data_type AS detail
  FROM expected_columns AS expected
  LEFT JOIN information_schema.columns AS actual
    ON actual.table_schema = 'public'
   AND actual.table_name = expected.table_name
   AND actual.column_name = expected.column_name
),
function_checks AS (
  SELECT
    'function'::text AS check_type,
    expected.signature AS object_name,
    CASE
      WHEN function_row.oid IS NULL THEN 'MISSING'
      WHEN NOT has_function_privilege(
        'authenticated',
        function_row.oid,
        'EXECUTE'
      ) THEN 'EXECUTE GRANT MISSING'
      ELSE 'present'
    END AS status,
    CASE
      WHEN function_row.oid IS NULL THEN NULL
      ELSE pg_catalog.format(
        'arguments=%s; returns=%s; security_definer=%s',
        pg_catalog.pg_get_function_arguments(function_row.oid),
        pg_catalog.pg_get_function_result(function_row.oid),
        function_row.prosecdef
      )
    END AS detail
  FROM expected_functions AS expected
  LEFT JOIN LATERAL (
    SELECT proc.oid, proc.prosecdef
    FROM pg_catalog.pg_proc AS proc
    WHERE proc.oid = to_regprocedure(expected.signature)::oid
  ) AS function_row ON true
),
table_security_checks AS (
  SELECT
    'table security'::text AS check_type,
    expected.table_name AS object_name,
    CASE
      WHEN relation.oid IS NULL THEN 'MISSING'
      WHEN relation.relrowsecurity IS NOT TRUE THEN 'RLS DISABLED'
      WHEN NOT has_table_privilege('authenticated', relation.oid, 'SELECT')
        THEN 'SELECT GRANT MISSING'
      ELSE 'present'
    END AS status,
    CASE
      WHEN relation.oid IS NULL THEN NULL
      ELSE pg_catalog.format('rls=%s', relation.relrowsecurity)
    END AS detail
  FROM (
    VALUES
      ('bookings'),
      ('provider_profiles'),
      ('provider_services'),
      ('profiles'),
      ('conversations'),
      ('conversation_messages'),
      ('service_categories'),
      ('notifications'),
      ('customer_provider_favorites'),
      ('provider_portfolio_projects'),
      ('provider_portfolio_media')
  ) AS expected(table_name)
  LEFT JOIN pg_catalog.pg_class AS relation
    ON relation.oid = to_regclass(
      pg_catalog.format('public.%I', expected.table_name)
    )
)
SELECT check_type, object_name, status, detail
FROM column_checks
UNION ALL
SELECT check_type, object_name, status, detail
FROM function_checks
UNION ALL
SELECT check_type, object_name, status, detail
FROM table_security_checks
ORDER BY check_type, object_name;

SELECT
  schemaname,
  tablename,
  policyname,
  permissive,
  roles,
  cmd,
  qual,
  with_check
FROM pg_catalog.pg_policies
WHERE schemaname = 'public'
  AND tablename IN (
    'bookings',
    'conversations',
    'conversation_messages',
    'service_categories',
    'notifications',
    'customer_provider_favorites',
    'provider_portfolio_projects',
    'provider_portfolio_media'
  )
ORDER BY tablename, policyname;

SELECT id, public, allowed_mime_types, file_size_limit
FROM storage.buckets
WHERE id IN ('homefix-provider-media', 'homefix-message-media');

SELECT
  schemaname,
  tablename,
  policyname,
  permissive,
  roles,
  cmd,
  qual,
  with_check
FROM pg_catalog.pg_policies
WHERE schemaname = 'storage'
  AND tablename = 'objects'
  AND (
    qual ILIKE '%homefix-provider-media%'
    OR with_check ILIKE '%homefix-provider-media%'
    OR qual ILIKE '%homefix-message-media%'
    OR with_check ILIKE '%homefix-message-media%'
  )
ORDER BY policyname;
