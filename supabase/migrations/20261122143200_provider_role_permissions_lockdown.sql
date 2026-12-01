BEGIN;

DO $preflight$
DECLARE
  provider_profiles_table regclass := to_regclass('public.provider_profiles');
  user_roles_table regclass := to_regclass('public.user_roles');
  required_profile_columns text[] := ARRAY[
    'user_id',
    'full_name',
    'business_name',
    'phone',
    'location',
    'category_ids',
    'years_experience',
    'biography',
    'service_areas',
    'availability',
    'working_hours',
    'profile_image_url',
    'is_published'
  ];
  missing_profile_columns text[];
  provider_profiles_rls_enabled boolean;
  user_roles_rls_enabled boolean;
  v_policy record;
  v_policy_count integer := 0;
  v_policy_normalized text;
  v_policy_terms text[];
  v_required_term text;
  v_approved_write_policy_names text[] := ARRAY[]::text[];
BEGIN
  IF provider_profiles_table IS NULL THEN
    RAISE EXCEPTION 'Required table public.provider_profiles was not found.';
  END IF;
  IF user_roles_table IS NULL THEN
    RAISE EXCEPTION 'Required table public.user_roles was not found.';
  END IF;

  SELECT relrowsecurity
  INTO provider_profiles_rls_enabled
  FROM pg_class
  WHERE oid = provider_profiles_table;
  SELECT relrowsecurity
  INTO user_roles_rls_enabled
  FROM pg_class
  WHERE oid = user_roles_table;
  IF provider_profiles_rls_enabled IS DISTINCT FROM true
     OR user_roles_rls_enabled IS DISTINCT FROM true THEN
    RAISE EXCEPTION
      'RLS must already be enabled on provider_profiles and user_roles; this migration will not change RLS settings.';
  END IF;

  SELECT array_agg(required.column_name ORDER BY required.column_name)
  INTO missing_profile_columns
  FROM unnest(required_profile_columns) AS required(column_name)
  WHERE NOT EXISTS (
    SELECT 1
    FROM pg_attribute AS attribute
    WHERE attribute.attrelid = provider_profiles_table
      AND attribute.attname = required.column_name
      AND NOT attribute.attisdropped
  );
  IF missing_profile_columns IS NOT NULL THEN
    RAISE EXCEPTION
      'Provider profile save/read columns do not match the expected app payload.'
      USING DETAIL = pg_catalog.array_to_string(missing_profile_columns, ', ');
  END IF;

  IF NOT EXISTS (
       SELECT 1
       FROM pg_attribute
       WHERE attrelid = provider_profiles_table
         AND attname = 'user_id'
         AND atttypid = 'uuid'::regtype
         AND NOT attisdropped
     )
     OR NOT EXISTS (
       SELECT 1
       FROM pg_attribute
       WHERE attrelid = provider_profiles_table
         AND attname = 'is_published'
         AND atttypid = 'boolean'::regtype
         AND NOT attisdropped
     )
     OR NOT EXISTS (
       SELECT 1
       FROM pg_attribute
       WHERE attrelid = provider_profiles_table
         AND attname IN ('category_ids', 'service_areas')
         AND atttypid = 'text[]'::regtype
         AND NOT attisdropped
       GROUP BY attrelid
       HAVING count(*) = 2
     )
     OR EXISTS (
       SELECT 1
       FROM pg_attribute AS attribute
       JOIN pg_type AS column_type
         ON column_type.oid = attribute.atttypid
       WHERE attribute.attrelid = provider_profiles_table
         AND attribute.attname IN (
           'full_name',
           'business_name',
           'phone',
           'location',
           'biography',
           'availability',
           'working_hours',
           'profile_image_url'
         )
         AND column_type.typcategory NOT IN ('S', 'E')
         AND NOT attribute.attisdropped
     )
     OR NOT EXISTS (
       SELECT 1
       FROM pg_attribute AS attribute
       JOIN pg_type AS column_type
         ON column_type.oid = attribute.atttypid
       WHERE attribute.attrelid = provider_profiles_table
         AND attribute.attname = 'years_experience'
         AND column_type.typcategory = 'N'
         AND NOT attribute.attisdropped
     ) THEN
    RAISE EXCEPTION
      'Provider profile column types do not match the app save payload.';
  END IF;

  IF NOT EXISTS (
    SELECT 1
    FROM information_schema.columns
    WHERE table_schema = 'public'
      AND table_name = 'provider_profiles'
      AND column_name = 'is_published'
      AND data_type = 'boolean'
      AND is_nullable = 'NO'
      AND pg_catalog.lower(
        pg_catalog.regexp_replace(
          column_default,
          '[[:space:]()]',
          '',
          'g'
        )
      ) IN ('false', 'false::boolean', 'false::bool')
  ) THEN
    RAISE EXCEPTION
      'provider_profiles.is_published must be boolean NOT NULL DEFAULT false.';
  END IF;

  IF to_regprocedure('public.homefix_user_has_role(text)') IS NULL THEN
    RAISE EXCEPTION
      'Expected public.homefix_user_has_role(text) for provider profile policy checks.';
  END IF;

  IF (
    SELECT count(*)
    FROM pg_policies
    WHERE schemaname = 'public'
      AND tablename = 'provider_profiles'
      AND cmd = 'SELECT'
  ) <> 3 THEN
    RAISE EXCEPTION
      'Expected exactly the admin, published-customer, and provider-self SELECT policies on provider_profiles.';
  END IF;

  FOR v_policy IN
    SELECT
      expected.policy_name,
      expected.expression_kind,
      expected.required_terms,
      p.policyname AS actual_policy_name,
      CASE expected.expression_kind
        WHEN 'qual' THEN p.qual
        ELSE p.with_check
      END AS expression_text
    FROM (
      VALUES
        (
          'provider_profiles_provider_read_own',
          'SELECT',
          'qual',
          ARRAY[
            'user_id=auth.uid',
            $provider_role$homefix_user_has_role'provider'$provider_role$
          ]::text[]
        ),
        (
          'provider_profiles_customer_read_published',
          'SELECT',
          'qual',
          ARRAY[
            'is_published=true',
            $customer_role$homefix_user_has_role'customer'$customer_role$
          ]::text[]
        ),
        (
          'provider_profiles_admin_read',
          'SELECT',
          'qual',
          ARRAY[
            $admin_role$homefix_user_has_role'admin'$admin_role$
          ]::text[]
        ),
        (
          'provider_profiles_provider_insert_own',
          'INSERT',
          'with_check',
          ARRAY[
            'user_id=auth.uid',
            $provider_role$homefix_user_has_role'provider'$provider_role$,
            'is_published=false'
          ]::text[]
        ),
        (
          'provider_profiles_provider_update_own',
          'UPDATE',
          'qual',
          ARRAY[
            'user_id=auth.uid',
            $provider_role$homefix_user_has_role'provider'$provider_role$
          ]::text[]
        ),
        (
          'provider_profiles_provider_update_own',
          'UPDATE',
          'with_check',
          ARRAY[
            'user_id=auth.uid',
            $provider_role$homefix_user_has_role'provider'$provider_role$
          ]::text[]
        )
    ) AS expected(policy_name, cmd, expression_kind, required_terms)
    JOIN pg_policies AS p
      ON p.schemaname = 'public'
     AND p.tablename = 'provider_profiles'
     AND p.cmd = expected.cmd
     AND p.permissive = 'PERMISSIVE'
     AND p.roles = ARRAY['authenticated'::name]
     AND CASE expected.policy_name
       WHEN 'provider_profiles_provider_read_own' THEN
         p.qual ~* 'user_id.*auth\.uid|auth\.uid.*user_id'
         AND p.qual ~* 'homefix_user_has_role.*''provider'''
       WHEN 'provider_profiles_customer_read_published' THEN
         p.qual ~* 'is_published'
         AND p.qual ~* 'homefix_user_has_role.*''customer'''
       WHEN 'provider_profiles_admin_read' THEN
         p.qual ~* 'homefix_user_has_role.*''admin'''
       WHEN 'provider_profiles_provider_insert_own' THEN
         p.with_check ~* 'user_id.*auth\.uid|auth\.uid.*user_id'
         AND p.with_check ~* 'homefix_user_has_role.*''provider'''
         AND p.with_check ~* 'is_published.*false|false.*is_published'
       WHEN 'provider_profiles_provider_update_own' THEN
         p.qual ~* 'user_id.*auth\.uid|auth\.uid.*user_id'
         AND p.qual ~* 'homefix_user_has_role.*''provider'''
       ELSE false
     END
  LOOP
    v_policy_count := v_policy_count + 1;
    IF v_policy.expression_text IS NULL THEN
      RAISE EXCEPTION
        'Expected non-empty % expression for policy %.',
        v_policy.expression_kind,
        v_policy.policy_name;
    END IF;

    -- Normalize harmless deparser differences before checking required
    -- top-level AND conditions, including scalar SELECT wrappers for auth.uid().
    v_policy_normalized := pg_catalog.lower(v_policy.expression_text);
    v_policy_normalized := pg_catalog.regexp_replace(
      v_policy_normalized,
      '\(?[[:space:]]*select[[:space:]]+auth\.uid\(\)([[:space:]]+as[[:space:]]+[a-z_][a-z0-9_]*)?[[:space:]]*\)?',
      'auth.uid',
      'g'
    );
    v_policy_normalized := pg_catalog.regexp_replace(
      v_policy_normalized,
      '[[:space:]()]',
      '',
      'g'
    );
    v_policy_normalized := pg_catalog.regexp_replace(
      v_policy_normalized,
      $role_pattern$([a-z_][a-z0-9_]*\.)?homefix_user_has_role'([a-z_][a-z0-9_]*)'(::text)?$role_pattern$,
      $role_replacement$homefix_user_has_role'\2'$role_replacement$,
      'g'
    );
    v_policy_normalized := pg_catalog.regexp_replace(
      v_policy_normalized,
      '([a-z_][a-z0-9_]*\.)*user_id=auth\.uid(::[a-z_][a-z0-9_.]*)?',
      'user_id=auth.uid',
      'g'
    );
    v_policy_normalized := pg_catalog.regexp_replace(
      v_policy_normalized,
      'auth\.uid(::[a-z_][a-z0-9_.]*)?=([a-z_][a-z0-9_]*\.)*user_id',
      'user_id=auth.uid',
      'g'
    );
    v_policy_normalized := pg_catalog.regexp_replace(
      v_policy_normalized,
      '([a-z_][a-z0-9_]*\.)*is_publishedistrue',
      'is_published=true',
      'g'
    );
    v_policy_normalized := pg_catalog.regexp_replace(
      v_policy_normalized,
      '([a-z_][a-z0-9_]*\.)*is_published=true(::[a-z_][a-z0-9_.]*)?',
      'is_published=true',
      'g'
    );
    v_policy_normalized := pg_catalog.regexp_replace(
      v_policy_normalized,
      '([a-z_][a-z0-9_]*\.)*is_published=false(::[a-z_][a-z0-9_.]*)?',
      'is_published=false',
      'g'
    );

    IF v_policy.expression_text ~* '(^|[^[:alnum:]_])OR([^[:alnum:]_]|$)' THEN
      RAISE EXCEPTION
        'Policy % contains OR and does not guarantee its required conditions.',
        v_policy.policy_name;
    END IF;

    v_policy_terms := pg_catalog.string_to_array(v_policy_normalized, 'and');
    FOREACH v_required_term IN ARRAY v_policy.required_terms LOOP
      IF NOT (v_required_term = ANY(v_policy_terms)) THEN
        RAISE EXCEPTION
          'Policy % is missing required conjunct %.',
          v_policy.policy_name,
          v_required_term;
      END IF;
    END LOOP;
    IF v_policy.expression_kind = 'with_check' THEN
      v_approved_write_policy_names := pg_catalog.array_append(
        v_approved_write_policy_names,
        v_policy.actual_policy_name
      );
    END IF;
  END LOOP;

  IF v_policy_count <> 6 THEN
    RAISE EXCEPTION
      'Expected all three SELECT policies, provider INSERT policy, and both provider UPDATE expressions; found %.',
      v_policy_count;
  END IF;

  IF EXISTS (
    SELECT 1
    FROM pg_policies AS p
    WHERE p.schemaname = 'public'
      AND p.tablename = 'provider_profiles'
      AND p.cmd IN ('INSERT', 'UPDATE', 'ALL')
      AND p.permissive = 'PERMISSIVE'
      AND NOT (p.policyname = ANY(v_approved_write_policy_names))
      AND EXISTS (
        SELECT 1
        FROM unnest(p.roles) AS target_role(role_name)
        WHERE CASE
          WHEN target_role.role_name IN ('public', 'authenticated') THEN true
          ELSE pg_catalog.pg_has_role(
            'authenticated',
            target_role.role_name,
            'MEMBER'
          )
        END
      )
  ) THEN
    RAISE EXCEPTION
      'Unexpected permissive provider_profiles write policy also applies to authenticated users; review combined RLS policy access before changing grants.';
  END IF;

  IF NOT EXISTS (
       SELECT 1
       FROM information_schema.columns
       WHERE table_schema = 'public'
         AND table_name = 'user_roles'
         AND column_name = 'user_id'
         AND data_type = 'uuid'
     )
     OR NOT EXISTS (
       SELECT 1
       FROM information_schema.columns
       WHERE table_schema = 'public'
         AND table_name = 'user_roles'
         AND column_name = 'role'
     ) THEN
    RAISE EXCEPTION
      'Expected public.user_roles with user_id uuid and role columns.';
  END IF;

  IF NOT has_column_privilege(
       'authenticated', 'public.user_roles', 'user_id', 'SELECT'
     )
     OR NOT has_column_privilege(
       'authenticated', 'public.user_roles', 'role', 'SELECT'
     )
     OR NOT has_column_privilege(
       'service_role', 'public.user_roles', 'user_id', 'SELECT'
     )
     OR NOT has_column_privilege(
       'service_role', 'public.user_roles', 'role', 'SELECT'
     ) THEN
    RAISE EXCEPTION
      'Required authenticated or service_role reads on public.user_roles are missing.';
  END IF;
END;
$preflight$;

REVOKE INSERT, UPDATE, DELETE, TRUNCATE
  ON TABLE public.provider_profiles
  FROM anon, authenticated;

REVOKE INSERT, UPDATE, DELETE, TRUNCATE
  ON TABLE public.user_roles
  FROM anon, authenticated;

DO $revoke_column_grants$
DECLARE
  profile_column record;
  role_column record;
BEGIN
  FOR profile_column IN
    SELECT attname
    FROM pg_attribute
    WHERE attrelid = 'public.provider_profiles'::regclass
      AND attnum > 0
      AND NOT attisdropped
  LOOP
    EXECUTE pg_catalog.format(
      'REVOKE INSERT (%1$I), UPDATE (%1$I) ON TABLE public.provider_profiles FROM anon, authenticated',
      profile_column.attname
    );
  END LOOP;

  FOR role_column IN
    SELECT attname
    FROM pg_attribute
    WHERE attrelid = 'public.user_roles'::regclass
      AND attnum > 0
      AND NOT attisdropped
  LOOP
    EXECUTE pg_catalog.format(
      'REVOKE INSERT (%1$I), UPDATE (%1$I) ON TABLE public.user_roles FROM anon, authenticated',
      role_column.attname
    );
  END LOOP;
END;
$revoke_column_grants$;

GRANT INSERT (
  user_id,
  full_name,
  business_name,
  phone,
  location,
  category_ids,
  years_experience,
  biography,
  service_areas,
  availability,
  working_hours,
  profile_image_url
)
  ON TABLE public.provider_profiles
  TO authenticated;

GRANT UPDATE (
  full_name,
  business_name,
  phone,
  location,
  category_ids,
  years_experience,
  biography,
  service_areas,
  availability,
  working_hours,
  profile_image_url
)
  ON TABLE public.provider_profiles
  TO authenticated;

-- Verification approval and profile publication are separate workflows.
-- Approval records a decision in provider_verification_requests and its audit
-- table; this permissions migration intentionally does not publish profiles.

DO $postflight$
DECLARE
  v_profile_column name;
  v_insert_columns text[] := ARRAY[
    'user_id',
    'full_name',
    'business_name',
    'phone',
    'location',
    'category_ids',
    'years_experience',
    'biography',
    'service_areas',
    'availability',
    'working_hours',
    'profile_image_url'
  ];
  v_update_columns text[] := ARRAY[
    'full_name',
    'business_name',
    'phone',
    'location',
    'category_ids',
    'years_experience',
    'biography',
    'service_areas',
    'availability',
    'working_hours',
    'profile_image_url'
  ];
BEGIN
  IF has_table_privilege(
       'anon', 'public.provider_profiles', 'INSERT'
     )
     OR has_any_column_privilege(
       'anon', 'public.provider_profiles', 'INSERT'
     )
     OR has_table_privilege(
       'anon', 'public.provider_profiles', 'UPDATE'
     )
     OR has_any_column_privilege(
       'anon', 'public.provider_profiles', 'UPDATE'
     )
     OR has_table_privilege(
       'anon', 'public.provider_profiles', 'DELETE'
     )
     OR has_table_privilege(
       'anon', 'public.provider_profiles', 'TRUNCATE'
     )
     OR has_table_privilege(
       'anon', 'public.user_roles', 'INSERT'
     )
     OR has_any_column_privilege(
       'anon', 'public.user_roles', 'INSERT'
     )
     OR has_table_privilege(
       'anon', 'public.user_roles', 'UPDATE'
     )
     OR has_any_column_privilege(
       'anon', 'public.user_roles', 'UPDATE'
     )
     OR has_table_privilege(
       'anon', 'public.user_roles', 'DELETE'
     )
     OR has_table_privilege(
       'anon', 'public.user_roles', 'TRUNCATE'
     ) THEN
    RAISE EXCEPTION
      'anon still has effective write or truncate privileges; inspect PUBLIC grants and inherited roles.';
  END IF;

  IF has_table_privilege(
       'authenticated', 'public.provider_profiles', 'DELETE'
     )
     OR has_table_privilege(
       'authenticated', 'public.provider_profiles', 'TRUNCATE'
     )
     OR has_table_privilege(
       'authenticated', 'public.provider_profiles', 'INSERT'
     )
     OR has_table_privilege(
       'authenticated', 'public.provider_profiles', 'UPDATE'
     )
     OR has_column_privilege(
       'authenticated',
       'public.provider_profiles',
       'is_published',
       'INSERT'
     )
     OR has_column_privilege(
       'authenticated',
       'public.provider_profiles',
       'is_published',
       'UPDATE'
     )
     OR has_column_privilege(
       'authenticated',
       'public.provider_profiles',
       'user_id',
       'UPDATE'
     ) THEN
    RAISE EXCEPTION
      'Authenticated provider profile privileges exceed the intended column-scoped access.';
  END IF;

  IF has_table_privilege(
       'authenticated', 'public.user_roles', 'INSERT'
     )
     OR has_any_column_privilege(
       'authenticated', 'public.user_roles', 'INSERT'
     )
     OR has_table_privilege(
       'authenticated', 'public.user_roles', 'UPDATE'
     )
     OR has_any_column_privilege(
       'authenticated', 'public.user_roles', 'UPDATE'
     )
     OR has_table_privilege(
       'authenticated', 'public.user_roles', 'DELETE'
     )
     OR has_table_privilege(
       'authenticated', 'public.user_roles', 'TRUNCATE'
     ) THEN
    RAISE EXCEPTION
      'authenticated still has effective write or truncate privileges on user_roles; inspect PUBLIC grants and inherited roles.';
  END IF;

  IF NOT has_column_privilege(
       'authenticated', 'public.provider_profiles', 'user_id', 'INSERT'
     )
     OR NOT has_column_privilege(
       'service_role', 'public.user_roles', 'role', 'SELECT'
     ) THEN
    RAISE EXCEPTION
      'Required provider save or service_role role-read privileges were not preserved.';
  END IF;

  -- has_column_privilege includes grants inherited from PUBLIC and role
  -- memberships; compare every real column to the exact saveProfile allowlists.
  FOR v_profile_column IN
    SELECT attname
    FROM pg_attribute
    WHERE attrelid = 'public.provider_profiles'::regclass
      AND attnum > 0
      AND NOT attisdropped
  LOOP
    IF has_column_privilege(
         'authenticated',
         'public.provider_profiles',
         v_profile_column::text,
         'INSERT'
       )
       IS DISTINCT FROM (v_profile_column::text = ANY(v_insert_columns))
       OR has_column_privilege(
         'authenticated',
         'public.provider_profiles',
         v_profile_column::text,
         'UPDATE'
       )
       IS DISTINCT FROM (v_profile_column::text = ANY(v_update_columns)) THEN
      RAISE EXCEPTION
        'Effective authenticated write privileges do not match the saveProfile allowlist for provider_profiles column %.',
        v_profile_column;
    END IF;
  END LOOP;
END;
$postflight$;

-- RLS policies and all SELECT privileges are intentionally left unchanged.
-- Safe rollback/recovery: the following grants restore the required provider
-- saveProfile functionality without restoring user_id updates, is_published
-- writes, DELETE/TRUNCATE, or any of the reported anon/user_roles writes:
-- GRANT INSERT (
--   user_id, full_name, business_name, phone, location, category_ids,
--   years_experience, biography, service_areas, availability, working_hours,
--   profile_image_url
-- ) ON TABLE public.provider_profiles TO authenticated;
-- GRANT UPDATE (
--   full_name, business_name, phone, location, category_ids, years_experience,
--   biography, service_areas, availability, working_hours, profile_image_url
-- ) ON TABLE public.provider_profiles TO authenticated;
-- For an exact ACL rollback, first compare against a captured pre-migration ACL
-- snapshot. The reported original anon and user_roles write grants are unsafe
-- and must not be blindly restored.

COMMIT;
