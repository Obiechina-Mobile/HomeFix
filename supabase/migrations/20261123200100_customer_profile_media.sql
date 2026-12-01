BEGIN;

DO $preflight$
DECLARE
  v_profiles_has_rls boolean;
  v_objects_has_rls boolean;
  v_profile_update_policy record;
  v_policy_expression text;
  v_normalized_expression text;
  v_policy_terms text[];
  v_required_term text;
  v_required_profile_terms text[] := ARRAY[
    'id=auth.uid'
  ];
BEGIN
  IF to_regclass('public.profiles') IS NULL
     OR to_regclass('storage.buckets') IS NULL
     OR to_regclass('storage.objects') IS NULL
     OR to_regprocedure('storage.foldername(text)') IS NULL
     OR to_regprocedure('public.homefix_user_has_role(text)') IS NULL
     OR to_regrole('anon') IS NULL
     OR to_regrole('authenticated') IS NULL THEN
    RAISE EXCEPTION
      'Customer profile media prerequisites are missing; inspect the HomeFix account and Storage foundations.';
  END IF;

  IF NOT EXISTS (
    SELECT 1
    FROM pg_catalog.pg_attribute
    WHERE attrelid = to_regclass('public.profiles')
      AND attname = 'avatar_url'
      AND atttypid = 'text'::regtype
      AND attnotnull IS FALSE
      AND attnum > 0
      AND NOT attisdropped
  ) THEN
    RAISE EXCEPTION
      'public.profiles.avatar_url must be a nullable text column; reconcile the schema before continuing.';
  END IF;

  SELECT relrowsecurity
  INTO v_profiles_has_rls
  FROM pg_catalog.pg_class
  WHERE oid = to_regclass('public.profiles');

  SELECT relrowsecurity
  INTO v_objects_has_rls
  FROM pg_catalog.pg_class
  WHERE oid = to_regclass('storage.objects');

  IF v_profiles_has_rls IS DISTINCT FROM true
     OR v_objects_has_rls IS DISTINCT FROM true THEN
    RAISE EXCEPTION
      'RLS must already be enabled on public.profiles and storage.objects.';
  END IF;

  SELECT policy.policyname, policy.permissive, policy.roles,
         policy.qual, policy.with_check
  INTO v_profile_update_policy
  FROM pg_catalog.pg_policies AS policy
  WHERE policy.schemaname = 'public'
    AND policy.tablename = 'profiles'
    AND policy.policyname = 'Users can update own profile'
    AND policy.cmd = 'UPDATE';

  IF NOT FOUND
     OR v_profile_update_policy.permissive <> 'PERMISSIVE'
     OR v_profile_update_policy.roles
       IS DISTINCT FROM ARRAY['authenticated'::name]
     OR v_profile_update_policy.qual IS NULL
     OR v_profile_update_policy.with_check IS NULL THEN
    RAISE EXCEPTION
      'The customer-owned profiles update policy is missing or incompatible.';
  END IF;

  FOREACH v_policy_expression IN ARRAY ARRAY[
    v_profile_update_policy.qual,
    v_profile_update_policy.with_check
  ]
  LOOP
    IF v_policy_expression ~* '(^|[^[:alnum:]_])OR([^[:alnum:]_]|$)'
       OR v_policy_expression ~* '(^|[^[:alnum:]_])NOT([^[:alnum:]_]|$)' THEN
      RAISE EXCEPTION
        'The customer-owned profiles update policy does not enforce row ownership.';
    END IF;

    v_normalized_expression := pg_catalog.lower(v_policy_expression);
    v_normalized_expression := pg_catalog.regexp_replace(
      v_normalized_expression,
      '\(?[[:space:]]*select[[:space:]]+auth\.uid\(\)([[:space:]]+as[[:space:]]+[a-z_][a-z0-9_]*)?[[:space:]]*\)?',
      'auth.uid',
      'g'
    );
    v_normalized_expression := pg_catalog.regexp_replace(
      v_normalized_expression,
      '::[a-z_][a-z0-9_.]*',
      '',
      'g'
    );
    v_normalized_expression := pg_catalog.regexp_replace(
      v_normalized_expression,
      '([a-z_][a-z0-9_]*\.)+homefix_user_has_role',
      'homefix_user_has_role',
      'g'
    );
    v_normalized_expression := pg_catalog.regexp_replace(
      v_normalized_expression,
      '([a-z_][a-z0-9_]*\.)*id=auth\.uid',
      'id=auth.uid',
      'g'
    );
    v_normalized_expression := pg_catalog.regexp_replace(
      v_normalized_expression,
      '[[:space:]()]',
      '',
      'g'
    );
    v_normalized_expression := pg_catalog.regexp_replace(
      v_normalized_expression,
      'auth\.uid=id',
      'id=auth.uid',
      'g'
    );
    v_policy_terms := pg_catalog.string_to_array(
      v_normalized_expression,
      'and'
    );

    FOREACH v_required_term IN ARRAY v_required_profile_terms
    LOOP
      IF NOT (v_required_term = ANY(v_policy_terms)) THEN
        RAISE EXCEPTION
          'The customer-owned profiles update policy does not enforce row ownership.';
      END IF;
    END LOOP;
  END LOOP;

  IF EXISTS (
    SELECT 1
    FROM pg_catalog.pg_policies AS policy
    WHERE policy.schemaname = 'public'
      AND policy.tablename = 'profiles'
      AND policy.cmd IN ('UPDATE', 'ALL')
      AND policy.permissive = 'PERMISSIVE'
      AND policy.policyname <> v_profile_update_policy.policyname
      AND EXISTS (
        SELECT 1
        FROM pg_catalog.unnest(policy.roles) AS target_role(role_name)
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
      'An additional permissive profiles UPDATE or ALL policy applies to authenticated users.';
  END IF;

  IF EXISTS (
    SELECT 1
    FROM storage.buckets
    WHERE id = 'homefix-customer-profile-media'
  ) THEN
    RAISE EXCEPTION
      'Bucket homefix-customer-profile-media already exists; reconcile it instead of replacing its configuration.';
  END IF;

  IF EXISTS (
    SELECT 1
    FROM pg_catalog.pg_policies
    WHERE schemaname = 'storage'
      AND tablename = 'objects'
      AND policyname IN (
        'customer_profile_media_upload_own',
        'customer_profile_media_read_own',
        'customer_profile_media_delete_own',
        'customer_profile_media_upload_fence_authenticated',
        'customer_profile_media_upload_fence_anon',
        'customer_profile_media_read_fence_authenticated',
        'customer_profile_media_read_fence_anon',
        'customer_profile_media_update_fence_authenticated',
        'customer_profile_media_update_fence_anon',
        'customer_profile_media_delete_fence_authenticated',
        'customer_profile_media_delete_fence_anon'
      )
  ) THEN
    RAISE EXCEPTION
      'A customer profile media policy name already exists; inspect and reconcile it before continuing.';
  END IF;
END;
$preflight$;

GRANT UPDATE (avatar_url)
  ON TABLE public.profiles
  TO authenticated;

INSERT INTO storage.buckets (
  id,
  name,
  public,
  allowed_mime_types,
  file_size_limit
)
VALUES (
  'homefix-customer-profile-media',
  'homefix-customer-profile-media',
  false,
  ARRAY['image/jpeg', 'image/png', 'image/webp'],
  10485760
);

CREATE POLICY customer_profile_media_upload_own
  ON storage.objects
  AS PERMISSIVE
  FOR INSERT
  TO authenticated
  WITH CHECK (
    bucket_id = 'homefix-customer-profile-media'
    AND (storage.foldername(name))[1] = (SELECT auth.uid())::text
    AND (storage.foldername(name))[2] = 'profile'
    AND split_part(name, '/', 3) <> ''
    AND split_part(name, '/', 4) = ''
    AND public.homefix_user_has_role('customer')
  );

CREATE POLICY customer_profile_media_read_own
  ON storage.objects
  AS PERMISSIVE
  FOR SELECT
  TO authenticated
  USING (
    bucket_id = 'homefix-customer-profile-media'
    AND (storage.foldername(name))[1] = (SELECT auth.uid())::text
    AND (storage.foldername(name))[2] = 'profile'
    AND split_part(name, '/', 3) <> ''
    AND split_part(name, '/', 4) = ''
    AND public.homefix_user_has_role('customer')
  );

CREATE POLICY customer_profile_media_delete_own
  ON storage.objects
  AS PERMISSIVE
  FOR DELETE
  TO authenticated
  USING (
    bucket_id = 'homefix-customer-profile-media'
    AND (storage.foldername(name))[1] = (SELECT auth.uid())::text
    AND (storage.foldername(name))[2] = 'profile'
    AND split_part(name, '/', 3) <> ''
    AND split_part(name, '/', 4) = ''
    AND public.homefix_user_has_role('customer')
  );

CREATE POLICY customer_profile_media_upload_fence_authenticated
  ON storage.objects
  AS RESTRICTIVE
  FOR INSERT
  TO authenticated
  WITH CHECK (
    bucket_id <> 'homefix-customer-profile-media'
    OR (
      (storage.foldername(name))[1] = (SELECT auth.uid())::text
      AND (storage.foldername(name))[2] = 'profile'
      AND split_part(name, '/', 3) <> ''
      AND split_part(name, '/', 4) = ''
      AND public.homefix_user_has_role('customer')
    )
  );

CREATE POLICY customer_profile_media_upload_fence_anon
  ON storage.objects
  AS RESTRICTIVE
  FOR INSERT
  TO anon
  WITH CHECK (bucket_id <> 'homefix-customer-profile-media');

CREATE POLICY customer_profile_media_read_fence_authenticated
  ON storage.objects
  AS RESTRICTIVE
  FOR SELECT
  TO authenticated
  USING (
    bucket_id <> 'homefix-customer-profile-media'
    OR (
      (storage.foldername(name))[1] = (SELECT auth.uid())::text
      AND (storage.foldername(name))[2] = 'profile'
      AND split_part(name, '/', 3) <> ''
      AND split_part(name, '/', 4) = ''
      AND public.homefix_user_has_role('customer')
    )
  );

CREATE POLICY customer_profile_media_read_fence_anon
  ON storage.objects
  AS RESTRICTIVE
  FOR SELECT
  TO anon
  USING (bucket_id <> 'homefix-customer-profile-media');

CREATE POLICY customer_profile_media_update_fence_authenticated
  ON storage.objects
  AS RESTRICTIVE
  FOR UPDATE
  TO authenticated
  USING (bucket_id <> 'homefix-customer-profile-media')
  WITH CHECK (bucket_id <> 'homefix-customer-profile-media');

CREATE POLICY customer_profile_media_update_fence_anon
  ON storage.objects
  AS RESTRICTIVE
  FOR UPDATE
  TO anon
  USING (bucket_id <> 'homefix-customer-profile-media')
  WITH CHECK (bucket_id <> 'homefix-customer-profile-media');

CREATE POLICY customer_profile_media_delete_fence_authenticated
  ON storage.objects
  AS RESTRICTIVE
  FOR DELETE
  TO authenticated
  USING (
    bucket_id <> 'homefix-customer-profile-media'
    OR (
      (storage.foldername(name))[1] = (SELECT auth.uid())::text
      AND (storage.foldername(name))[2] = 'profile'
      AND split_part(name, '/', 3) <> ''
      AND split_part(name, '/', 4) = ''
      AND public.homefix_user_has_role('customer')
    )
  );

CREATE POLICY customer_profile_media_delete_fence_anon
  ON storage.objects
  AS RESTRICTIVE
  FOR DELETE
  TO anon
  USING (bucket_id <> 'homefix-customer-profile-media');

COMMIT;
