-- HomeFix admin and marketplace completion migration
-- Ordered local migrations plus additive admin extensions.
-- Requires the account, verification, and customer-address foundations.
-- Excludes production_readiness_reconciliation because it replaces Auth triggers.
BEGIN;

-- BEGIN SOURCE MIGRATION: 20261122134000_bookings_database_foundation.sql

DO $preflight$
DECLARE
  provider_profiles_table regclass := to_regclass('public.provider_profiles');
  user_roles_table regclass := to_regclass('public.user_roles');
  verification_requests_table regclass :=
    to_regclass('public.provider_verification_requests');
  provider_user_id_attnum smallint;
BEGIN
  IF to_regclass('auth.users') IS NULL THEN
    RAISE EXCEPTION 'Required table auth.users was not found.';
  END IF;

  IF provider_profiles_table IS NULL THEN
    RAISE EXCEPTION 'Required table public.provider_profiles was not found.';
  END IF;

  SELECT attnum
  INTO provider_user_id_attnum
  FROM pg_attribute
  WHERE attrelid = provider_profiles_table
    AND attname = 'user_id'
    AND atttypid = 'uuid'::regtype
    AND NOT attisdropped;

  IF provider_user_id_attnum IS NULL THEN
    RAISE EXCEPTION
      'Expected public.provider_profiles.user_id to exist with type uuid.';
  END IF;

  IF NOT EXISTS (
    SELECT 1
    FROM pg_index
    WHERE indrelid = provider_profiles_table
      AND indisunique
      AND indisvalid
      AND indpred IS NULL
      AND indexprs IS NULL
      AND indnkeyatts = 1
      AND indkey[0] = provider_user_id_attnum
  ) THEN
    RAISE EXCEPTION
      'Expected public.provider_profiles.user_id to have a single-column unique constraint or index.';
  END IF;

  IF NOT EXISTS (
    SELECT 1
    FROM pg_attribute
    WHERE attrelid = provider_profiles_table
      AND attname = 'is_published'
      AND atttypid = 'boolean'::regtype
      AND NOT attisdropped
  ) THEN
    RAISE EXCEPTION
      'Expected public.provider_profiles.is_published to exist with type boolean.';
  END IF;

  IF NOT EXISTS (
    SELECT 1
    FROM pg_attribute
    WHERE attrelid = provider_profiles_table
      AND attname = 'category_ids'
      AND atttypid = 'text[]'::regtype
      AND NOT attisdropped
  ) THEN
    RAISE EXCEPTION
      'Expected public.provider_profiles.category_ids to exist with type text[].';
  END IF;

  IF user_roles_table IS NULL
     OR NOT EXISTS (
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

  IF verification_requests_table IS NULL
     OR NOT EXISTS (
       SELECT 1
       FROM information_schema.columns
       WHERE table_schema = 'public'
         AND table_name = 'provider_verification_requests'
         AND column_name = 'id'
         AND data_type = 'uuid'
     )
     OR NOT EXISTS (
       SELECT 1
       FROM information_schema.columns
       WHERE table_schema = 'public'
         AND table_name = 'provider_verification_requests'
         AND column_name = 'provider_user_id'
         AND data_type = 'uuid'
     )
     OR NOT EXISTS (
       SELECT 1
       FROM information_schema.columns
       WHERE table_schema = 'public'
         AND table_name = 'provider_verification_requests'
         AND column_name = 'status'
         AND data_type = 'text'
     )
     OR NOT EXISTS (
       SELECT 1
       FROM information_schema.columns
       WHERE table_schema = 'public'
         AND table_name = 'provider_verification_requests'
         AND column_name = 'submitted_at'
         AND data_type = 'timestamp with time zone'
     ) THEN
    RAISE EXCEPTION
      'Expected public.provider_verification_requests with provider_user_id, status, and submitted_at columns.';
  END IF;

  IF to_regclass('public.bookings') IS NOT NULL THEN
    RAISE EXCEPTION
      'public.bookings already exists; inspect it before applying this migration.';
  END IF;
END;
$preflight$;

CREATE TABLE public.bookings (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  customer_id uuid NOT NULL
    REFERENCES auth.users (id)
    ON DELETE CASCADE,
  provider_id uuid NOT NULL
    REFERENCES public.provider_profiles (user_id)
    ON DELETE RESTRICT,
  category_id text NOT NULL,
  description text NOT NULL,
  instructions text,
  service_address text NOT NULL,
  preferred_date date NOT NULL,
  preferred_time time NOT NULL,
  status text NOT NULL DEFAULT 'pending',
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT bookings_category_id_check
    CHECK (char_length(btrim(category_id)) BETWEEN 1 AND 100),
  CONSTRAINT bookings_description_check
    CHECK (char_length(btrim(description)) BETWEEN 1 AND 5000),
  CONSTRAINT bookings_instructions_check
    CHECK (
      instructions IS NULL
      OR char_length(instructions) <= 5000
    ),
  CONSTRAINT bookings_service_address_check
    CHECK (char_length(btrim(service_address)) BETWEEN 1 AND 1000),
  CONSTRAINT bookings_status_check
    CHECK (
      status IN (
        'pending',
        'accepted',
        'rejected',
        'in_progress',
        'completed',
        'cancelled'
      )
    )
);

CREATE INDEX bookings_customer_history_idx
  ON public.bookings (customer_id, created_at DESC);

CREATE INDEX bookings_provider_queue_idx
  ON public.bookings (provider_id, status, preferred_date, preferred_time);

CREATE FUNCTION public.set_booking_updated_at()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = pg_catalog
AS $function$
BEGIN
  NEW.updated_at := pg_catalog.now();
  RETURN NEW;
END;
$function$;

REVOKE ALL ON FUNCTION public.set_booking_updated_at()
  FROM PUBLIC, anon, authenticated, service_role;

CREATE TRIGGER bookings_set_updated_at
  BEFORE UPDATE ON public.bookings
  FOR EACH ROW
  EXECUTE FUNCTION public.set_booking_updated_at();

CREATE FUNCTION public.lock_provider_verification_eligibility()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = pg_catalog
AS $function$
DECLARE
  v_old_provider_id uuid;
  v_new_provider_id uuid;
BEGIN
  IF TG_OP <> 'INSERT' THEN
    v_old_provider_id := OLD.provider_user_id;
  END IF;
  IF TG_OP <> 'DELETE' THEN
    v_new_provider_id := NEW.provider_user_id;
  END IF;

  IF v_old_provider_id IS NOT NULL
     AND v_new_provider_id IS NOT NULL
     AND v_old_provider_id <> v_new_provider_id THEN
    IF v_old_provider_id < v_new_provider_id THEN
      PERFORM pg_catalog.pg_advisory_xact_lock(
        pg_catalog.hashtextextended(
          'homefix.provider-booking-eligibility:' || v_old_provider_id::text,
          0
        )
      );
      PERFORM pg_catalog.pg_advisory_xact_lock(
        pg_catalog.hashtextextended(
          'homefix.provider-booking-eligibility:' || v_new_provider_id::text,
          0
        )
      );
    ELSE
      PERFORM pg_catalog.pg_advisory_xact_lock(
        pg_catalog.hashtextextended(
          'homefix.provider-booking-eligibility:' || v_new_provider_id::text,
          0
        )
      );
      PERFORM pg_catalog.pg_advisory_xact_lock(
        pg_catalog.hashtextextended(
          'homefix.provider-booking-eligibility:' || v_old_provider_id::text,
          0
        )
      );
    END IF;
  ELSE
    PERFORM pg_catalog.pg_advisory_xact_lock(
      pg_catalog.hashtextextended(
        'homefix.provider-booking-eligibility:' ||
          COALESCE(v_new_provider_id, v_old_provider_id)::text,
        0
      )
    );
  END IF;

  IF TG_OP = 'DELETE' THEN
    RETURN OLD;
  END IF;
  RETURN NEW;
END;
$function$;

REVOKE ALL ON FUNCTION public.lock_provider_verification_eligibility()
  FROM PUBLIC, anon, authenticated, service_role;

CREATE TRIGGER provider_verification_booking_eligibility_lock
  BEFORE INSERT OR UPDATE OR DELETE
  ON public.provider_verification_requests
  FOR EACH ROW
  EXECUTE FUNCTION public.lock_provider_verification_eligibility();

ALTER TABLE public.bookings
  ENABLE ROW LEVEL SECURITY;

-- Mobile and admin clients use authenticated anon-key sessions. No existing
-- booking path uses service_role; its edge function only reads account details
-- and roles, so it does not need direct access to booking rows or write access.
REVOKE ALL ON TABLE public.bookings
  FROM PUBLIC, anon, authenticated, service_role;
GRANT SELECT ON TABLE public.bookings TO authenticated;

CREATE POLICY bookings_read_own_customer
  ON public.bookings
  FOR SELECT
  TO authenticated
  USING (
    customer_id = (SELECT auth.uid())
    AND EXISTS (
      SELECT 1
      FROM public.user_roles AS ur
      WHERE ur.user_id = (SELECT auth.uid())
        AND ur.role::text = 'customer'
    )
  );

CREATE POLICY bookings_read_assigned_provider
  ON public.bookings
  FOR SELECT
  TO authenticated
  USING (
    provider_id = (SELECT auth.uid())
    AND EXISTS (
      SELECT 1
      FROM public.user_roles AS ur
      WHERE ur.user_id = (SELECT auth.uid())
        AND ur.role::text = 'provider'
    )
  );

CREATE POLICY bookings_read_admin
  ON public.bookings
  FOR SELECT
  TO authenticated
  USING (
    EXISTS (
      SELECT 1
      FROM public.user_roles AS ur
      WHERE ur.user_id = (SELECT auth.uid())
        AND ur.role::text = 'admin'
    )
  );

CREATE FUNCTION public.create_customer_booking(
  p_provider_id uuid,
  p_category_id text,
  p_description text,
  p_instructions text,
  p_service_address text,
  p_preferred_date date,
  p_preferred_time time
)
RETURNS public.bookings
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog
AS $function$
DECLARE
  v_customer_id uuid := auth.uid();
  v_provider_category_ids text[];
  v_verification_status text;
  v_booking public.bookings%ROWTYPE;
BEGIN
  IF v_customer_id IS NULL
     OR NOT EXISTS (
       SELECT 1
       FROM public.user_roles AS ur
       WHERE ur.user_id = v_customer_id
         AND ur.role::text = 'customer'
     ) THEN
    RAISE EXCEPTION 'An authenticated customer account is required.'
      USING ERRCODE = '42501';
  END IF;

  IF p_provider_id IS NULL
     OR p_category_id IS NULL
     OR pg_catalog.btrim(p_category_id) = ''
     OR p_description IS NULL
     OR pg_catalog.btrim(p_description) = ''
     OR p_service_address IS NULL
     OR pg_catalog.btrim(p_service_address) = ''
     OR p_preferred_date IS NULL
     OR p_preferred_time IS NULL THEN
    RAISE EXCEPTION 'All required booking details must be provided.'
      USING ERRCODE = '22023';
  END IF;

  SELECT profile.category_ids
  INTO v_provider_category_ids
  FROM public.provider_profiles AS profile
  WHERE profile.user_id = p_provider_id
    AND profile.is_published IS TRUE
  FOR SHARE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'The selected provider is not available for bookings.'
      USING ERRCODE = 'P0002';
  END IF;

  -- Lock the current request before taking the advisory lock. Verification
  -- updates already hold their row lock before their BEFORE trigger runs.
  SELECT request.status
  INTO v_verification_status
  FROM public.provider_verification_requests AS request
  WHERE request.provider_user_id = p_provider_id
  ORDER BY request.submitted_at DESC, request.id DESC
  LIMIT 1
  FOR SHARE;

  PERFORM pg_catalog.pg_advisory_xact_lock(
    pg_catalog.hashtextextended(
      'homefix.provider-booking-eligibility:' || p_provider_id::text,
      0
    )
  );

  SELECT request.status
  INTO v_verification_status
  FROM public.provider_verification_requests AS request
  WHERE request.provider_user_id = p_provider_id
  ORDER BY request.submitted_at DESC, request.id DESC
  LIMIT 1
  FOR SHARE;

  IF v_verification_status IS DISTINCT FROM 'approved' THEN
    RAISE EXCEPTION 'The selected provider is not approved for bookings.'
      USING ERRCODE = '42501';
  END IF;

  IF NOT COALESCE(
    p_category_id = ANY(v_provider_category_ids),
    false
  ) THEN
    RAISE EXCEPTION 'The selected provider does not offer this category.'
      USING ERRCODE = '22023';
  END IF;

  INSERT INTO public.bookings (
    customer_id,
    provider_id,
    category_id,
    description,
    instructions,
    service_address,
    preferred_date,
    preferred_time,
    status
  )
  VALUES (
    v_customer_id,
    p_provider_id,
    p_category_id,
    p_description,
    p_instructions,
    p_service_address,
    p_preferred_date,
    p_preferred_time,
    'pending'
  )
  RETURNING *
  INTO v_booking;

  RETURN v_booking;
END;
$function$;

REVOKE ALL ON FUNCTION public.create_customer_booking(
  uuid, text, text, text, text, date, time
) FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.create_customer_booking(
  uuid, text, text, text, text, date, time
) TO authenticated;

CREATE FUNCTION public.update_booking_status(
  p_booking_id uuid,
  p_new_status text
)
RETURNS public.bookings
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog
AS $function$
DECLARE
  v_actor_id uuid := auth.uid();
  v_booking public.bookings%ROWTYPE;
  v_is_admin boolean;
  v_is_customer boolean;
  v_is_provider boolean;
  v_transition_allowed boolean := false;
BEGIN
  IF v_actor_id IS NULL THEN
    RAISE EXCEPTION 'An authenticated account is required.'
      USING ERRCODE = '42501';
  END IF;

  IF p_new_status IS NULL
     OR p_new_status NOT IN (
       'pending',
       'accepted',
       'rejected',
       'in_progress',
       'completed',
       'cancelled'
     ) THEN
    RAISE EXCEPTION 'The requested booking status is not supported.'
      USING ERRCODE = '22023';
  END IF;

  SELECT
    EXISTS (
      SELECT 1
      FROM public.user_roles AS ur
      WHERE ur.user_id = v_actor_id
        AND ur.role::text = 'admin'
    ),
    EXISTS (
      SELECT 1
      FROM public.user_roles AS ur
      WHERE ur.user_id = v_actor_id
        AND ur.role::text = 'customer'
    ),
    EXISTS (
      SELECT 1
      FROM public.user_roles AS ur
      WHERE ur.user_id = v_actor_id
        AND ur.role::text = 'provider'
    )
  INTO v_is_admin, v_is_customer, v_is_provider;

  SELECT booking.*
  INTO v_booking
  FROM public.bookings AS booking
  WHERE booking.id = p_booking_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'The booking was not found.'
      USING ERRCODE = 'P0002';
  END IF;

  IF v_is_admin THEN
    v_transition_allowed :=
      CASE v_booking.status
        WHEN 'pending' THEN p_new_status IN ('accepted', 'rejected', 'cancelled')
        WHEN 'accepted' THEN p_new_status IN ('in_progress', 'cancelled')
        WHEN 'in_progress' THEN p_new_status IN ('completed', 'cancelled')
        ELSE false
      END;
  ELSIF v_is_customer
        AND v_booking.customer_id = v_actor_id
        AND p_new_status = 'cancelled' THEN
    v_transition_allowed := v_booking.status IN ('pending', 'accepted');
  ELSIF v_is_provider
        AND v_booking.provider_id = v_actor_id THEN
    v_transition_allowed :=
      CASE v_booking.status
        WHEN 'pending' THEN p_new_status IN ('accepted', 'rejected')
        WHEN 'accepted' THEN p_new_status = 'in_progress'
        WHEN 'in_progress' THEN p_new_status = 'completed'
        ELSE false
      END;
  END IF;

  IF NOT v_transition_allowed THEN
    RAISE EXCEPTION
      'The caller is not allowed to make this booking status transition.'
      USING ERRCODE = '42501';
  END IF;

  UPDATE public.bookings
  SET status = p_new_status
  WHERE id = p_booking_id
  RETURNING *
  INTO v_booking;

  RETURN v_booking;
END;
$function$;

REVOKE ALL ON FUNCTION public.update_booking_status(uuid, text)
  FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.update_booking_status(uuid, text)
  TO authenticated;

-- END SOURCE MIGRATION: 20261122134000_bookings_database_foundation.sql

-- BEGIN SOURCE MIGRATION: 20261122143200_provider_role_permissions_lockdown.sql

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


-- END SOURCE MIGRATION: 20261122143200_provider_role_permissions_lockdown.sql

-- BEGIN SOURCE MIGRATION: 20261122163000_booking_runtime_support.sql

DO $preflight$
BEGIN
  IF to_regclass('public.bookings') IS NULL THEN
    RAISE EXCEPTION
      'public.bookings is missing; apply the bookings foundation migration first.';
  END IF;
  IF to_regclass('public.profiles') IS NULL
     OR NOT EXISTS (
       SELECT 1
       FROM information_schema.columns
       WHERE table_schema = 'public'
         AND table_name = 'profiles'
         AND column_name = 'id'
         AND data_type = 'uuid'
     )
     OR NOT EXISTS (
       SELECT 1
       FROM information_schema.columns
       WHERE table_schema = 'public'
         AND table_name = 'profiles'
         AND column_name = 'full_name'
     )
     OR NOT EXISTS (
       SELECT 1
       FROM information_schema.columns
       WHERE table_schema = 'public'
         AND table_name = 'profiles'
         AND column_name = 'phone'
     ) THEN
    RAISE EXCEPTION
      'Expected public.profiles(id uuid, full_name, phone) for provider booking details.';
  END IF;
  IF to_regprocedure(
    'public.create_customer_booking(uuid,text,text,text,text,date,time)'
  ) IS NULL THEN
    RAISE EXCEPTION
      'The bookings foundation creation RPC was not found.';
  END IF;
  IF to_regprocedure('public.update_booking_status(uuid,text)') IS NULL THEN
    RAISE EXCEPTION
      'The bookings foundation status update RPC was not found.';
  END IF;
  IF NOT EXISTS (
    SELECT 1
    FROM pg_class
    WHERE oid = 'public.bookings'::regclass
      AND relrowsecurity
  ) THEN
    RAISE EXCEPTION
      'Row-level security must remain enabled on public.bookings.';
  END IF;
  IF NOT EXISTS (
    SELECT 1
    FROM pg_publication
    WHERE pubname = 'supabase_realtime'
  ) THEN
    RAISE EXCEPTION
      'The Supabase supabase_realtime publication is required for live booking updates.';
  END IF;
  IF EXISTS (
    SELECT 1
    FROM pg_attribute
    WHERE attrelid = 'public.bookings'::regclass
      AND attname = 'request_id'
      AND atttypid <> 'uuid'::regtype
      AND NOT attisdropped
  ) THEN
    RAISE EXCEPTION
      'public.bookings.request_id exists but is not uuid.';
  END IF;
END;
$preflight$;

ALTER TABLE public.bookings
  ADD COLUMN IF NOT EXISTS request_id uuid;

CREATE UNIQUE INDEX IF NOT EXISTS bookings_customer_request_id_unique
  ON public.bookings (customer_id, request_id)
  WHERE request_id IS NOT NULL;

REVOKE ALL ON FUNCTION public.create_customer_booking(
  uuid, text, text, text, text, date, time
) FROM PUBLIC, anon, authenticated, service_role;

CREATE OR REPLACE FUNCTION public.create_customer_booking(
  p_provider_id uuid,
  p_category_id text,
  p_description text,
  p_instructions text,
  p_service_address text,
  p_preferred_date date,
  p_preferred_time time,
  p_request_id uuid
)
RETURNS public.bookings
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog
AS $function$
DECLARE
  v_customer_id uuid := auth.uid();
  v_provider_category_ids text[];
  v_verification_status text;
  v_booking public.bookings%ROWTYPE;
BEGIN
  IF v_customer_id IS NULL
     OR NOT EXISTS (
       SELECT 1
       FROM public.user_roles AS ur
       WHERE ur.user_id = v_customer_id
         AND ur.role::text = 'customer'
     ) THEN
    RAISE EXCEPTION 'An authenticated customer account is required.'
      USING ERRCODE = '42501';
  END IF;

  IF p_request_id IS NULL
     OR p_provider_id IS NULL
     OR p_category_id IS NULL
     OR pg_catalog.char_length(pg_catalog.btrim(p_category_id)) NOT BETWEEN 1 AND 100
     OR p_description IS NULL
     OR pg_catalog.char_length(pg_catalog.btrim(p_description)) NOT BETWEEN 10 AND 5000
     OR p_instructions IS NOT NULL
        AND pg_catalog.char_length(p_instructions) > 5000
     OR p_service_address IS NULL
     OR pg_catalog.char_length(pg_catalog.btrim(p_service_address)) NOT BETWEEN 8 AND 1000
     OR p_preferred_date IS NULL
     OR p_preferred_date < CURRENT_DATE
     OR p_preferred_time IS NULL THEN
    RAISE EXCEPTION 'The booking details are invalid or incomplete.'
      USING ERRCODE = '22023';
  END IF;

  SELECT booking.*
  INTO v_booking
  FROM public.bookings AS booking
  WHERE booking.customer_id = v_customer_id
    AND booking.request_id = p_request_id
  FOR UPDATE;

  IF FOUND THEN
    IF v_booking.provider_id IS DISTINCT FROM p_provider_id
       OR v_booking.category_id IS DISTINCT FROM pg_catalog.btrim(p_category_id)
       OR v_booking.description IS DISTINCT FROM pg_catalog.btrim(p_description)
       OR v_booking.instructions IS DISTINCT FROM NULLIF(pg_catalog.btrim(p_instructions), '')
       OR v_booking.service_address IS DISTINCT FROM pg_catalog.btrim(p_service_address)
       OR v_booking.preferred_date IS DISTINCT FROM p_preferred_date
       OR v_booking.preferred_time IS DISTINCT FROM p_preferred_time THEN
      RAISE EXCEPTION 'This booking request ID was already used for different details.'
        USING ERRCODE = '23505';
    END IF;
    RETURN v_booking;
  END IF;

  SELECT profile.category_ids
  INTO v_provider_category_ids
  FROM public.provider_profiles AS profile
  WHERE profile.user_id = p_provider_id
    AND profile.is_published IS TRUE
  FOR SHARE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'The selected provider is not available for bookings.'
      USING ERRCODE = 'P0002';
  END IF;

  SELECT request.status
  INTO v_verification_status
  FROM public.provider_verification_requests AS request
  WHERE request.provider_user_id = p_provider_id
  ORDER BY request.submitted_at DESC, request.id DESC
  LIMIT 1
  FOR SHARE;

  PERFORM pg_catalog.pg_advisory_xact_lock(
    pg_catalog.hashtextextended(
      'homefix.provider-booking-eligibility:' || p_provider_id::text,
      0
    )
  );

  SELECT request.status
  INTO v_verification_status
  FROM public.provider_verification_requests AS request
  WHERE request.provider_user_id = p_provider_id
  ORDER BY request.submitted_at DESC, request.id DESC
  LIMIT 1
  FOR SHARE;

  IF v_verification_status IS DISTINCT FROM 'approved' THEN
    RAISE EXCEPTION 'The selected provider is not approved for bookings.'
      USING ERRCODE = '42501';
  END IF;

  IF NOT COALESCE(
    pg_catalog.btrim(p_category_id) = ANY(v_provider_category_ids),
    false
  ) THEN
    RAISE EXCEPTION 'The selected provider does not offer this category.'
      USING ERRCODE = '22023';
  END IF;

  INSERT INTO public.bookings (
    customer_id,
    provider_id,
    category_id,
    description,
    instructions,
    service_address,
    preferred_date,
    preferred_time,
    status,
    request_id
  )
  VALUES (
    v_customer_id,
    p_provider_id,
    pg_catalog.btrim(p_category_id),
    pg_catalog.btrim(p_description),
    NULLIF(pg_catalog.btrim(p_instructions), ''),
    pg_catalog.btrim(p_service_address),
    p_preferred_date,
    p_preferred_time,
    'pending',
    p_request_id
  )
  ON CONFLICT (customer_id, request_id)
    WHERE request_id IS NOT NULL
    DO NOTHING
  RETURNING *
  INTO v_booking;

  IF FOUND THEN
    RETURN v_booking;
  END IF;

  SELECT booking.*
  INTO v_booking
  FROM public.bookings AS booking
  WHERE booking.customer_id = v_customer_id
    AND booking.request_id = p_request_id
  FOR UPDATE;

  IF NOT FOUND
     OR v_booking.provider_id IS DISTINCT FROM p_provider_id
     OR v_booking.category_id IS DISTINCT FROM pg_catalog.btrim(p_category_id)
     OR v_booking.description IS DISTINCT FROM pg_catalog.btrim(p_description)
     OR v_booking.instructions IS DISTINCT FROM NULLIF(pg_catalog.btrim(p_instructions), '')
     OR v_booking.service_address IS DISTINCT FROM pg_catalog.btrim(p_service_address)
     OR v_booking.preferred_date IS DISTINCT FROM p_preferred_date
     OR v_booking.preferred_time IS DISTINCT FROM p_preferred_time THEN
    RAISE EXCEPTION 'This booking request ID was already used for different details.'
      USING ERRCODE = '23505';
  END IF;

  RETURN v_booking;
END;
$function$;

REVOKE ALL ON FUNCTION public.create_customer_booking(
  uuid, text, text, text, text, date, time, uuid
) FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.create_customer_booking(
  uuid, text, text, text, text, date, time, uuid
) TO authenticated;

CREATE FUNCTION public.get_provider_bookings()
RETURNS TABLE (
  id uuid,
  customer_id uuid,
  provider_id uuid,
  category_id text,
  description text,
  instructions text,
  service_address text,
  preferred_date date,
  preferred_time time,
  status text,
  created_at timestamptz,
  updated_at timestamptz,
  customer_name text,
  customer_phone text
)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog
AS $function$
DECLARE
  v_provider_id uuid := auth.uid();
BEGIN
  IF v_provider_id IS NULL
     OR NOT EXISTS (
       SELECT 1
       FROM public.user_roles AS ur
       WHERE ur.user_id = v_provider_id
         AND ur.role::text = 'provider'
     ) THEN
    RAISE EXCEPTION 'An authenticated provider account is required.'
      USING ERRCODE = '42501';
  END IF;

  RETURN QUERY
  SELECT
    booking.id,
    booking.customer_id,
    booking.provider_id,
    booking.category_id,
    booking.description,
    booking.instructions,
    booking.service_address,
    booking.preferred_date,
    booking.preferred_time,
    booking.status,
    booking.created_at,
    booking.updated_at,
    profile.full_name,
    profile.phone
  FROM public.bookings AS booking
  LEFT JOIN public.profiles AS profile
    ON profile.id = booking.customer_id
  WHERE booking.provider_id = v_provider_id
  ORDER BY booking.created_at DESC;
END;
$function$;

REVOKE ALL ON FUNCTION public.get_provider_bookings()
  FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.get_provider_bookings()
  TO authenticated;

DO $realtime$
BEGIN
  IF NOT EXISTS (
    SELECT 1
    FROM pg_publication_tables
    WHERE pubname = 'supabase_realtime'
      AND schemaname = 'public'
      AND tablename = 'bookings'
  ) THEN
    EXECUTE 'ALTER PUBLICATION supabase_realtime ADD TABLE public.bookings';
  END IF;
END;
$realtime$;


-- END SOURCE MIGRATION: 20261122163000_booking_runtime_support.sql

-- BEGIN SOURCE MIGRATION: 20261122180000_messaging_media_notifications_publication.sql

DO $preflight$
BEGIN
  IF to_regclass('auth.users') IS NULL
     OR to_regclass('public.user_roles') IS NULL
     OR to_regclass('public.provider_profiles') IS NULL
     OR to_regclass('public.provider_verification_requests') IS NULL
     OR to_regclass('public.bookings') IS NULL
     OR to_regclass('public.profiles') IS NULL
     OR to_regclass('storage.objects') IS NULL
     OR to_regclass('storage.buckets') IS NULL THEN
    RAISE EXCEPTION
      'HomeFix auth, provider, verification, booking, profile, and Storage foundations must be applied first.';
  END IF;
  IF to_regprocedure('public.homefix_user_has_role(text)') IS NULL
     OR to_regprocedure('auth.uid()') IS NULL THEN
    RAISE EXCEPTION 'The HomeFix role helper and auth.uid() are required.';
  END IF;
  IF NOT EXISTS (
    SELECT 1
    FROM information_schema.columns
    WHERE (table_schema, table_name, column_name) IN (
      ('public', 'user_roles', 'user_id'),
      ('public', 'user_roles', 'role'),
      ('public', 'provider_profiles', 'user_id'),
      ('public', 'provider_profiles', 'full_name'),
      ('public', 'provider_profiles', 'profile_image_url'),
      ('public', 'provider_profiles', 'is_published'),
      ('public', 'provider_verification_requests', 'provider_user_id'),
      ('public', 'provider_verification_requests', 'status'),
      ('public', 'provider_verification_requests', 'submitted_at'),
      ('public', 'profiles', 'id'),
      ('public', 'profiles', 'full_name'),
      ('public', 'bookings', 'id'),
      ('public', 'bookings', 'customer_id'),
      ('public', 'bookings', 'provider_id'),
      ('public', 'bookings', 'status')
    )
    GROUP BY table_schema
    HAVING count(*) = 15
  ) THEN
    RAISE EXCEPTION
      'A required HomeFix account, provider, verification, or booking column was not found.';
  END IF;
  IF NOT EXISTS (
    SELECT 1
    FROM pg_class
    WHERE oid = 'storage.objects'::regclass
      AND relrowsecurity
  ) THEN
    RAISE EXCEPTION 'RLS must already be enabled on storage.objects.';
  END IF;
  IF to_regclass('public.conversations') IS NOT NULL
     OR to_regclass('public.conversation_messages') IS NOT NULL
     OR to_regclass('public.notifications') IS NOT NULL
     OR to_regclass('public.provider_portfolio_projects') IS NOT NULL
     OR to_regclass('public.provider_portfolio_media') IS NOT NULL THEN
    RAISE EXCEPTION
      'A HomeFix messaging, notification, or portfolio table already exists; inspect it before applying this migration.';
  END IF;
  IF EXISTS (
    SELECT 1 FROM storage.buckets WHERE id = 'homefix-provider-media'
  ) THEN
    RAISE EXCEPTION
      'The homefix-provider-media bucket already exists; inspect its configuration before applying this migration.';
  END IF;
  IF NOT EXISTS (
    SELECT 1 FROM pg_publication WHERE pubname = 'supabase_realtime'
  ) THEN
    RAISE EXCEPTION 'The Supabase supabase_realtime publication is required.';
  END IF;
END;
$preflight$;

CREATE TABLE public.conversations (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  customer_id uuid NOT NULL REFERENCES auth.users (id) ON DELETE CASCADE,
  provider_id uuid NOT NULL
    REFERENCES public.provider_profiles (user_id) ON DELETE CASCADE,
  booking_id uuid REFERENCES public.bookings (id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  last_message_at timestamptz NOT NULL DEFAULT now(),
  customer_last_read_at timestamptz NOT NULL DEFAULT now(),
  provider_last_read_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT conversations_distinct_participants
    CHECK (customer_id <> provider_id)
);

CREATE UNIQUE INDEX conversations_customer_provider_direct_unique
  ON public.conversations (customer_id, provider_id)
  WHERE booking_id IS NULL;

CREATE UNIQUE INDEX conversations_customer_provider_booking_unique
  ON public.conversations (customer_id, provider_id, booking_id)
  WHERE booking_id IS NOT NULL;

CREATE INDEX conversations_customer_recent_idx
  ON public.conversations (customer_id, last_message_at DESC);

CREATE INDEX conversations_provider_recent_idx
  ON public.conversations (provider_id, last_message_at DESC);

CREATE TABLE public.conversation_messages (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  conversation_id uuid NOT NULL
    REFERENCES public.conversations (id) ON DELETE CASCADE,
  sender_id uuid NOT NULL REFERENCES auth.users (id) ON DELETE CASCADE,
  body text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  read_at timestamptz,
  CONSTRAINT conversation_messages_body_check
    CHECK (char_length(btrim(body)) BETWEEN 1 AND 4000)
);

CREATE INDEX conversation_messages_conversation_created_idx
  ON public.conversation_messages (conversation_id, created_at);

CREATE INDEX conversation_messages_unread_idx
  ON public.conversation_messages (conversation_id, created_at)
  WHERE read_at IS NULL;

CREATE TABLE public.provider_portfolio_projects (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  provider_id uuid NOT NULL
    REFERENCES public.provider_profiles (user_id) ON DELETE CASCADE,
  title text NOT NULL,
  category_id text NOT NULL,
  description text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT provider_portfolio_title_check
    CHECK (char_length(btrim(title)) BETWEEN 1 AND 120),
  CONSTRAINT provider_portfolio_category_check
    CHECK (char_length(btrim(category_id)) BETWEEN 1 AND 100),
  CONSTRAINT provider_portfolio_description_check
    CHECK (char_length(btrim(description)) BETWEEN 8 AND 3000)
);

CREATE INDEX provider_portfolio_projects_provider_created_idx
  ON public.provider_portfolio_projects (provider_id, created_at DESC);

CREATE TABLE public.provider_portfolio_media (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  project_id uuid NOT NULL
    REFERENCES public.provider_portfolio_projects (id) ON DELETE CASCADE,
  storage_path text NOT NULL UNIQUE,
  media_type text NOT NULL CHECK (media_type IN ('image', 'video')),
  sort_order integer NOT NULL DEFAULT 0 CHECK (sort_order >= 0),
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT provider_portfolio_media_storage_path_check
    CHECK (
      storage_path !~ '(^|/)\.\.?(/|$)'
      AND split_part(storage_path, '/', 2) = 'portfolio'
    )
);

CREATE INDEX provider_portfolio_media_project_order_idx
  ON public.provider_portfolio_media (project_id, sort_order);

CREATE TABLE public.notifications (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES auth.users (id) ON DELETE CASCADE,
  notification_type text NOT NULL CHECK (
    notification_type IN (
      'booking_created',
      'booking_updated',
      'verification_submitted',
      'verification_decided',
      'provider_publication',
      'new_message'
    )
  ),
  title text NOT NULL CHECK (char_length(title) BETWEEN 1 AND 120),
  body text NOT NULL CHECK (char_length(body) BETWEEN 1 AND 500),
  booking_id uuid REFERENCES public.bookings (id) ON DELETE SET NULL,
  conversation_id uuid
    REFERENCES public.conversations (id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  read_at timestamptz
);

CREATE INDEX notifications_user_unread_recent_idx
  ON public.notifications (user_id, created_at DESC)
  WHERE read_at IS NULL;

CREATE INDEX notifications_user_recent_idx
  ON public.notifications (user_id, created_at DESC);

ALTER TABLE public.conversations ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.conversation_messages ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.provider_portfolio_projects ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.provider_portfolio_media ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.notifications ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON TABLE public.conversations,
  public.conversation_messages,
  public.provider_portfolio_projects,
  public.provider_portfolio_media,
  public.notifications
FROM PUBLIC, anon, authenticated, service_role;

GRANT SELECT ON TABLE public.conversations,
  public.conversation_messages,
  public.provider_portfolio_projects,
  public.provider_portfolio_media,
  public.notifications
TO authenticated;
GRANT UPDATE (read_at) ON TABLE public.notifications TO authenticated;

CREATE POLICY conversations_read_customer
  ON public.conversations
  FOR SELECT TO authenticated
  USING (
    customer_id = (SELECT auth.uid())
    AND public.homefix_user_has_role('customer')
  );

CREATE POLICY conversations_read_assigned_provider
  ON public.conversations
  FOR SELECT TO authenticated
  USING (
    provider_id = (SELECT auth.uid())
    AND public.homefix_user_has_role('provider')
  );

CREATE POLICY conversations_read_admin_metadata
  ON public.conversations
  FOR SELECT TO authenticated
  USING (public.homefix_user_has_role('admin'));

CREATE POLICY conversation_messages_read_participant
  ON public.conversation_messages
  FOR SELECT TO authenticated
  USING (
    EXISTS (
      SELECT 1
      FROM public.conversations AS conversation
      WHERE conversation.id = conversation_id
        AND (
          (
            conversation.customer_id = (SELECT auth.uid())
            AND public.homefix_user_has_role('customer')
          )
          OR (
            conversation.provider_id = (SELECT auth.uid())
            AND public.homefix_user_has_role('provider')
          )
        )
    )
  );

CREATE POLICY provider_portfolio_projects_read_published
  ON public.provider_portfolio_projects
  FOR SELECT TO authenticated
  USING (
    EXISTS (
      SELECT 1
      FROM public.provider_profiles AS profile
      WHERE profile.user_id = provider_id
        AND profile.is_published IS TRUE
        AND public.homefix_user_has_role('customer')
    )
  );

CREATE POLICY provider_portfolio_projects_read_owner
  ON public.provider_portfolio_projects
  FOR SELECT TO authenticated
  USING (
    provider_id = (SELECT auth.uid())
    AND public.homefix_user_has_role('provider')
  );

CREATE POLICY provider_portfolio_projects_read_admin
  ON public.provider_portfolio_projects
  FOR SELECT TO authenticated
  USING (public.homefix_user_has_role('admin'));

CREATE POLICY provider_portfolio_media_read_published
  ON public.provider_portfolio_media
  FOR SELECT TO authenticated
  USING (
    EXISTS (
      SELECT 1
      FROM public.provider_portfolio_projects AS project
      JOIN public.provider_profiles AS profile
        ON profile.user_id = project.provider_id
      WHERE project.id = project_id
        AND profile.is_published IS TRUE
        AND public.homefix_user_has_role('customer')
    )
  );

CREATE POLICY provider_portfolio_media_read_owner
  ON public.provider_portfolio_media
  FOR SELECT TO authenticated
  USING (
    EXISTS (
      SELECT 1
      FROM public.provider_portfolio_projects AS project
      WHERE project.id = project_id
        AND project.provider_id = (SELECT auth.uid())
        AND public.homefix_user_has_role('provider')
    )
  );

CREATE POLICY provider_portfolio_media_read_admin
  ON public.provider_portfolio_media
  FOR SELECT TO authenticated
  USING (public.homefix_user_has_role('admin'));

CREATE POLICY notifications_read_own
  ON public.notifications
  FOR SELECT TO authenticated
  USING (user_id = (SELECT auth.uid()));

CREATE POLICY notifications_update_own_read_state
  ON public.notifications
  FOR UPDATE TO authenticated
  USING (user_id = (SELECT auth.uid()))
  WITH CHECK (user_id = (SELECT auth.uid()));

CREATE POLICY provider_media_upload_own
  ON storage.objects
  FOR INSERT TO authenticated
  WITH CHECK (
    bucket_id = 'homefix-provider-media'
    AND (storage.foldername(name))[1] = (SELECT auth.uid())::text
    AND (storage.foldername(name))[2] IN ('profile', 'portfolio')
    AND public.homefix_user_has_role('provider')
  );

CREATE POLICY provider_media_read_participant
  ON storage.objects
  FOR SELECT TO authenticated
  USING (
    bucket_id = 'homefix-provider-media'
    AND (
      (storage.foldername(name))[2] IN ('profile', 'portfolio')
      AND (
      (
        (storage.foldername(name))[1] = (SELECT auth.uid())::text
        AND public.homefix_user_has_role('provider')
      )
      OR public.homefix_user_has_role('admin')
      OR EXISTS (
        SELECT 1
        FROM public.provider_profiles AS profile
        WHERE profile.user_id::text = (storage.foldername(name))[1]
          AND profile.is_published IS TRUE
          AND public.homefix_user_has_role('customer')
      )
      )
    )
  );

CREATE POLICY provider_media_delete_own
  ON storage.objects
  FOR DELETE TO authenticated
  USING (
    bucket_id = 'homefix-provider-media'
    AND (storage.foldername(name))[1] = (SELECT auth.uid())::text
    AND public.homefix_user_has_role('provider')
  );

CREATE POLICY provider_media_upload_fence_authenticated
  ON storage.objects
  AS RESTRICTIVE
  FOR INSERT
  TO authenticated
  WITH CHECK (
    bucket_id <> 'homefix-provider-media'
    OR (
      (storage.foldername(name))[1] = (SELECT auth.uid())::text
      AND (storage.foldername(name))[2] IN ('profile', 'portfolio')
      AND public.homefix_user_has_role('provider')
    )
  );

CREATE POLICY provider_media_upload_fence_anon
  ON storage.objects
  AS RESTRICTIVE
  FOR INSERT
  TO anon
  WITH CHECK (bucket_id <> 'homefix-provider-media');

CREATE POLICY provider_media_read_fence_authenticated
  ON storage.objects
  AS RESTRICTIVE
  FOR SELECT
  TO authenticated
  USING (
    bucket_id <> 'homefix-provider-media'
    OR (
      (storage.foldername(name))[2] IN ('profile', 'portfolio')
      AND (
        (
          (storage.foldername(name))[1] = (SELECT auth.uid())::text
          AND public.homefix_user_has_role('provider')
        )
        OR public.homefix_user_has_role('admin')
        OR EXISTS (
          SELECT 1
          FROM public.provider_profiles AS profile
          WHERE profile.user_id::text = (storage.foldername(name))[1]
            AND profile.is_published IS TRUE
            AND public.homefix_user_has_role('customer')
        )
      )
    )
  );

CREATE POLICY provider_media_read_fence_anon
  ON storage.objects
  AS RESTRICTIVE
  FOR SELECT
  TO anon
  USING (bucket_id <> 'homefix-provider-media');

CREATE POLICY provider_media_update_fence_authenticated
  ON storage.objects
  AS RESTRICTIVE
  FOR UPDATE
  TO authenticated
  USING (bucket_id <> 'homefix-provider-media')
  WITH CHECK (bucket_id <> 'homefix-provider-media');

CREATE POLICY provider_media_update_fence_anon
  ON storage.objects
  AS RESTRICTIVE
  FOR UPDATE
  TO anon
  USING (bucket_id <> 'homefix-provider-media')
  WITH CHECK (bucket_id <> 'homefix-provider-media');

CREATE POLICY provider_media_delete_fence_authenticated
  ON storage.objects
  AS RESTRICTIVE
  FOR DELETE
  TO authenticated
  USING (
    bucket_id <> 'homefix-provider-media'
    OR (
      (storage.foldername(name))[1] = (SELECT auth.uid())::text
      AND public.homefix_user_has_role('provider')
    )
  );

CREATE POLICY provider_media_delete_fence_anon
  ON storage.objects
  AS RESTRICTIVE
  FOR DELETE
  TO anon
  USING (bucket_id <> 'homefix-provider-media');

INSERT INTO storage.buckets (
  id,
  name,
  public,
  allowed_mime_types,
  file_size_limit
)
VALUES (
  'homefix-provider-media',
  'homefix-provider-media',
  false,
  ARRAY[
    'image/jpeg',
    'image/png',
    'image/webp',
    'video/mp4',
    'video/quicktime'
  ],
  52428800
);

CREATE FUNCTION public.create_customer_conversation(
  p_provider_id uuid,
  p_booking_id uuid DEFAULT NULL
)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog
AS $function$
DECLARE
  v_customer_id uuid := auth.uid();
  v_conversation_id uuid;
BEGIN
  IF v_customer_id IS NULL
     OR NOT public.homefix_user_has_role('customer') THEN
    RAISE EXCEPTION 'An authenticated customer account is required.'
      USING ERRCODE = '42501';
  END IF;

  IF p_provider_id IS NULL
     OR NOT EXISTS (
       SELECT 1
       FROM public.provider_profiles AS profile
       WHERE profile.user_id = p_provider_id
     ) THEN
    RAISE EXCEPTION 'The selected provider was not found.'
      USING ERRCODE = 'P0002';
  END IF;

  IF p_booking_id IS NOT NULL
     AND NOT EXISTS (
       SELECT 1
       FROM public.bookings AS booking
       WHERE booking.id = p_booking_id
         AND booking.customer_id = v_customer_id
         AND booking.provider_id = p_provider_id
     ) THEN
    RAISE EXCEPTION 'The booking does not belong to this customer-provider pair.'
      USING ERRCODE = '42501';
  END IF;

  IF p_booking_id IS NULL
     AND NOT EXISTS (
       SELECT 1
       FROM public.conversations AS conversation
       WHERE conversation.customer_id = v_customer_id
         AND conversation.provider_id = p_provider_id
         AND conversation.booking_id IS NULL
     )
     AND NOT EXISTS (
       SELECT 1
       FROM public.provider_profiles AS profile
       WHERE profile.user_id = p_provider_id
         AND profile.is_published IS TRUE
     ) THEN
    RAISE EXCEPTION 'A direct conversation can only be started with a published provider.'
      USING ERRCODE = '42501';
  END IF;

  IF p_booking_id IS NULL THEN
    INSERT INTO public.conversations (customer_id, provider_id)
    VALUES (v_customer_id, p_provider_id)
    ON CONFLICT (customer_id, provider_id)
      WHERE booking_id IS NULL
      DO NOTHING;
    SELECT conversation.id
    INTO v_conversation_id
    FROM public.conversations AS conversation
    WHERE conversation.customer_id = v_customer_id
      AND conversation.provider_id = p_provider_id
      AND conversation.booking_id IS NULL;
  ELSE
    INSERT INTO public.conversations (customer_id, provider_id, booking_id)
    VALUES (v_customer_id, p_provider_id, p_booking_id)
    ON CONFLICT (customer_id, provider_id, booking_id)
      WHERE booking_id IS NOT NULL
      DO NOTHING;
    SELECT conversation.id
    INTO v_conversation_id
    FROM public.conversations AS conversation
    WHERE conversation.customer_id = v_customer_id
      AND conversation.provider_id = p_provider_id
      AND conversation.booking_id = p_booking_id;
  END IF;

  RETURN v_conversation_id;
END;
$function$;

CREATE FUNCTION public.list_my_conversations()
RETURNS TABLE (
  conversation_id uuid,
  customer_id uuid,
  provider_id uuid,
  booking_id uuid,
  peer_name text,
  peer_image_path text,
  last_message text,
  last_message_at timestamptz,
  unread_count bigint
)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog
AS $function$
DECLARE
  v_user_id uuid := auth.uid();
BEGIN
  IF v_user_id IS NULL
     OR NOT (
       public.homefix_user_has_role('customer')
       OR public.homefix_user_has_role('provider')
     ) THEN
    RAISE EXCEPTION 'An authenticated customer or provider account is required.'
      USING ERRCODE = '42501';
  END IF;

  IF public.homefix_user_has_role('customer') THEN
    RETURN QUERY
    SELECT
      conversation.id,
      conversation.customer_id,
      conversation.provider_id,
      conversation.booking_id,
      profile.full_name,
      CASE
        WHEN profile.is_published IS TRUE THEN profile.profile_image_url
        ELSE NULL
      END,
      latest.body,
      COALESCE(latest.created_at, conversation.created_at),
      (
        SELECT count(*)
        FROM public.conversation_messages AS message
        WHERE message.conversation_id = conversation.id
          AND message.sender_id <> v_user_id
          AND message.read_at IS NULL
      )
    FROM public.conversations AS conversation
    JOIN public.provider_profiles AS profile
      ON profile.user_id = conversation.provider_id
    LEFT JOIN LATERAL (
      SELECT message.body, message.created_at
      FROM public.conversation_messages AS message
      WHERE message.conversation_id = conversation.id
      ORDER BY message.created_at DESC, message.id DESC
      LIMIT 1
    ) AS latest ON true
    WHERE conversation.customer_id = v_user_id
    ORDER BY COALESCE(latest.created_at, conversation.created_at) DESC;
  ELSE
    RETURN QUERY
    SELECT
      conversation.id,
      conversation.customer_id,
      conversation.provider_id,
      conversation.booking_id,
      COALESCE(profile.full_name, 'Customer'),
      NULL::text,
      latest.body,
      COALESCE(latest.created_at, conversation.created_at),
      (
        SELECT count(*)
        FROM public.conversation_messages AS message
        WHERE message.conversation_id = conversation.id
          AND message.sender_id <> v_user_id
          AND message.read_at IS NULL
      )
    FROM public.conversations AS conversation
    LEFT JOIN public.profiles AS profile
      ON profile.id = conversation.customer_id
    LEFT JOIN LATERAL (
      SELECT message.body, message.created_at
      FROM public.conversation_messages AS message
      WHERE message.conversation_id = conversation.id
      ORDER BY message.created_at DESC, message.id DESC
      LIMIT 1
    ) AS latest ON true
    WHERE conversation.provider_id = v_user_id
    ORDER BY COALESCE(latest.created_at, conversation.created_at) DESC;
  END IF;
END;
$function$;

CREATE FUNCTION public.send_conversation_message(
  p_conversation_id uuid,
  p_body text
)
RETURNS public.conversation_messages
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog
AS $function$
DECLARE
  v_user_id uuid := auth.uid();
  v_conversation public.conversations%ROWTYPE;
  v_message public.conversation_messages%ROWTYPE;
BEGIN
  IF v_user_id IS NULL
     OR p_body IS NULL
     OR pg_catalog.char_length(pg_catalog.btrim(p_body)) NOT BETWEEN 1 AND 4000 THEN
    RAISE EXCEPTION 'A non-empty message of at most 4,000 characters is required.'
      USING ERRCODE = '22023';
  END IF;

  SELECT conversation.*
  INTO v_conversation
  FROM public.conversations AS conversation
  WHERE conversation.id = p_conversation_id
    AND (
      (
        conversation.customer_id = v_user_id
        AND public.homefix_user_has_role('customer')
      )
      OR (
        conversation.provider_id = v_user_id
        AND public.homefix_user_has_role('provider')
      )
    )
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'The conversation was not found for this account.'
      USING ERRCODE = '42501';
  END IF;

  INSERT INTO public.conversation_messages (
    conversation_id,
    sender_id,
    body
  )
  VALUES (
    p_conversation_id,
    v_user_id,
    pg_catalog.btrim(p_body)
  )
  RETURNING *
  INTO v_message;

  RETURN v_message;
END;
$function$;

CREATE FUNCTION public.mark_conversation_read(p_conversation_id uuid)
RETURNS integer
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog
AS $function$
DECLARE
  v_user_id uuid := auth.uid();
  v_conversation public.conversations%ROWTYPE;
  v_updated_count integer;
BEGIN
  SELECT conversation.*
  INTO v_conversation
  FROM public.conversations AS conversation
  WHERE conversation.id = p_conversation_id
    AND (
      (
        conversation.customer_id = v_user_id
        AND public.homefix_user_has_role('customer')
      )
      OR (
        conversation.provider_id = v_user_id
        AND public.homefix_user_has_role('provider')
      )
    )
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'The conversation was not found for this account.'
      USING ERRCODE = '42501';
  END IF;

  UPDATE public.conversation_messages
  SET read_at = pg_catalog.now()
  WHERE conversation_id = p_conversation_id
    AND sender_id <> v_user_id
    AND read_at IS NULL;
  GET DIAGNOSTICS v_updated_count = ROW_COUNT;

  IF v_user_id = v_conversation.customer_id THEN
    UPDATE public.conversations
    SET customer_last_read_at = pg_catalog.now()
    WHERE id = p_conversation_id;
  ELSE
    UPDATE public.conversations
    SET provider_last_read_at = pg_catalog.now()
    WHERE id = p_conversation_id;
  END IF;

  RETURN v_updated_count;
END;
$function$;

CREATE FUNCTION public.mark_notification_read(p_notification_id uuid)
RETURNS boolean
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog
AS $function$
DECLARE
  v_user_id uuid := auth.uid();
  v_updated boolean;
BEGIN
  IF v_user_id IS NULL THEN
    RAISE EXCEPTION 'An authenticated account is required.'
      USING ERRCODE = '42501';
  END IF;

  UPDATE public.notifications
  SET read_at = COALESCE(read_at, pg_catalog.now())
  WHERE id = p_notification_id
    AND user_id = v_user_id
  RETURNING true
  INTO v_updated;

  RETURN COALESCE(v_updated, false);
END;
$function$;

CREATE FUNCTION public.mark_all_notifications_read()
RETURNS integer
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog
AS $function$
DECLARE
  v_user_id uuid := auth.uid();
  v_updated_count integer;
BEGIN
  IF v_user_id IS NULL THEN
    RAISE EXCEPTION 'An authenticated account is required.'
      USING ERRCODE = '42501';
  END IF;

  UPDATE public.notifications
  SET read_at = pg_catalog.now()
  WHERE user_id = v_user_id
    AND read_at IS NULL;
  GET DIAGNOSTICS v_updated_count = ROW_COUNT;
  RETURN v_updated_count;
END;
$function$;

CREATE FUNCTION public.save_provider_portfolio_project(
  p_project_id uuid,
  p_title text,
  p_category_id text,
  p_description text,
  p_media jsonb
)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog
AS $function$
DECLARE
  v_provider_id uuid := auth.uid();
  v_project_id uuid;
BEGIN
  IF v_provider_id IS NULL
     OR NOT public.homefix_user_has_role('provider') THEN
    RAISE EXCEPTION 'An authenticated provider account is required.'
      USING ERRCODE = '42501';
  END IF;

  IF p_title IS NULL
     OR pg_catalog.char_length(pg_catalog.btrim(p_title)) NOT BETWEEN 1 AND 120
     OR p_category_id IS NULL
     OR pg_catalog.char_length(pg_catalog.btrim(p_category_id)) NOT BETWEEN 1 AND 100
     OR p_description IS NULL
     OR pg_catalog.char_length(pg_catalog.btrim(p_description)) NOT BETWEEN 8 AND 3000
     OR pg_catalog.jsonb_typeof(p_media) <> 'array'
     OR p_media IS NULL
     OR pg_catalog.jsonb_array_length(p_media) NOT BETWEEN 1 AND 25
     OR EXISTS (
       SELECT 1
       FROM pg_catalog.jsonb_array_elements(p_media) AS item(value)
       WHERE pg_catalog.jsonb_typeof(item.value) <> 'object'
          OR item.value->>'storage_path' IS NULL
          OR item.value->>'media_type' NOT IN ('image', 'video')
          OR (item.value->>'sort_order') !~ '^[0-9]+$'
          OR pg_catalog.split_part(item.value->>'storage_path', '/', 1)
               <> v_provider_id::text
          OR pg_catalog.split_part(item.value->>'storage_path', '/', 2)
               <> 'portfolio'
          OR (item.value->>'storage_path') ~ '(^|/)\.\.?(/|$)'
     ) THEN
    RAISE EXCEPTION 'The portfolio project or media list is invalid.'
      USING ERRCODE = '22023';
  END IF;

  IF EXISTS (
    SELECT 1
    FROM pg_catalog.jsonb_array_elements(p_media) AS item(value)
    GROUP BY item.value->>'storage_path'
    HAVING count(*) > 1
  ) THEN
    RAISE EXCEPTION 'The portfolio media list contains duplicate storage paths.'
      USING ERRCODE = '22023';
  END IF;

  IF p_project_id IS NULL THEN
    INSERT INTO public.provider_portfolio_projects (
      provider_id, title, category_id, description
    )
    VALUES (
      v_provider_id,
      pg_catalog.btrim(p_title),
      pg_catalog.btrim(p_category_id),
      pg_catalog.btrim(p_description)
    )
    RETURNING id INTO v_project_id;
  ELSE
    UPDATE public.provider_portfolio_projects
    SET title = pg_catalog.btrim(p_title),
        category_id = pg_catalog.btrim(p_category_id),
        description = pg_catalog.btrim(p_description),
        updated_at = pg_catalog.now()
    WHERE id = p_project_id
      AND provider_id = v_provider_id
    RETURNING id INTO v_project_id;

    IF NOT FOUND THEN
      RAISE EXCEPTION 'The portfolio project was not found for this provider.'
        USING ERRCODE = '42501';
    END IF;
  END IF;

  DELETE FROM public.provider_portfolio_media
  WHERE project_id = v_project_id;

  INSERT INTO public.provider_portfolio_media (
    project_id, storage_path, media_type, sort_order
  )
  SELECT
    v_project_id,
    item.value->>'storage_path',
    item.value->>'media_type',
    (item.value->>'sort_order')::integer
  FROM pg_catalog.jsonb_array_elements(p_media) AS item(value);

  RETURN v_project_id;
END;
$function$;

CREATE FUNCTION public.delete_provider_portfolio_project(p_project_id uuid)
RETURNS text[]
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog
AS $function$
DECLARE
  v_provider_id uuid := auth.uid();
  v_storage_paths text[];
BEGIN
  IF v_provider_id IS NULL
     OR NOT public.homefix_user_has_role('provider') THEN
    RAISE EXCEPTION 'An authenticated provider account is required.'
      USING ERRCODE = '42501';
  END IF;

  SELECT COALESCE(
    pg_catalog.array_agg(media.storage_path ORDER BY media.sort_order),
    ARRAY[]::text[]
  )
  INTO v_storage_paths
  FROM public.provider_portfolio_media AS media
  JOIN public.provider_portfolio_projects AS project
    ON project.id = media.project_id
  WHERE project.id = p_project_id
    AND project.provider_id = v_provider_id;

  DELETE FROM public.provider_portfolio_projects
  WHERE id = p_project_id
    AND provider_id = v_provider_id;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'The portfolio project was not found for this provider.'
      USING ERRCODE = 'P0002';
  END IF;

  RETURN v_storage_paths;
END;
$function$;

-- Verification approval is intentionally separate; this RPC only changes publication.
CREATE FUNCTION public.admin_set_provider_publication(
  p_provider_id uuid,
  p_is_published boolean
)
RETURNS boolean
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog
AS $function$
DECLARE
  v_admin_id uuid := auth.uid();
  v_previous boolean;
BEGIN
  IF v_admin_id IS NULL
     OR NOT public.homefix_user_has_role('admin') THEN
    RAISE EXCEPTION 'Only authenticated admins may change provider publication.'
      USING ERRCODE = '42501';
  END IF;
  IF p_provider_id IS NULL OR p_is_published IS NULL THEN
    RAISE EXCEPTION 'A provider and publication decision are required.'
      USING ERRCODE = '22023';
  END IF;

  SELECT profile.is_published
  INTO v_previous
  FROM public.provider_profiles AS profile
  WHERE profile.user_id = p_provider_id
  FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'The provider profile was not found.'
      USING ERRCODE = 'P0002';
  END IF;

  IF v_previous IS DISTINCT FROM p_is_published THEN
    IF p_is_published IS TRUE
       AND (
         SELECT request.status
         FROM public.provider_verification_requests AS request
         WHERE request.provider_user_id = p_provider_id
         ORDER BY request.submitted_at DESC, request.id DESC
         LIMIT 1
       ) IS DISTINCT FROM 'approved' THEN
      RAISE EXCEPTION
         'The latest verification request must be approved before publication.'
        USING ERRCODE = '42501';
    END IF;

    UPDATE public.provider_profiles
    SET is_published = p_is_published
    WHERE user_id = p_provider_id;

    INSERT INTO public.notifications (user_id, notification_type, title, body)
    VALUES (
      p_provider_id,
      'provider_publication',
      CASE WHEN p_is_published THEN 'Profile published' ELSE 'Profile unpublished' END,
      CASE
        WHEN p_is_published THEN 'Your provider profile is now visible to customers.'
        ELSE 'Your provider profile is no longer visible to customers.'
      END
    );
  END IF;

  RETURN p_is_published;
END;
$function$;

CREATE FUNCTION public.get_admin_dashboard_overview()
RETURNS TABLE (
  customer_count bigint,
  provider_count bigint,
  published_provider_count bigint,
  pending_verification_count bigint,
  approved_verification_count bigint,
  rejected_verification_count bigint,
  booking_count bigint,
  active_booking_count bigint,
  conversation_count bigint,
  unread_notification_count bigint
)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog
AS $function$
BEGIN
  IF auth.uid() IS NULL
     OR NOT public.homefix_user_has_role('admin') THEN
    RAISE EXCEPTION 'Only authenticated admins may read dashboard statistics.'
      USING ERRCODE = '42501';
  END IF;

  RETURN QUERY
  SELECT
    (SELECT count(*) FROM public.user_roles AS role WHERE role.role::text = 'customer'),
    (SELECT count(*) FROM public.user_roles AS role WHERE role.role::text = 'provider'),
    (SELECT count(*) FROM public.provider_profiles AS profile WHERE profile.is_published IS TRUE),
    (SELECT count(*) FROM public.provider_verification_requests AS request WHERE request.status = 'pending'),
    (SELECT count(*) FROM public.provider_verification_requests AS request WHERE request.status = 'approved'),
    (SELECT count(*) FROM public.provider_verification_requests AS request WHERE request.status = 'rejected'),
    (SELECT count(*) FROM public.bookings),
    (SELECT count(*) FROM public.bookings WHERE status IN ('pending', 'accepted', 'in_progress')),
    (SELECT count(*) FROM public.conversations),
    (SELECT count(*) FROM public.notifications WHERE user_id = auth.uid() AND read_at IS NULL);
END;
$function$;

CREATE FUNCTION public.touch_homefix_updated_at()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = pg_catalog
AS $function$
BEGIN
  NEW.updated_at := pg_catalog.now();
  RETURN NEW;
END;
$function$;

CREATE FUNCTION public.notify_booking_change()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog
AS $function$
BEGIN
  IF TG_OP = 'INSERT' THEN
    INSERT INTO public.notifications (
      user_id, notification_type, title, body, booking_id
    )
    VALUES (
      NEW.provider_id,
      'booking_created',
      'New booking request',
      'A customer sent you a service request.',
      NEW.id
    );
    INSERT INTO public.notifications (
      user_id, notification_type, title, body, booking_id
    )
    SELECT role.user_id, 'booking_created', 'New booking request',
      'A customer submitted a booking request.', NEW.id
    FROM public.user_roles AS role
    WHERE role.role::text = 'admin';
    RETURN NEW;
  END IF;

  IF OLD.status IS DISTINCT FROM NEW.status THEN
    IF auth.uid() = NEW.customer_id THEN
      INSERT INTO public.notifications (
        user_id, notification_type, title, body, booking_id
      )
      VALUES (
        NEW.provider_id,
        'booking_updated',
        'Booking status updated',
        'A customer updated a booking request.',
        NEW.id
      );
    ELSE
      INSERT INTO public.notifications (
        user_id, notification_type, title, body, booking_id
      )
      VALUES (
        NEW.customer_id,
        'booking_updated',
        'Booking status updated',
        'Your service request status has changed.',
        NEW.id
      );
    END IF;
  END IF;
  RETURN NEW;
END;
$function$;

CREATE FUNCTION public.notify_verification_change()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog
AS $function$
BEGIN
  IF TG_OP = 'INSERT' THEN
    INSERT INTO public.notifications (user_id, notification_type, title, body)
    SELECT role.user_id, 'verification_submitted', 'New provider verification',
      'A provider submitted a verification request.'
    FROM public.user_roles AS role
    WHERE role.role::text = 'admin';
  ELSIF OLD.status IS DISTINCT FROM NEW.status THEN
    INSERT INTO public.notifications (user_id, notification_type, title, body)
    VALUES (
      NEW.provider_user_id,
      'verification_decided',
      'Verification decision available',
      'Your provider verification request has been reviewed.'
    );
  END IF;
  RETURN NEW;
END;
$function$;

CREATE FUNCTION public.notify_conversation_message()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog
AS $function$
DECLARE
  v_conversation public.conversations%ROWTYPE;
  v_recipient_id uuid;
BEGIN
  SELECT conversation.*
  INTO v_conversation
  FROM public.conversations AS conversation
  WHERE conversation.id = NEW.conversation_id;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'The conversation for this message was not found.';
  END IF;

  IF NEW.sender_id = v_conversation.customer_id THEN
    v_recipient_id := v_conversation.provider_id;
    UPDATE public.conversations
    SET last_message_at = NEW.created_at,
        updated_at = pg_catalog.now(),
        customer_last_read_at = NEW.created_at
    WHERE id = v_conversation.id;
  ELSIF NEW.sender_id = v_conversation.provider_id THEN
    v_recipient_id := v_conversation.customer_id;
    UPDATE public.conversations
    SET last_message_at = NEW.created_at,
        updated_at = pg_catalog.now(),
        provider_last_read_at = NEW.created_at
    WHERE id = v_conversation.id;
  ELSE
    RAISE EXCEPTION 'The message sender is not a conversation participant.'
      USING ERRCODE = '42501';
  END IF;

  INSERT INTO public.notifications (
    user_id, notification_type, title, body, conversation_id
  )
  VALUES (
    v_recipient_id,
    'new_message',
    'New message',
    'You have a new message.',
    v_conversation.id
  );
  RETURN NEW;
END;
$function$;

CREATE TRIGGER provider_portfolio_projects_touch_updated_at
  BEFORE UPDATE ON public.provider_portfolio_projects
  FOR EACH ROW
  EXECUTE FUNCTION public.touch_homefix_updated_at();

CREATE TRIGGER bookings_create_notifications
  AFTER INSERT OR UPDATE OF status ON public.bookings
  FOR EACH ROW
  EXECUTE FUNCTION public.notify_booking_change();

CREATE TRIGGER verification_create_notifications
  AFTER INSERT OR UPDATE OF status ON public.provider_verification_requests
  FOR EACH ROW
  EXECUTE FUNCTION public.notify_verification_change();

CREATE TRIGGER conversation_message_notifications
  AFTER INSERT ON public.conversation_messages
  FOR EACH ROW
  EXECUTE FUNCTION public.notify_conversation_message();

REVOKE ALL ON FUNCTION public.create_customer_conversation(uuid, uuid)
  FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.create_customer_conversation(uuid, uuid)
  TO authenticated;
REVOKE ALL ON FUNCTION public.list_my_conversations()
  FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.list_my_conversations()
  TO authenticated;
REVOKE ALL ON FUNCTION public.send_conversation_message(uuid, text)
  FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.send_conversation_message(uuid, text)
  TO authenticated;
REVOKE ALL ON FUNCTION public.mark_conversation_read(uuid)
  FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.mark_conversation_read(uuid)
  TO authenticated;
REVOKE ALL ON FUNCTION public.mark_notification_read(uuid)
  FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.mark_notification_read(uuid)
  TO authenticated;
REVOKE ALL ON FUNCTION public.mark_all_notifications_read()
  FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.mark_all_notifications_read()
  TO authenticated;
REVOKE ALL ON FUNCTION public.save_provider_portfolio_project(
  uuid, text, text, text, jsonb
) FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.save_provider_portfolio_project(
  uuid, text, text, text, jsonb
) TO authenticated;
REVOKE ALL ON FUNCTION public.delete_provider_portfolio_project(uuid)
  FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.delete_provider_portfolio_project(uuid)
  TO authenticated;
REVOKE ALL ON FUNCTION public.admin_set_provider_publication(uuid, boolean)
  FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.admin_set_provider_publication(uuid, boolean)
  TO authenticated;
REVOKE ALL ON FUNCTION public.get_admin_dashboard_overview()
  FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.get_admin_dashboard_overview()
  TO authenticated;
REVOKE ALL ON FUNCTION public.touch_homefix_updated_at()
  FROM PUBLIC, anon, authenticated, service_role;
REVOKE ALL ON FUNCTION public.notify_booking_change()
  FROM PUBLIC, anon, authenticated, service_role;
REVOKE ALL ON FUNCTION public.notify_verification_change()
  FROM PUBLIC, anon, authenticated, service_role;
REVOKE ALL ON FUNCTION public.notify_conversation_message()
  FROM PUBLIC, anon, authenticated, service_role;

DO $realtime$
DECLARE
  v_table text;
BEGIN
  FOREACH v_table IN ARRAY ARRAY[
    'conversations',
    'conversation_messages',
    'notifications',
    'provider_portfolio_projects',
    'provider_portfolio_media',
    'provider_profiles',
    'provider_verification_requests',
    'bookings',
    'profiles',
    'user_roles'
  ]
  LOOP
    IF NOT EXISTS (
      SELECT 1
      FROM pg_publication_tables
      WHERE pubname = 'supabase_realtime'
        AND schemaname = 'public'
        AND tablename = v_table
    ) THEN
      EXECUTE pg_catalog.format(
        'ALTER PUBLICATION supabase_realtime ADD TABLE public.%I',
        v_table
      );
    END IF;
  END LOOP;
END;
$realtime$;

DO $postflight$
DECLARE
  v_table_name text;
  v_table regclass;
BEGIN
  IF NOT EXISTS (
    SELECT 1
    FROM pg_policies
    WHERE schemaname = 'public'
      AND tablename = 'conversation_messages'
      AND policyname = 'conversation_messages_read_participant'
      AND cmd = 'SELECT'
  )
     OR NOT EXISTS (
       SELECT 1
       FROM pg_policies
       WHERE schemaname = 'public'
         AND tablename = 'notifications'
         AND policyname = 'notifications_read_own'
         AND cmd = 'SELECT'
     )
     OR NOT EXISTS (
       SELECT 1
       FROM pg_publication_tables
       WHERE pubname = 'supabase_realtime'
         AND schemaname = 'public'
         AND tablename = 'conversation_messages'
     ) THEN
    RAISE EXCEPTION
      'Messaging RLS or Realtime publication checks failed.';
  END IF;

  FOREACH v_table_name IN ARRAY ARRAY[
    'conversations',
    'conversation_messages',
    'provider_portfolio_projects',
    'provider_portfolio_media',
    'notifications'
  ]
  LOOP
    v_table := pg_catalog.to_regclass(
      pg_catalog.format('public.%I', v_table_name)
    );

    IF has_table_privilege('anon', v_table, 'SELECT')
       OR has_table_privilege('anon', v_table, 'INSERT')
       OR has_table_privilege('anon', v_table, 'UPDATE')
       OR has_table_privilege('anon', v_table, 'DELETE')
       OR has_table_privilege('anon', v_table, 'TRUNCATE')
       OR has_any_column_privilege('anon', v_table, 'INSERT')
       OR has_any_column_privilege('anon', v_table, 'UPDATE') THEN
      RAISE EXCEPTION 'anon has effective privileges on public.% .', v_table_name;
    END IF;

    IF NOT has_table_privilege('authenticated', v_table, 'SELECT') THEN
      RAISE EXCEPTION
        'authenticated is missing required SELECT privilege on public.% .',
        v_table_name;
    END IF;

    IF has_table_privilege('authenticated', v_table, 'INSERT')
       OR has_table_privilege('authenticated', v_table, 'DELETE')
       OR has_table_privilege('authenticated', v_table, 'TRUNCATE')
       OR (
         v_table_name <> 'notifications'
         AND (
           has_table_privilege('authenticated', v_table, 'UPDATE')
           OR has_any_column_privilege('authenticated', v_table, 'INSERT')
           OR has_any_column_privilege('authenticated', v_table, 'UPDATE')
         )
       )
       OR (
         v_table_name = 'notifications'
         AND (
           has_table_privilege('authenticated', v_table, 'UPDATE')
           OR has_any_column_privilege('authenticated', v_table, 'INSERT')
           OR EXISTS (
             SELECT 1
             FROM pg_attribute AS attribute
             WHERE attribute.attrelid = v_table
               AND attribute.attnum > 0
               AND NOT attribute.attisdropped
               AND attribute.attname <> 'read_at'
               AND has_column_privilege(
                 'authenticated',
                 v_table,
                 attribute.attname,
                 'UPDATE'
               )
           )
           OR NOT has_column_privilege(
             'authenticated', v_table, 'read_at', 'UPDATE'
           )
         )
       ) THEN
      RAISE EXCEPTION
        'authenticated write privileges exceed the intended access on public.% .',
        v_table_name;
    END IF;

    IF EXISTS (
      SELECT 1
      FROM pg_class AS relation
      CROSS JOIN LATERAL aclexplode(
        COALESCE(
          relation.relacl,
          acldefault('r', relation.relowner)
        )
      ) AS table_grant
      WHERE relation.oid = v_table
        AND table_grant.grantee = 0
        AND table_grant.privilege_type IN (
          'SELECT', 'INSERT', 'UPDATE', 'DELETE', 'TRUNCATE'
        )
    ) OR EXISTS (
      SELECT 1
      FROM pg_attribute AS attribute
      CROSS JOIN LATERAL aclexplode(attribute.attacl) AS column_grant
      WHERE attribute.attrelid = v_table
        AND attribute.attnum > 0
        AND NOT attribute.attisdropped
        AND column_grant.grantee = 0
        AND column_grant.privilege_type IN ('SELECT', 'INSERT', 'UPDATE')
    ) THEN
      RAISE EXCEPTION 'PUBLIC has privileges on public.% .', v_table_name;
    END IF;
  END LOOP;
END;
$postflight$;


-- END SOURCE MIGRATION: 20261122180000_messaging_media_notifications_publication.sql

-- BEGIN SOURCE MIGRATION: 20261122200000_marketplace_catalog_feedback.sql

DO $preflight$
DECLARE
  v_missing_columns text[];
BEGIN
  IF to_regclass('public.user_roles') IS NULL
     OR to_regclass('auth.users') IS NULL
     OR to_regclass('public.provider_profiles') IS NULL
     OR to_regclass('public.bookings') IS NULL
     OR to_regprocedure('public.homefix_user_has_role(text)') IS NULL THEN
    RAISE EXCEPTION
      'HomeFix auth users, roles, providers, bookings, and role helper are required.';
  END IF;
  SELECT array_agg(required.table_name || '.' || required.column_name)
  INTO v_missing_columns
  FROM (VALUES
    ('user_roles', 'user_id'),
    ('user_roles', 'role'),
    ('provider_profiles', 'user_id'),
    ('provider_profiles', 'category_ids'),
    ('provider_profiles', 'is_published'),
    ('bookings', 'id'),
    ('bookings', 'customer_id'),
    ('bookings', 'provider_id'),
    ('bookings', 'status'),
    ('bookings', 'preferred_date')
  ) AS required(table_name, column_name)
  WHERE NOT EXISTS (
    SELECT 1
    FROM information_schema.columns AS actual
    WHERE actual.table_schema = 'public'
      AND actual.table_name = required.table_name
      AND actual.column_name = required.column_name
  );
  IF v_missing_columns IS NOT NULL THEN
    RAISE EXCEPTION
      'Marketplace migration prerequisites are missing columns: %.',
      array_to_string(v_missing_columns, ', ');
  END IF;
  IF EXISTS (
    SELECT 1
    FROM pg_class
    WHERE oid IN (
      to_regclass('public.service_categories'),
      to_regclass('public.provider_services'),
      to_regclass('public.provider_reviews'),
      to_regclass('public.customer_complaints')
    )
      AND relkind IN ('r', 'p', 'v', 'm')
  ) THEN
    RAISE EXCEPTION
      'A marketplace catalog or feedback table already exists; inspect it before applying this migration.';
  END IF;
END;
$preflight$;

CREATE TABLE public.service_categories (
  id text PRIMARY KEY CHECK (id ~ '^[a-z0-9]+(?:-[a-z0-9]+)*$'),
  name text NOT NULL CHECK (char_length(btrim(name)) BETWEEN 2 AND 80),
  description text NOT NULL DEFAULT '',
  icon text NOT NULL DEFAULT '✦',
  is_active boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE UNIQUE INDEX service_categories_name_ci_unique
  ON public.service_categories (lower(name));

INSERT INTO public.service_categories (id, name, description, icon) VALUES
  ('plumber', 'Plumber', 'Plumbing installation and repair.', '🪠'),
  ('electrician', 'Electrician', 'Residential electrical installation and repair.', '⚡'),
  ('painter', 'Painter', 'Interior and exterior painting services.', '🎨'),
  ('cleaner', 'Cleaner', 'Residential cleaning services.', '🧹'),
  ('carpenter', 'Carpenter', 'Carpentry and home woodwork.', '🪚'),
  ('furniture-maker', 'Furniture Maker', 'Custom furniture making and repair.', '🪑'),
  ('ac-technician', 'AC Technician', 'Air-conditioning installation and repair.', '❄️'),
  ('tiler', 'Tiler', 'Floor and wall tiling services.', '🧱'),
  ('roofer', 'Roofer', 'Roof inspection, repair, and installation.', '🏠'),
  ('handyman', 'Handyman', 'General home maintenance and repairs.', '🛠️'),
  ('generator-repairer', 'Generator Repairer', 'Generator servicing and repair.', '⚙️'),
  ('cctv-installer', 'CCTV Installer', 'CCTV installation and maintenance.', '📹'),
  ('pop-ceiling-installer', 'POP Ceiling Installer', 'POP ceiling installation and repair.', '🏗️'),
  ('tv-installer', 'TV Installer', 'Television mounting and installation.', '📺'),
  ('appliance-installer', 'Appliance Installer', 'Home appliance installation.', '🔌'),
  ('door-installer', 'Door Installer', 'Door installation and repair.', '🚪'),
  ('window-installer', 'Window Installer', 'Window installation and repair.', '🪟'),
  ('other-home-services', 'Other Home Services', 'Other residential services.', '✦');

CREATE TABLE public.provider_services (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  provider_id uuid NOT NULL REFERENCES public.provider_profiles (user_id) ON DELETE CASCADE,
  category_id text NOT NULL REFERENCES public.service_categories (id) ON UPDATE CASCADE ON DELETE RESTRICT,
  description text NOT NULL DEFAULT '',
  price_amount numeric(12, 2) NOT NULL CHECK (price_amount >= 0),
  currency text NOT NULL DEFAULT 'NGN' CHECK (currency ~ '^[A-Z]{3}$'),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (provider_id, category_id)
);

CREATE INDEX provider_services_category_idx
  ON public.provider_services (category_id, provider_id);

CREATE TABLE public.provider_reviews (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  customer_id uuid NOT NULL REFERENCES auth.users (id) ON DELETE CASCADE,
  provider_id uuid NOT NULL REFERENCES public.provider_profiles (user_id) ON DELETE CASCADE,
  booking_id uuid NOT NULL UNIQUE REFERENCES public.bookings (id) ON DELETE CASCADE,
  rating smallint NOT NULL CHECK (rating BETWEEN 1 AND 5),
  comment text NOT NULL CHECK (char_length(btrim(comment)) BETWEEN 1 AND 2000),
  is_visible boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX provider_reviews_visible_provider_idx
  ON public.provider_reviews (provider_id, created_at DESC)
  WHERE is_visible;

CREATE TABLE public.customer_complaints (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  customer_id uuid NOT NULL REFERENCES auth.users (id) ON DELETE CASCADE,
  provider_id uuid NOT NULL REFERENCES public.provider_profiles (user_id) ON DELETE CASCADE,
  booking_id uuid NOT NULL REFERENCES public.bookings (id) ON DELETE CASCADE,
  reason text NOT NULL CHECK (char_length(btrim(reason)) BETWEEN 8 AND 3000),
  status text NOT NULL DEFAULT 'pending'
    CHECK (status IN ('pending', 'under_review', 'resolved')),
  admin_notes text NOT NULL DEFAULT ''
    CHECK (char_length(admin_notes) <= 3000),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT customer_complaints_booking_customer_unique UNIQUE (booking_id, customer_id)
);

CREATE INDEX customer_complaints_status_created_idx
  ON public.customer_complaints (status, created_at DESC);

ALTER TABLE public.service_categories ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.provider_services ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.provider_reviews ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.customer_complaints ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON TABLE public.service_categories,
  public.provider_services,
  public.provider_reviews,
  public.customer_complaints
FROM PUBLIC, anon, authenticated, service_role;

GRANT SELECT ON TABLE public.service_categories,
  public.provider_services,
  public.provider_reviews,
  public.customer_complaints
TO authenticated;

CREATE POLICY service_categories_read_active
  ON public.service_categories FOR SELECT TO authenticated
  USING (is_active);
CREATE POLICY service_categories_read_admin
  ON public.service_categories FOR SELECT TO authenticated
  USING (public.homefix_user_has_role('admin'));

CREATE POLICY provider_services_read_published
  ON public.provider_services FOR SELECT TO authenticated
  USING (
    public.homefix_user_has_role('customer')
    AND EXISTS (
      SELECT 1 FROM public.provider_profiles AS profile
      WHERE profile.user_id = provider_id AND profile.is_published IS TRUE
    )
  );
CREATE POLICY provider_services_read_owner
  ON public.provider_services FOR SELECT TO authenticated
  USING (
    provider_id = (SELECT auth.uid())
    AND public.homefix_user_has_role('provider')
  );
CREATE POLICY provider_services_read_admin
  ON public.provider_services FOR SELECT TO authenticated
  USING (public.homefix_user_has_role('admin'));

CREATE POLICY provider_reviews_read_visible
  ON public.provider_reviews FOR SELECT TO authenticated
  USING (
    is_visible IS TRUE
    AND public.homefix_user_has_role('customer')
    AND EXISTS (
      SELECT 1 FROM public.provider_profiles AS profile
      WHERE profile.user_id = provider_id AND profile.is_published IS TRUE
    )
  );
CREATE POLICY provider_reviews_read_author
  ON public.provider_reviews FOR SELECT TO authenticated
  USING (customer_id = (SELECT auth.uid()));
CREATE POLICY provider_reviews_read_admin
  ON public.provider_reviews FOR SELECT TO authenticated
  USING (public.homefix_user_has_role('admin'));

CREATE POLICY customer_complaints_read_admin
  ON public.customer_complaints FOR SELECT TO authenticated
  USING (public.homefix_user_has_role('admin'));

CREATE FUNCTION public.prevent_booking_for_inactive_category()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog
AS $function$
BEGIN
  IF EXISTS (
    SELECT 1
    FROM public.service_categories AS category
    WHERE category.id = NEW.category_id
      AND category.is_active IS FALSE
  ) THEN
    RAISE EXCEPTION 'This service category is inactive and cannot receive new bookings.'
      USING ERRCODE = '22023';
  END IF;
  RETURN NEW;
END;
$function$;

CREATE TRIGGER bookings_reject_inactive_service_category
  BEFORE INSERT ON public.bookings
  FOR EACH ROW
  EXECUTE FUNCTION public.prevent_booking_for_inactive_category();

CREATE FUNCTION public.admin_save_service_category(
  p_category_id text,
  p_name text,
  p_description text,
  p_icon text DEFAULT '✦'
)
RETURNS text
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog
AS $function$
DECLARE
  v_id text := lower(pg_catalog.btrim(p_category_id));
BEGIN
  IF auth.uid() IS NULL OR NOT public.homefix_user_has_role('admin') THEN
    RAISE EXCEPTION 'Only authenticated admins may manage service categories.'
      USING ERRCODE = '42501';
  END IF;
  IF v_id !~ '^[a-z0-9]+(?:-[a-z0-9]+)*$'
     OR p_name IS NULL
     OR pg_catalog.char_length(pg_catalog.btrim(p_name)) NOT BETWEEN 2 AND 80
     OR p_description IS NULL
     OR pg_catalog.char_length(p_description) > 500
     OR p_icon IS NULL
     OR pg_catalog.char_length(p_icon) > 16 THEN
    RAISE EXCEPTION 'The service category details are invalid.'
      USING ERRCODE = '22023';
  END IF;

  INSERT INTO public.service_categories (id, name, description, icon)
  VALUES (v_id, pg_catalog.btrim(p_name), pg_catalog.btrim(p_description), p_icon)
  ON CONFLICT (id) DO UPDATE
  SET name = EXCLUDED.name,
      description = EXCLUDED.description,
      icon = EXCLUDED.icon,
      updated_at = pg_catalog.now();
  RETURN v_id;
END;
$function$;

CREATE FUNCTION public.get_my_customer_complaints()
RETURNS TABLE (
  id uuid,
  booking_id uuid,
  reason text,
  status text,
  created_at timestamptz,
  updated_at timestamptz
)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog
AS $function$
BEGIN
  IF auth.uid() IS NULL OR NOT public.homefix_user_has_role('customer') THEN
    RAISE EXCEPTION 'An authenticated customer account is required.'
      USING ERRCODE = '42501';
  END IF;
  RETURN QUERY
  SELECT complaint.id, complaint.booking_id, complaint.reason,
         complaint.status, complaint.created_at, complaint.updated_at
  FROM public.customer_complaints AS complaint
  WHERE complaint.customer_id = auth.uid()
  ORDER BY complaint.created_at DESC;
END;
$function$;

CREATE FUNCTION public.admin_set_service_category_active(
  p_category_id text,
  p_is_active boolean
)
RETURNS boolean
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog
AS $function$
BEGIN
  IF auth.uid() IS NULL OR NOT public.homefix_user_has_role('admin') THEN
    RAISE EXCEPTION 'Only authenticated admins may manage service categories.'
      USING ERRCODE = '42501';
  END IF;
  IF p_category_id IS NULL OR p_is_active IS NULL THEN
    RAISE EXCEPTION 'A category and active state are required.'
      USING ERRCODE = '22023';
  END IF;
  UPDATE public.service_categories
  SET is_active = p_is_active, updated_at = pg_catalog.now()
  WHERE id = p_category_id;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'The service category was not found.' USING ERRCODE = 'P0002';
  END IF;
  RETURN p_is_active;
END;
$function$;

CREATE FUNCTION public.save_my_provider_service(
  p_category_id text,
  p_description text,
  p_price_amount numeric,
  p_currency text DEFAULT 'NGN'
)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog
AS $function$
DECLARE
  v_provider_id uuid := auth.uid();
  v_service_id uuid;
BEGIN
  IF v_provider_id IS NULL OR NOT public.homefix_user_has_role('provider') THEN
    RAISE EXCEPTION 'An authenticated provider account is required.'
      USING ERRCODE = '42501';
  END IF;
  IF p_category_id IS NULL
     OR p_description IS NULL
     OR pg_catalog.char_length(p_description) > 1000
     OR p_price_amount IS NULL
     OR p_price_amount < 0
     OR p_price_amount > 9999999999.99
     OR p_currency IS NULL
     OR p_currency !~ '^[A-Z]{3}$'
     OR NOT EXISTS (
       SELECT 1
       FROM public.service_categories AS category
       JOIN public.provider_profiles AS profile
         ON profile.user_id = v_provider_id
       WHERE category.id = p_category_id
         AND category.is_active
         AND p_category_id = ANY(profile.category_ids)
     ) THEN
    RAISE EXCEPTION 'The provider service details are invalid.'
      USING ERRCODE = '22023';
  END IF;
  INSERT INTO public.provider_services (
    provider_id, category_id, description, price_amount, currency
  )
  VALUES (
    v_provider_id, p_category_id, pg_catalog.btrim(p_description),
    p_price_amount, p_currency
  )
  ON CONFLICT (provider_id, category_id) DO UPDATE
  SET description = EXCLUDED.description,
      price_amount = EXCLUDED.price_amount,
      currency = EXCLUDED.currency,
      updated_at = pg_catalog.now()
  RETURNING id INTO v_service_id;
  RETURN v_service_id;
END;
$function$;

CREATE FUNCTION public.create_customer_provider_review(
  p_booking_id uuid,
  p_rating smallint,
  p_comment text
)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog
AS $function$
DECLARE
  v_customer_id uuid := auth.uid();
  v_provider_id uuid;
  v_review_id uuid;
BEGIN
  IF v_customer_id IS NULL OR NOT public.homefix_user_has_role('customer') THEN
    RAISE EXCEPTION 'An authenticated customer account is required.'
      USING ERRCODE = '42501';
  END IF;
  IF p_booking_id IS NULL
     OR p_rating IS NULL
     OR p_rating NOT BETWEEN 1 AND 5
     OR p_comment IS NULL
     OR pg_catalog.char_length(pg_catalog.btrim(p_comment)) NOT BETWEEN 1 AND 2000 THEN
    RAISE EXCEPTION 'The review details are invalid.' USING ERRCODE = '22023';
  END IF;
  SELECT booking.provider_id INTO v_provider_id
  FROM public.bookings AS booking
  WHERE booking.id = p_booking_id
    AND booking.customer_id = v_customer_id
    AND booking.status = 'completed';
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Only the customer on a completed booking may leave a review.'
      USING ERRCODE = '42501';
  END IF;
  INSERT INTO public.provider_reviews (
    customer_id, provider_id, booking_id, rating, comment
  ) VALUES (
    v_customer_id, v_provider_id, p_booking_id, p_rating,
    pg_catalog.btrim(p_comment)
  )
  RETURNING id INTO v_review_id;
  RETURN v_review_id;
END;
$function$;

CREATE FUNCTION public.create_customer_complaint(
  p_booking_id uuid,
  p_reason text
)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog
AS $function$
DECLARE
  v_customer_id uuid := auth.uid();
  v_provider_id uuid;
  v_complaint_id uuid;
BEGIN
  IF v_customer_id IS NULL OR NOT public.homefix_user_has_role('customer') THEN
    RAISE EXCEPTION 'An authenticated customer account is required.'
      USING ERRCODE = '42501';
  END IF;
  IF p_booking_id IS NULL
     OR p_reason IS NULL
     OR pg_catalog.char_length(pg_catalog.btrim(p_reason)) NOT BETWEEN 8 AND 3000 THEN
    RAISE EXCEPTION 'The complaint details are invalid.' USING ERRCODE = '22023';
  END IF;
  SELECT booking.provider_id INTO v_provider_id
  FROM public.bookings AS booking
  WHERE booking.id = p_booking_id
    AND booking.customer_id = v_customer_id;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'The booking was not found for this customer.'
      USING ERRCODE = '42501';
  END IF;
  INSERT INTO public.customer_complaints (
    customer_id, provider_id, booking_id, reason
  ) VALUES (
    v_customer_id, v_provider_id, p_booking_id, pg_catalog.btrim(p_reason)
  )
  RETURNING id INTO v_complaint_id;
  RETURN v_complaint_id;
END;
$function$;

CREATE FUNCTION public.admin_set_provider_review_visibility(
  p_review_id uuid,
  p_is_visible boolean
)
RETURNS boolean
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog
AS $function$
BEGIN
  IF auth.uid() IS NULL OR NOT public.homefix_user_has_role('admin') THEN
    RAISE EXCEPTION 'Only authenticated admins may moderate reviews.'
      USING ERRCODE = '42501';
  END IF;
  UPDATE public.provider_reviews
  SET is_visible = p_is_visible, updated_at = pg_catalog.now()
  WHERE id = p_review_id;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'The review was not found.' USING ERRCODE = 'P0002';
  END IF;
  RETURN p_is_visible;
END;
$function$;

CREATE FUNCTION public.admin_update_customer_complaint(
  p_complaint_id uuid,
  p_status text,
  p_admin_notes text
)
RETURNS boolean
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog
AS $function$
BEGIN
  IF auth.uid() IS NULL OR NOT public.homefix_user_has_role('admin') THEN
    RAISE EXCEPTION 'Only authenticated admins may manage complaints.'
      USING ERRCODE = '42501';
  END IF;
  IF p_status IS NULL
     OR p_status NOT IN ('pending', 'under_review', 'resolved')
     OR p_admin_notes IS NULL
     OR pg_catalog.char_length(p_admin_notes) > 3000 THEN
    RAISE EXCEPTION 'The complaint update is invalid.' USING ERRCODE = '22023';
  END IF;
  UPDATE public.customer_complaints
  SET status = p_status,
      admin_notes = pg_catalog.btrim(p_admin_notes),
      updated_at = pg_catalog.now()
  WHERE id = p_complaint_id;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'The complaint was not found.' USING ERRCODE = 'P0002';
  END IF;
  RETURN true;
END;
$function$;

CREATE FUNCTION public.get_admin_marketplace_analytics(
  p_from date DEFAULT NULL,
  p_to date DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog
AS $function$
DECLARE
  v_result jsonb;
BEGIN
  IF auth.uid() IS NULL OR NOT public.homefix_user_has_role('admin') THEN
    RAISE EXCEPTION 'Only authenticated admins may read marketplace analytics.'
      USING ERRCODE = '42501';
  END IF;
  IF p_from IS NOT NULL AND p_to IS NOT NULL AND p_from > p_to THEN
    RAISE EXCEPTION 'The date range is invalid.' USING ERRCODE = '22023';
  END IF;

  SELECT jsonb_build_object(
    'customer_count', (SELECT count(*) FROM public.user_roles WHERE role::text = 'customer'),
    'provider_count', (SELECT count(*) FROM public.user_roles WHERE role::text = 'provider'),
    'published_provider_count', (SELECT count(*) FROM public.provider_profiles WHERE is_published),
    'booking_count', (SELECT count(*) FROM public.bookings b WHERE (p_from IS NULL OR b.preferred_date >= p_from) AND (p_to IS NULL OR b.preferred_date <= p_to)),
    'completed_booking_count', (SELECT count(*) FROM public.bookings b WHERE b.status = 'completed' AND (p_from IS NULL OR b.preferred_date >= p_from) AND (p_to IS NULL OR b.preferred_date <= p_to)),
    'active_booking_count', (SELECT count(*) FROM public.bookings b WHERE b.status IN ('pending', 'accepted', 'in_progress') AND (p_from IS NULL OR b.preferred_date >= p_from) AND (p_to IS NULL OR b.preferred_date <= p_to)),
    'booking_status_counts', COALESCE((SELECT jsonb_object_agg(status, total) FROM (SELECT b.status, count(*) AS total FROM public.bookings b WHERE (p_from IS NULL OR b.preferred_date >= p_from) AND (p_to IS NULL OR b.preferred_date <= p_to) GROUP BY b.status) s), '{}'::jsonb),
    'visible_review_count', (SELECT count(*) FROM public.provider_reviews r WHERE r.is_visible AND (p_from IS NULL OR r.created_at::date >= p_from) AND (p_to IS NULL OR r.created_at::date <= p_to)),
    'average_visible_rating', (SELECT round(avg(r.rating)::numeric, 2) FROM public.provider_reviews r WHERE r.is_visible AND (p_from IS NULL OR r.created_at::date >= p_from) AND (p_to IS NULL OR r.created_at::date <= p_to)),
    'complaint_status_counts', COALESCE((SELECT jsonb_object_agg(status, total) FROM (SELECT c.status, count(*) AS total FROM public.customer_complaints c WHERE (p_from IS NULL OR c.created_at::date >= p_from) AND (p_to IS NULL OR c.created_at::date <= p_to) GROUP BY c.status) s), '{}'::jsonb)
  ) INTO v_result;
  RETURN v_result;
END;
$function$;

REVOKE ALL ON FUNCTION public.admin_save_service_category(text, text, text, text)
  FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.admin_save_service_category(text, text, text, text)
  TO authenticated;
REVOKE ALL ON FUNCTION public.admin_set_service_category_active(text, boolean)
  FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.admin_set_service_category_active(text, boolean)
  TO authenticated;
REVOKE ALL ON FUNCTION public.save_my_provider_service(text, text, numeric, text)
  FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.save_my_provider_service(text, text, numeric, text)
  TO authenticated;
REVOKE ALL ON FUNCTION public.create_customer_provider_review(uuid, smallint, text)
  FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.create_customer_provider_review(uuid, smallint, text)
  TO authenticated;
REVOKE ALL ON FUNCTION public.create_customer_complaint(uuid, text)
  FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.create_customer_complaint(uuid, text)
  TO authenticated;
REVOKE ALL ON FUNCTION public.get_my_customer_complaints()
  FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.get_my_customer_complaints()
  TO authenticated;
REVOKE ALL ON FUNCTION public.admin_set_provider_review_visibility(uuid, boolean)
  FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.admin_set_provider_review_visibility(uuid, boolean)
  TO authenticated;
REVOKE ALL ON FUNCTION public.admin_update_customer_complaint(uuid, text, text)
  FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.admin_update_customer_complaint(uuid, text, text)
  TO authenticated;
REVOKE ALL ON FUNCTION public.get_admin_marketplace_analytics(date, date)
  FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.get_admin_marketplace_analytics(date, date)
  TO authenticated;


-- END SOURCE MIGRATION: 20261122200000_marketplace_catalog_feedback.sql

-- BEGIN SOURCE MIGRATION: 20261122210000_customer_provider_favorites.sql

DO $preflight$
DECLARE
  v_missing_columns text[];
BEGIN
  IF to_regclass('public.user_roles') IS NULL
     OR to_regclass('public.provider_profiles') IS NULL
     OR to_regclass('public.provider_services') IS NULL
     OR to_regclass('public.customer_provider_favorites') IS NOT NULL
     OR to_regprocedure('public.homefix_user_has_role(text)') IS NULL THEN
    RAISE EXCEPTION
      'HomeFix roles and provider profiles must exist, and favorites must not already exist.';
  END IF;
  SELECT array_agg(required.column_name)
  INTO v_missing_columns
  FROM (VALUES ('user_id'), ('is_published')) AS required(column_name)
  WHERE NOT EXISTS (
    SELECT 1
    FROM information_schema.columns AS actual
    WHERE actual.table_schema = 'public'
      AND actual.table_name = 'provider_profiles'
      AND actual.column_name = required.column_name
  );
  IF v_missing_columns IS NOT NULL THEN
    RAISE EXCEPTION
      'Favorites migration prerequisites are missing provider_profiles columns: %.',
      array_to_string(v_missing_columns, ', ');
  END IF;
  IF NOT EXISTS (
    SELECT 1
    FROM information_schema.columns
    WHERE table_schema = 'public'
      AND table_name = 'provider_profiles'
      AND column_name = 'category_ids'
  ) THEN
    RAISE EXCEPTION
      'Favorites migration prerequisite provider_profiles.category_ids is missing.';
  END IF;
END;
$preflight$;

CREATE TABLE public.customer_provider_favorites (
  customer_id uuid NOT NULL REFERENCES auth.users (id) ON DELETE CASCADE,
  provider_id uuid NOT NULL REFERENCES public.provider_profiles (user_id) ON DELETE CASCADE,
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (customer_id, provider_id)
);

ALTER TABLE public.customer_provider_favorites ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON TABLE public.customer_provider_favorites
  FROM PUBLIC, anon, authenticated, service_role;
GRANT SELECT ON TABLE public.customer_provider_favorites TO authenticated;

CREATE POLICY customer_provider_favorites_read_owner
  ON public.customer_provider_favorites FOR SELECT TO authenticated
  USING (
    customer_id = (SELECT auth.uid())
    AND public.homefix_user_has_role('customer')
  );

CREATE FUNCTION public.set_my_provider_favorite(
  p_provider_id uuid,
  p_is_favorite boolean
)
RETURNS boolean
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog
AS $function$
DECLARE
  v_customer_id uuid := auth.uid();
BEGIN
  IF v_customer_id IS NULL OR NOT public.homefix_user_has_role('customer') THEN
    RAISE EXCEPTION 'An authenticated customer account is required.'
      USING ERRCODE = '42501';
  END IF;
  IF p_provider_id IS NULL OR p_is_favorite IS NULL THEN
    RAISE EXCEPTION 'A provider and favorite state are required.'
      USING ERRCODE = '22023';
  END IF;
  IF p_is_favorite THEN
    IF NOT EXISTS (
      SELECT 1
      FROM public.provider_profiles AS profile
      WHERE profile.user_id = p_provider_id
        AND profile.is_published IS TRUE
    ) THEN
      RAISE EXCEPTION 'Only published providers may be saved.'
        USING ERRCODE = '42501';
    END IF;
    INSERT INTO public.customer_provider_favorites (customer_id, provider_id)
    VALUES (v_customer_id, p_provider_id)
    ON CONFLICT (customer_id, provider_id) DO NOTHING;
  ELSE
    DELETE FROM public.customer_provider_favorites
    WHERE customer_id = v_customer_id
      AND provider_id = p_provider_id;
  END IF;
  RETURN p_is_favorite;
END;
$function$;

REVOKE ALL ON FUNCTION public.set_my_provider_favorite(uuid, boolean)
  FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.set_my_provider_favorite(uuid, boolean)
  TO authenticated;

CREATE FUNCTION public.remove_services_for_removed_provider_categories()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog
AS $function$
BEGIN
  DELETE FROM public.provider_services AS service
  WHERE service.provider_id = NEW.user_id
    AND NOT (
      service.category_id = ANY(
        COALESCE(NEW.category_ids, ARRAY[]::text[])
      )
    );
  RETURN NEW;
END;
$function$;

REVOKE ALL ON FUNCTION public.remove_services_for_removed_provider_categories()
  FROM PUBLIC, anon, authenticated, service_role;

CREATE TRIGGER provider_categories_remove_stale_service_prices
  AFTER UPDATE OF category_ids ON public.provider_profiles
  FOR EACH ROW
  WHEN (OLD.category_ids IS DISTINCT FROM NEW.category_ids)
  EXECUTE FUNCTION public.remove_services_for_removed_provider_categories();

DO $realtime$
DECLARE
  v_table text;
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_publication WHERE pubname = 'supabase_realtime'
  ) THEN
    RAISE EXCEPTION 'The Supabase supabase_realtime publication is required.';
  END IF;

  FOREACH v_table IN ARRAY ARRAY[
    'service_categories',
    'provider_services',
    'provider_reviews',
    'customer_complaints',
    'customer_provider_favorites'
  ]
  LOOP
    IF NOT EXISTS (
      SELECT 1
      FROM pg_publication_tables
      WHERE pubname = 'supabase_realtime'
        AND schemaname = 'public'
        AND tablename = v_table
    ) THEN
      EXECUTE pg_catalog.format(
        'ALTER PUBLICATION supabase_realtime ADD TABLE public.%I',
        v_table
      );
    END IF;
  END LOOP;
END;
$realtime$;


-- END SOURCE MIGRATION: 20261122210000_customer_provider_favorites.sql

-- BEGIN SOURCE MIGRATION: 20261123010000_marketplace_catalog_integrity.sql

DO $preflight$
BEGIN
  IF to_regclass('public.bookings') IS NULL
     OR to_regclass('public.service_categories') IS NULL
     OR to_regclass('public.provider_services') IS NULL
     OR to_regclass('public.provider_profiles') IS NULL
     OR to_regprocedure('public.prevent_booking_for_inactive_category()') IS NULL THEN
    RAISE EXCEPTION
      'The bookings and marketplace catalog migrations must be applied first.';
  END IF;
END;
$preflight$;

CREATE OR REPLACE FUNCTION public.prevent_booking_for_inactive_category()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog
AS $function$
DECLARE
  v_category_is_active boolean;
BEGIN
  SELECT category.is_active
  INTO v_category_is_active
  FROM public.service_categories AS category
  WHERE category.id = NEW.category_id
  FOR SHARE;

  IF NOT FOUND THEN
    RAISE EXCEPTION
      'This service category does not exist and cannot receive new bookings.'
      USING ERRCODE = '22023';
  END IF;

  IF v_category_is_active IS NOT TRUE THEN
    RAISE EXCEPTION
      'This service category is inactive and cannot receive new bookings.'
      USING ERRCODE = '22023';
  END IF;

  RETURN NEW;
END;
$function$;

DROP POLICY IF EXISTS provider_services_read_published
  ON public.provider_services;

CREATE POLICY provider_services_read_published
  ON public.provider_services FOR SELECT TO authenticated
  USING (
    public.homefix_user_has_role('customer')
    AND EXISTS (
      SELECT 1
      FROM public.provider_profiles AS profile
      JOIN public.service_categories AS category
        ON category.id = provider_services.category_id
      WHERE profile.user_id = provider_services.provider_id
        AND profile.is_published IS TRUE
        AND provider_services.category_id = ANY(profile.category_ids)
        AND category.is_active IS TRUE
    )
  );

DROP TRIGGER IF EXISTS provider_categories_remove_stale_service_prices
  ON public.provider_profiles;


-- END SOURCE MIGRATION: 20261123010000_marketplace_catalog_integrity.sql

-- BEGIN SOURCE MIGRATION: 20261123120000_provider_catalog_only.sql

DO $preflight$
DECLARE
  v_missing text[];
  v_policy_conflicts text[];
BEGIN
  IF to_regclass('auth.users') IS NULL
     OR to_regclass('public.user_roles') IS NULL
     OR to_regclass('public.provider_profiles') IS NULL
     OR to_regprocedure('public.homefix_user_has_role(text)') IS NULL THEN
    RAISE EXCEPTION
      'HomeFix auth users, roles, provider profiles, and homefix_user_has_role(text) are required.';
  END IF;

  SELECT array_agg(required.table_name || '.' || required.column_name)
  INTO v_missing
  FROM (VALUES
    ('user_roles', 'user_id'),
    ('user_roles', 'role'),
    ('provider_profiles', 'user_id'),
    ('provider_profiles', 'category_ids'),
    ('provider_profiles', 'is_published')
  ) AS required(table_name, column_name)
  WHERE NOT EXISTS (
    SELECT 1
    FROM information_schema.columns AS actual
    WHERE actual.table_schema = 'public'
      AND actual.table_name = required.table_name
      AND actual.column_name = required.column_name
  );

  IF v_missing IS NOT NULL THEN
    RAISE EXCEPTION
      'Provider catalog prerequisites are missing: %.',
      pg_catalog.array_to_string(v_missing, ', ');
  END IF;

  IF EXISTS (
    SELECT 1
    FROM pg_class
    WHERE oid IN (
      to_regclass('public.service_categories'),
      to_regclass('public.provider_services')
    )
      AND relkind NOT IN ('r', 'p')
  ) THEN
    RAISE EXCEPTION
      'Existing provider catalog relations must be ordinary or partitioned tables.';
  END IF;

  IF NOT EXISTS (
    SELECT 1
    FROM pg_attribute
    WHERE attrelid = 'public.provider_profiles'::regclass
      AND attname = 'user_id'
      AND atttypid = 'uuid'::regtype
      AND NOT attisdropped
  ) THEN
    RAISE EXCEPTION 'public.provider_profiles.user_id must be uuid.';
  END IF;

  IF NOT EXISTS (
    SELECT 1
    FROM pg_attribute
    WHERE attrelid = 'public.provider_profiles'::regclass
      AND attname = 'category_ids'
      AND atttypid = 'text[]'::regtype
      AND NOT attisdropped
  ) THEN
    RAISE EXCEPTION 'public.provider_profiles.category_ids must be text[].';
  END IF;

  IF NOT EXISTS (
    SELECT 1
    FROM pg_attribute
    WHERE attrelid = 'public.provider_profiles'::regclass
      AND attname = 'is_published'
      AND atttypid = 'boolean'::regtype
      AND NOT attisdropped
  ) THEN
    RAISE EXCEPTION 'public.provider_profiles.is_published must be boolean.';
  END IF;

  IF to_regclass('public.service_categories') IS NOT NULL THEN
    IF EXISTS (
      SELECT 1
      FROM unnest(ARRAY[
        'id', 'name', 'description', 'icon', 'is_active',
        'created_at', 'updated_at'
      ]) AS required(column_name)
      WHERE NOT EXISTS (
        SELECT 1
        FROM pg_attribute
        WHERE attrelid = 'public.service_categories'::regclass
          AND attname = required.column_name
          AND NOT attisdropped
      )
    ) THEN
      RAISE EXCEPTION
        'Existing public.service_categories has an incompatible column layout.';
    END IF;

    IF NOT EXISTS (
      SELECT 1
      FROM pg_attribute
      WHERE attrelid = 'public.service_categories'::regclass
        AND attname = 'id'
        AND atttypid = 'text'::regtype
        AND NOT attisdropped
    ) THEN
      RAISE EXCEPTION 'Existing public.service_categories.id must be text.';
    END IF;

    IF EXISTS (
      SELECT 1
      FROM (VALUES
        ('name', 'text'),
        ('description', 'text'),
        ('icon', 'text'),
        ('is_active', 'boolean'),
        ('created_at', 'timestamp with time zone'),
        ('updated_at', 'timestamp with time zone')
      ) AS required(column_name, type_name)
      JOIN pg_attribute AS actual
        ON actual.attrelid = 'public.service_categories'::regclass
       AND actual.attname = required.column_name
      WHERE actual.atttypid <> required.type_name::regtype::oid
        AND NOT actual.attisdropped
    ) THEN
      RAISE EXCEPTION
        'Existing public.service_categories has incompatible column types.';
    END IF;
  END IF;

  IF to_regclass('public.provider_services') IS NOT NULL THEN
    IF EXISTS (
      SELECT 1
      FROM unnest(ARRAY[
        'id', 'provider_id', 'category_id', 'description',
        'price_amount', 'currency', 'created_at', 'updated_at'
      ]) AS required(column_name)
      WHERE NOT EXISTS (
        SELECT 1
        FROM pg_attribute
        WHERE attrelid = 'public.provider_services'::regclass
          AND attname = required.column_name
          AND NOT attisdropped
      )
    ) THEN
      RAISE EXCEPTION
        'Existing public.provider_services has an incompatible column layout.';
    END IF;

    IF
       NOT EXISTS (
         SELECT 1 FROM pg_attribute
         WHERE attrelid = 'public.provider_services'::regclass
           AND attname = 'id' AND atttypid = 'uuid'::regtype
           AND NOT attisdropped
       )
       OR NOT EXISTS (
         SELECT 1 FROM pg_attribute
         WHERE attrelid = 'public.provider_services'::regclass
           AND attname = 'provider_id' AND atttypid = 'uuid'::regtype
           AND NOT attisdropped
       )
       OR NOT EXISTS (
         SELECT 1 FROM pg_attribute
         WHERE attrelid = 'public.provider_services'::regclass
           AND attname = 'category_id' AND atttypid = 'text'::regtype
           AND NOT attisdropped
       )
       OR NOT EXISTS (
         SELECT 1 FROM pg_attribute
         WHERE attrelid = 'public.provider_services'::regclass
           AND attname = 'description' AND atttypid = 'text'::regtype
           AND NOT attisdropped
       )
       OR NOT EXISTS (
         SELECT 1 FROM pg_attribute
         WHERE attrelid = 'public.provider_services'::regclass
           AND attname = 'price_amount'
           AND atttypid = 'numeric'::regtype
           AND NOT attisdropped
       )
       OR NOT EXISTS (
         SELECT 1 FROM pg_attribute
         WHERE attrelid = 'public.provider_services'::regclass
           AND attname = 'currency' AND atttypid = 'text'::regtype
           AND NOT attisdropped
       )
    THEN
      RAISE EXCEPTION
        'Existing public.provider_services has incompatible column types.';
    END IF;

    IF NOT EXISTS (
      SELECT 1
      FROM pg_attribute
      WHERE attrelid = 'public.provider_services'::regclass
        AND attname = 'provider_id'
        AND attnotnull
        AND NOT attisdropped
    ) THEN
      RAISE EXCEPTION
        'Existing public.provider_services.provider_id must be NOT NULL.';
    END IF;

    IF EXISTS (
      SELECT 1
      FROM (VALUES
        ('created_at', 'timestamp with time zone'),
        ('updated_at', 'timestamp with time zone')
      ) AS required(column_name, type_name)
      JOIN pg_attribute AS actual
        ON actual.attrelid = 'public.provider_services'::regclass
       AND actual.attname = required.column_name
      WHERE actual.atttypid <> required.type_name::regtype::oid
        AND NOT actual.attisdropped
    ) THEN
      RAISE EXCEPTION
        'Existing public.provider_services has incompatible column types.';
    END IF;
  END IF;

  SELECT array_agg(
    format('%I.%I policy %I', namespace.nspname, relation.relname, policy.polname)
    ORDER BY relation.relname, policy.polname
  )
  INTO v_policy_conflicts
  FROM pg_policy AS policy
  JOIN pg_class AS relation
    ON relation.oid = policy.polrelid
  JOIN pg_namespace AS namespace
    ON namespace.oid = relation.relnamespace
  WHERE namespace.nspname = 'public'
    AND relation.relname IN ('service_categories', 'provider_services')
    AND NOT (
      policy.polpermissive IS TRUE
      AND policy.polroles = ARRAY[
        (SELECT oid FROM pg_roles WHERE rolname = 'authenticated')
      ]
      AND CASE
        WHEN relation.relname = 'service_categories'
          AND policy.polname = 'service_categories_read_active'
          THEN policy.polcmd = 'r'
            AND policy.polwithcheck IS NULL
            AND (
              pg_get_expr(policy.polqual, policy.polrelid) = 'is_active'
              OR pg_get_expr(policy.polqual, policy.polrelid)
                ILIKE '%is_active IS TRUE%'
            )
            AND pg_get_expr(policy.polqual, policy.polrelid) NOT ILIKE '%NOT %'
            AND pg_get_expr(policy.polqual, policy.polrelid) NOT ILIKE '% OR %'
        WHEN relation.relname = 'service_categories'
          AND policy.polname = 'service_categories_read_admin'
          THEN policy.polcmd = 'r'
            AND policy.polwithcheck IS NULL
            AND pg_get_expr(policy.polqual, policy.polrelid)
              ILIKE '%homefix_user_has_role%'
            AND pg_get_expr(policy.polqual, policy.polrelid) ILIKE '%''admin''%'
            AND pg_get_expr(policy.polqual, policy.polrelid) NOT ILIKE '%NOT %'
            AND pg_get_expr(policy.polqual, policy.polrelid) NOT ILIKE '%false%'
            AND pg_get_expr(policy.polqual, policy.polrelid) NOT ILIKE '% OR %'
        WHEN relation.relname = 'provider_services'
          AND policy.polname = 'provider_services_read_published'
          THEN policy.polcmd = 'r'
            AND policy.polwithcheck IS NULL
            AND pg_get_expr(policy.polqual, policy.polrelid)
              ILIKE '%homefix_user_has_role%'
            AND pg_get_expr(policy.polqual, policy.polrelid) ILIKE '%''customer''%'
            AND pg_get_expr(policy.polqual, policy.polrelid)
              ILIKE '%profile.user_id = provider_services.provider_id%'
            AND pg_get_expr(policy.polqual, policy.polrelid)
              ILIKE '%profile.is_published IS TRUE%'
            AND (
              pg_get_expr(policy.polqual, policy.polrelid)
                ILIKE '%profile.category_ids @> ARRAY[provider_services.category_id]%'
              OR pg_get_expr(policy.polqual, policy.polrelid)
                ILIKE '%provider_services.category_id = ANY%profile.category_ids%'
            )
            AND pg_get_expr(policy.polqual, policy.polrelid)
              ILIKE '%category.is_active IS TRUE%'
            AND pg_get_expr(policy.polqual, policy.polrelid) NOT ILIKE '%NOT %'
            AND pg_get_expr(policy.polqual, policy.polrelid) NOT ILIKE '%false%'
            AND pg_get_expr(policy.polqual, policy.polrelid) NOT ILIKE '% OR %'
        WHEN relation.relname = 'provider_services'
          AND policy.polname = 'provider_services_read_owner'
          THEN policy.polcmd = 'r'
            AND policy.polwithcheck IS NULL
            AND pg_get_expr(policy.polqual, policy.polrelid)
              ILIKE '%homefix_user_has_role%'
            AND pg_get_expr(policy.polqual, policy.polrelid) ILIKE '%''provider''%'
            AND pg_get_expr(policy.polqual, policy.polrelid)
              ILIKE '%provider_id = ( SELECT auth.uid()%'
            AND pg_get_expr(policy.polqual, policy.polrelid) NOT ILIKE '%NOT %'
            AND pg_get_expr(policy.polqual, policy.polrelid) NOT ILIKE '%false%'
            AND pg_get_expr(policy.polqual, policy.polrelid) NOT ILIKE '% OR %'
        WHEN relation.relname = 'provider_services'
          AND policy.polname = 'provider_services_read_admin'
          THEN policy.polcmd = 'r'
            AND policy.polwithcheck IS NULL
            AND pg_get_expr(policy.polqual, policy.polrelid)
              ILIKE '%homefix_user_has_role%'
            AND pg_get_expr(policy.polqual, policy.polrelid) ILIKE '%''admin''%'
            AND pg_get_expr(policy.polqual, policy.polrelid) NOT ILIKE '%NOT %'
            AND pg_get_expr(policy.polqual, policy.polrelid) NOT ILIKE '%false%'
            AND pg_get_expr(policy.polqual, policy.polrelid) NOT ILIKE '% OR %'
        WHEN relation.relname = 'provider_services'
          AND policy.polname = 'provider_services_insert_owner'
          THEN policy.polcmd = 'a'
            AND policy.polqual IS NULL
            AND pg_get_expr(policy.polwithcheck, policy.polrelid)
              ILIKE '%homefix_user_has_role%'
            AND pg_get_expr(policy.polwithcheck, policy.polrelid) ILIKE '%''provider''%'
            AND pg_get_expr(policy.polwithcheck, policy.polrelid)
              ILIKE '%provider_id = ( SELECT auth.uid()%'
            AND pg_get_expr(policy.polwithcheck, policy.polrelid) NOT ILIKE '%NOT %'
            AND pg_get_expr(policy.polwithcheck, policy.polrelid) NOT ILIKE '%false%'
            AND pg_get_expr(policy.polwithcheck, policy.polrelid) NOT ILIKE '% OR %'
        WHEN relation.relname = 'provider_services'
          AND policy.polname = 'provider_services_update_owner'
          THEN policy.polcmd = 'w'
            AND pg_get_expr(policy.polqual, policy.polrelid)
              ILIKE '%homefix_user_has_role%'
            AND pg_get_expr(policy.polqual, policy.polrelid) ILIKE '%''provider''%'
            AND pg_get_expr(policy.polqual, policy.polrelid)
              ILIKE '%provider_id = ( SELECT auth.uid()%'
            AND pg_get_expr(policy.polqual, policy.polrelid) NOT ILIKE '%NOT %'
            AND pg_get_expr(policy.polqual, policy.polrelid) NOT ILIKE '%false%'
            AND pg_get_expr(policy.polqual, policy.polrelid) NOT ILIKE '% OR %'
            AND pg_get_expr(policy.polwithcheck, policy.polrelid)
              ILIKE '%homefix_user_has_role%'
            AND pg_get_expr(policy.polwithcheck, policy.polrelid) ILIKE '%''provider''%'
            AND pg_get_expr(policy.polwithcheck, policy.polrelid)
              ILIKE '%provider_id = ( SELECT auth.uid()%'
            AND pg_get_expr(policy.polwithcheck, policy.polrelid) NOT ILIKE '%NOT %'
            AND pg_get_expr(policy.polwithcheck, policy.polrelid) NOT ILIKE '%false%'
            AND pg_get_expr(policy.polwithcheck, policy.polrelid) NOT ILIKE '% OR %'
        WHEN relation.relname = 'provider_services'
          AND policy.polname = 'provider_services_delete_owner'
          THEN policy.polcmd = 'd'
            AND policy.polwithcheck IS NULL
            AND pg_get_expr(policy.polqual, policy.polrelid)
              ILIKE '%homefix_user_has_role%'
            AND pg_get_expr(policy.polqual, policy.polrelid) ILIKE '%''provider''%'
            AND pg_get_expr(policy.polqual, policy.polrelid)
              ILIKE '%provider_id = ( SELECT auth.uid()%'
            AND pg_get_expr(policy.polqual, policy.polrelid) NOT ILIKE '%NOT %'
            AND pg_get_expr(policy.polqual, policy.polrelid) NOT ILIKE '%false%'
            AND pg_get_expr(policy.polqual, policy.polrelid) NOT ILIKE '% OR %'
        ELSE false
      END
    );

  IF v_policy_conflicts IS NOT NULL THEN
    RAISE EXCEPTION
      'Existing provider catalog RLS policies are incompatible and were not changed: %.',
      pg_catalog.array_to_string(v_policy_conflicts, ', ');
  END IF;
END;
$preflight$;

CREATE TABLE IF NOT EXISTS public.service_categories (
  id text PRIMARY KEY CHECK (id ~ '^[a-z0-9]+(?:-[a-z0-9]+)*$'),
  name text NOT NULL CHECK (char_length(btrim(name)) BETWEEN 2 AND 80),
  description text NOT NULL DEFAULT '',
  icon text NOT NULL DEFAULT '✦',
  is_active boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE UNIQUE INDEX IF NOT EXISTS service_categories_name_ci_unique
  ON public.service_categories (lower(name));

INSERT INTO public.service_categories (id, name, description, icon)
VALUES
  ('plumber', 'Plumber', 'Plumbing installation and repair.', '🪠'),
  ('electrician', 'Electrician', 'Residential electrical installation and repair.', '⚡'),
  ('painter', 'Painter', 'Interior and exterior painting services.', '🎨'),
  ('cleaner', 'Cleaner', 'Residential cleaning services.', '🧹'),
  ('carpenter', 'Carpenter', 'Carpentry and home woodwork.', '🪚'),
  ('furniture-maker', 'Furniture Maker', 'Custom furniture making and repair.', '🪑'),
  ('ac-technician', 'AC Technician', 'Air-conditioning installation and repair.', '❄️'),
  ('tiler', 'Tiler', 'Floor and wall tiling services.', '🧱'),
  ('roofer', 'Roofer', 'Roof inspection, repair, and installation.', '🏠'),
  ('handyman', 'Handyman', 'General home maintenance and repairs.', '🛠️'),
  ('generator-repairer', 'Generator Repairer', 'Generator servicing and repair.', '⚙️'),
  ('cctv-installer', 'CCTV Installer', 'CCTV installation and maintenance.', '📹'),
  ('pop-ceiling-installer', 'POP Ceiling Installer', 'POP ceiling installation and repair.', '🏗️'),
  ('tv-installer', 'TV Installer', 'Television mounting and installation.', '📺'),
  ('appliance-installer', 'Appliance Installer', 'Home appliance installation.', '🔌'),
  ('door-installer', 'Door Installer', 'Door installation and repair.', '🚪'),
  ('window-installer', 'Window Installer', 'Window installation and repair.', '🪟'),
  ('other-home-services', 'Other Home Services', 'Other residential services.', '✦')
ON CONFLICT (id) DO UPDATE
SET
  name = EXCLUDED.name,
  description = EXCLUDED.description,
  icon = EXCLUDED.icon,
  is_active = public.service_categories.is_active,
  updated_at = now();

CREATE TABLE IF NOT EXISTS public.provider_services (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  provider_id uuid NOT NULL REFERENCES public.provider_profiles (user_id) ON DELETE CASCADE,
  category_id text NOT NULL REFERENCES public.service_categories (id) ON UPDATE CASCADE ON DELETE RESTRICT,
  description text NOT NULL DEFAULT '',
  price_amount numeric(12, 2) NOT NULL CHECK (price_amount >= 0),
  currency text NOT NULL DEFAULT 'NGN' CHECK (currency ~ '^[A-Z]{3}$'),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (provider_id, category_id)
);

CREATE INDEX IF NOT EXISTS provider_services_category_idx
  ON public.provider_services (category_id, provider_id);

ALTER TABLE public.service_categories ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.provider_services ENABLE ROW LEVEL SECURITY;

CREATE OR REPLACE FUNCTION public.homefix_validate_provider_service()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog
AS $function$
DECLARE
  v_provider_id uuid := auth.uid();
BEGIN
  IF v_provider_id IS NULL
     OR NOT public.homefix_user_has_role('provider') THEN
    RAISE EXCEPTION 'An authenticated provider account is required.'
      USING ERRCODE = '42501';
  END IF;

  IF NEW.category_id IS NULL
     OR pg_catalog.char_length(pg_catalog.btrim(NEW.description)) > 1000
     OR NEW.price_amount IS NULL
     OR NEW.price_amount < 0
     OR NEW.price_amount > 9999999999.99
     OR NEW.currency IS NULL
     OR NEW.currency !~ '^[A-Z]{3}$'
     OR NOT EXISTS (
       SELECT 1
       FROM public.provider_profiles AS profile
       JOIN public.service_categories AS category
         ON category.id = NEW.category_id
       WHERE profile.user_id = v_provider_id
         AND profile.category_ids @> ARRAY[NEW.category_id]
         AND category.is_active IS TRUE
     ) THEN
    RAISE EXCEPTION 'The provider service details are invalid.'
      USING ERRCODE = '22023';
  END IF;

  NEW.provider_id := v_provider_id;
  NEW.category_id := pg_catalog.btrim(NEW.category_id);
  NEW.description := pg_catalog.btrim(NEW.description);
  NEW.updated_at := pg_catalog.now();
  RETURN NEW;
END;
$function$;

REVOKE ALL ON FUNCTION public.homefix_validate_provider_service()
  FROM PUBLIC, anon, authenticated, service_role;

DROP TRIGGER IF EXISTS provider_services_validate_owner_and_category
  ON public.provider_services;
CREATE TRIGGER provider_services_validate_owner_and_category
  BEFORE INSERT OR UPDATE ON public.provider_services
  FOR EACH ROW
  EXECUTE FUNCTION public.homefix_validate_provider_service();

CREATE OR REPLACE FUNCTION public.save_my_provider_service(
  p_category_id text,
  p_description text,
  p_price_amount numeric,
  p_currency text DEFAULT 'NGN'
)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog
AS $function$
DECLARE
  v_provider_id uuid := auth.uid();
  v_service_id uuid;
BEGIN
  IF v_provider_id IS NULL
     OR NOT public.homefix_user_has_role('provider') THEN
    RAISE EXCEPTION 'An authenticated provider account is required.'
      USING ERRCODE = '42501';
  END IF;

  IF p_category_id IS NULL
     OR p_description IS NULL
     OR pg_catalog.char_length(pg_catalog.btrim(p_description)) > 1000
     OR p_price_amount IS NULL
     OR p_price_amount < 0
     OR p_price_amount > 9999999999.99
     OR p_currency IS NULL
     OR p_currency !~ '^[A-Z]{3}$'
     OR NOT EXISTS (
       SELECT 1
       FROM public.service_categories AS category
       JOIN public.provider_profiles AS profile
         ON profile.user_id = v_provider_id
       WHERE category.id = pg_catalog.btrim(p_category_id)
         AND category.is_active IS TRUE
         AND profile.category_ids @> ARRAY[pg_catalog.btrim(p_category_id)]
     ) THEN
    RAISE EXCEPTION 'The provider service details are invalid.'
      USING ERRCODE = '22023';
  END IF;

  INSERT INTO public.provider_services (
    provider_id,
    category_id,
    description,
    price_amount,
    currency
  )
  VALUES (
    v_provider_id,
    pg_catalog.btrim(p_category_id),
    pg_catalog.btrim(p_description),
    p_price_amount,
    p_currency
  )
  ON CONFLICT (provider_id, category_id) DO UPDATE
  SET
    description = EXCLUDED.description,
    price_amount = EXCLUDED.price_amount,
    currency = EXCLUDED.currency,
    updated_at = pg_catalog.now()
  RETURNING id INTO v_service_id;

  RETURN v_service_id;
END;
$function$;

REVOKE ALL ON TABLE public.service_categories,
  public.provider_services
  FROM PUBLIC, anon, authenticated, service_role;

GRANT SELECT ON TABLE public.service_categories,
  public.provider_services
  TO authenticated;

GRANT INSERT (
  category_id,
  description,
  price_amount,
  currency
) ON TABLE public.provider_services TO authenticated;

GRANT UPDATE (
  category_id,
  description,
  price_amount,
  currency
) ON TABLE public.provider_services TO authenticated;

GRANT DELETE ON TABLE public.provider_services TO authenticated;

DROP POLICY IF EXISTS service_categories_read_active
  ON public.service_categories;
CREATE POLICY service_categories_read_active
  ON public.service_categories FOR SELECT TO authenticated
  USING (is_active IS TRUE);

DROP POLICY IF EXISTS provider_services_read_published
  ON public.provider_services;
CREATE POLICY provider_services_read_published
  ON public.provider_services FOR SELECT TO authenticated
  USING (
    public.homefix_user_has_role('customer')
    AND EXISTS (
      SELECT 1
      FROM public.provider_profiles AS profile
      JOIN public.service_categories AS category
        ON category.id = provider_services.category_id
      WHERE profile.user_id = provider_services.provider_id
        AND profile.is_published IS TRUE
        AND profile.category_ids @> ARRAY[provider_services.category_id]
        AND category.is_active IS TRUE
    )
  );

DROP POLICY IF EXISTS provider_services_read_owner
  ON public.provider_services;
CREATE POLICY provider_services_read_owner
  ON public.provider_services FOR SELECT TO authenticated
  USING (
    provider_id = (SELECT auth.uid())
    AND public.homefix_user_has_role('provider')
  );

DROP POLICY IF EXISTS provider_services_insert_owner
  ON public.provider_services;
CREATE POLICY provider_services_insert_owner
  ON public.provider_services FOR INSERT TO authenticated
  WITH CHECK (
    public.homefix_user_has_role('provider')
    AND provider_id = (SELECT auth.uid())
  );

DROP POLICY IF EXISTS provider_services_update_owner
  ON public.provider_services;
CREATE POLICY provider_services_update_owner
  ON public.provider_services FOR UPDATE TO authenticated
  USING (
    provider_id = (SELECT auth.uid())
    AND public.homefix_user_has_role('provider')
  )
  WITH CHECK (
    provider_id = (SELECT auth.uid())
    AND public.homefix_user_has_role('provider')
  );

DROP POLICY IF EXISTS provider_services_delete_owner
  ON public.provider_services;
CREATE POLICY provider_services_delete_owner
  ON public.provider_services FOR DELETE TO authenticated
  USING (
    provider_id = (SELECT auth.uid())
    AND public.homefix_user_has_role('provider')
  );

REVOKE ALL ON FUNCTION public.save_my_provider_service(text, text, numeric, text)
  FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.save_my_provider_service(text, text, numeric, text)
  TO authenticated;

DO $postflight$
BEGIN
  IF to_regclass('public.service_categories') IS NULL
     OR to_regclass('public.provider_services') IS NULL
     OR (
       SELECT count(*)
       FROM pg_class
       WHERE oid IN (
         'public.service_categories'::regclass,
         'public.provider_services'::regclass
       )
       AND relrowsecurity IS TRUE
     ) <> 2 THEN
    RAISE EXCEPTION 'Provider catalog tables or RLS are missing after migration.';
  END IF;

  IF NOT has_table_privilege('authenticated', 'public.service_categories', 'SELECT')
     OR NOT has_table_privilege('authenticated', 'public.provider_services', 'SELECT')
     OR NOT has_column_privilege(
       'authenticated', 'public.provider_services', 'category_id', 'INSERT'
     )
     OR has_table_privilege(
       'authenticated', 'public.provider_services', 'INSERT'
     )
     OR has_table_privilege(
       'authenticated', 'public.provider_services', 'UPDATE'
     ) THEN
    RAISE EXCEPTION 'Provider catalog privileges do not match the intended access.';
  END IF;

  IF has_column_privilege(
       'authenticated', 'public.provider_services', 'provider_id', 'INSERT'
     )
     OR has_column_privilege(
       'authenticated', 'public.provider_services', 'provider_id', 'UPDATE'
     )
     OR has_table_privilege(
       'anon', 'public.provider_services', 'SELECT'
     )
     OR has_table_privilege(
       'anon', 'public.service_categories', 'SELECT'
     ) THEN
    RAISE EXCEPTION 'Unsafe catalog privileges remain after migration.';
  END IF;
END;
$postflight$;


-- END SOURCE MIGRATION: 20261123120000_provider_catalog_only.sql

-- BEGIN SOURCE MIGRATION: 20261123190000_conversation_message_attachments.sql
DO $preflight$
DECLARE
  v_relation oid;
BEGIN
  IF to_regclass('public.conversations') IS NULL
     OR to_regclass('public.conversation_messages') IS NULL
     OR to_regclass('storage.buckets') IS NULL
     OR to_regclass('storage.objects') IS NULL THEN
    RAISE EXCEPTION
      'Conversation attachment migration prerequisites are missing.';
  END IF;

  SELECT c.oid
  INTO v_relation
  FROM pg_catalog.pg_class AS c
  WHERE c.oid = to_regclass('storage.objects')
    AND c.relrowsecurity IS TRUE;
  IF v_relation IS NULL THEN
    RAISE EXCEPTION
      'RLS must be enabled on storage.objects before adding message media.';
  END IF;

  IF EXISTS (
    SELECT 1
    FROM pg_catalog.pg_attribute AS a
    WHERE a.attrelid = to_regclass('public.conversation_messages')
      AND a.attname = 'attachment_path'
      AND a.attnum > 0
      AND NOT a.attisdropped
  ) THEN
    RAISE EXCEPTION
      'conversation_messages.attachment_path already exists; reconcile the column before continuing.';
  END IF;

  IF EXISTS (
    SELECT 1
    FROM pg_catalog.pg_constraint
    WHERE conrelid = to_regclass('public.conversation_messages')
      AND conname = 'conversation_messages_attachment_path_check'
  ) THEN
    RAISE EXCEPTION
      'Constraint conversation_messages_attachment_path_check already exists; reconcile it before continuing.';
  END IF;

  IF EXISTS (
    SELECT 1
    FROM storage.buckets
    WHERE id = 'homefix-message-media'
  ) THEN
    RAISE EXCEPTION
      'Bucket homefix-message-media already exists; reconcile its configuration before continuing.';
  END IF;

  IF EXISTS (
    SELECT 1
    FROM pg_catalog.pg_policies
    WHERE schemaname = 'storage'
      AND tablename = 'objects'
      AND policyname IN (
        'conversation_message_media_upload_participant',
        'conversation_message_media_read_participant',
        'conversation_message_media_delete_unattached',
        'conversation_message_media_upload_scope',
        'conversation_message_media_read_scope',
        'conversation_message_media_update_scope',
        'conversation_message_media_delete_scope',
        'conversation_message_media_upload_fence_anon',
        'conversation_message_media_read_fence_anon',
        'conversation_message_media_delete_fence_anon'
      )
  ) THEN
    RAISE EXCEPTION
      'A conversation message media policy name already exists; reconcile it before continuing.';
  END IF;

  IF to_regprocedure(
    'public.send_conversation_message_with_attachment(uuid,text,text)'
  ) IS NOT NULL THEN
    RAISE EXCEPTION
      'send_conversation_message_with_attachment already exists; reconcile it before continuing.';
  END IF;
END;
$preflight$;

ALTER TABLE public.conversation_messages
  ADD COLUMN attachment_path text;

ALTER TABLE public.conversation_messages
  ADD CONSTRAINT conversation_messages_attachment_path_check
  CHECK (
    attachment_path IS NULL
    OR (
      attachment_path !~ '(^|/)\.\.?(/|$)'
      AND split_part(attachment_path, '/', 1) = sender_id::text
      AND split_part(attachment_path, '/', 2) = conversation_id::text
      AND split_part(attachment_path, '/', 3) <> ''
      AND split_part(attachment_path, '/', 4) = ''
    )
  );

INSERT INTO storage.buckets (
  id,
  name,
  public,
  allowed_mime_types,
  file_size_limit
)
VALUES (
  'homefix-message-media',
  'homefix-message-media',
  false,
  ARRAY['image/jpeg', 'image/png', 'image/webp'],
  10485760
);

CREATE POLICY conversation_message_media_upload_participant
  ON storage.objects
  AS PERMISSIVE
  FOR INSERT
  TO authenticated
  WITH CHECK (
    bucket_id = 'homefix-message-media'
    AND (storage.foldername(name))[1] = (SELECT auth.uid())::text
    AND EXISTS (
      SELECT 1
      FROM public.conversations AS conversation
      WHERE conversation.id::text = (storage.foldername(name))[2]
        AND (
          (
            conversation.customer_id = (SELECT auth.uid())
            AND public.homefix_user_has_role('customer')
          )
          OR (
            conversation.provider_id = (SELECT auth.uid())
            AND public.homefix_user_has_role('provider')
          )
        )
    )
  );

CREATE POLICY conversation_message_media_read_participant
  ON storage.objects
  AS PERMISSIVE
  FOR SELECT
  TO authenticated
  USING (
    bucket_id = 'homefix-message-media'
    AND EXISTS (
      SELECT 1
      FROM public.conversations AS conversation
      WHERE conversation.id::text = (storage.foldername(name))[2]
        AND (
          (
            conversation.customer_id = (SELECT auth.uid())
            AND public.homefix_user_has_role('customer')
          )
          OR (
            conversation.provider_id = (SELECT auth.uid())
            AND public.homefix_user_has_role('provider')
          )
        )
        AND (storage.foldername(name))[1] IN (
          conversation.customer_id::text,
          conversation.provider_id::text
        )
    )
  );

CREATE POLICY conversation_message_media_upload_scope
  ON storage.objects
  AS RESTRICTIVE
  FOR INSERT
  TO authenticated
  WITH CHECK (
    bucket_id <> 'homefix-message-media'
    OR (
      (storage.foldername(name))[1] = (SELECT auth.uid())::text
      AND EXISTS (
        SELECT 1
        FROM public.conversations AS conversation
        WHERE conversation.id::text = (storage.foldername(name))[2]
          AND (
            (
              conversation.customer_id = (SELECT auth.uid())
              AND public.homefix_user_has_role('customer')
            )
            OR (
              conversation.provider_id = (SELECT auth.uid())
              AND public.homefix_user_has_role('provider')
            )
          )
      )
    )
  );

CREATE POLICY conversation_message_media_upload_fence_anon
  ON storage.objects
  AS RESTRICTIVE
  FOR INSERT
  TO anon
  WITH CHECK (bucket_id <> 'homefix-message-media');

CREATE POLICY conversation_message_media_read_scope
  ON storage.objects
  AS RESTRICTIVE
  FOR SELECT
  TO authenticated
  USING (
    bucket_id <> 'homefix-message-media'
    OR EXISTS (
      SELECT 1
      FROM public.conversations AS conversation
      WHERE conversation.id::text = (storage.foldername(name))[2]
        AND (storage.foldername(name))[1] IN (
          conversation.customer_id::text,
          conversation.provider_id::text
        )
        AND (
          (
            conversation.customer_id = (SELECT auth.uid())
            AND public.homefix_user_has_role('customer')
          )
          OR (
            conversation.provider_id = (SELECT auth.uid())
            AND public.homefix_user_has_role('provider')
          )
        )
    )
  );

CREATE POLICY conversation_message_media_read_fence_anon
  ON storage.objects
  AS RESTRICTIVE
  FOR SELECT
  TO anon
  USING (bucket_id <> 'homefix-message-media');

CREATE POLICY conversation_message_media_update_scope
  ON storage.objects
  AS RESTRICTIVE
  FOR UPDATE
  TO public
  USING (bucket_id <> 'homefix-message-media')
  WITH CHECK (bucket_id <> 'homefix-message-media');

CREATE POLICY conversation_message_media_delete_scope
  ON storage.objects
  AS RESTRICTIVE
  FOR DELETE
  TO authenticated
  USING (
    bucket_id <> 'homefix-message-media'
    OR (
      (storage.foldername(name))[1] = (SELECT auth.uid())::text
      AND EXISTS (
        SELECT 1
        FROM public.conversations AS conversation
        WHERE conversation.id::text = (storage.foldername(name))[2]
          AND (
            (
              conversation.customer_id = (SELECT auth.uid())
              AND public.homefix_user_has_role('customer')
            )
            OR (
              conversation.provider_id = (SELECT auth.uid())
              AND public.homefix_user_has_role('provider')
            )
          )
      )
      AND NOT EXISTS (
        SELECT 1
        FROM public.conversation_messages AS message
        WHERE message.attachment_path = name
      )
    )
  );

CREATE POLICY conversation_message_media_delete_fence_anon
  ON storage.objects
  AS RESTRICTIVE
  FOR DELETE
  TO anon
  USING (bucket_id <> 'homefix-message-media');

CREATE POLICY conversation_message_media_delete_unattached
  ON storage.objects
  AS PERMISSIVE
  FOR DELETE
  TO authenticated
  USING (
    bucket_id = 'homefix-message-media'
    AND (storage.foldername(name))[1] = (SELECT auth.uid())::text
    AND EXISTS (
      SELECT 1
      FROM public.conversations AS conversation
      WHERE conversation.id::text = (storage.foldername(name))[2]
        AND (
          (
            conversation.customer_id = (SELECT auth.uid())
            AND public.homefix_user_has_role('customer')
          )
          OR (
            conversation.provider_id = (SELECT auth.uid())
            AND public.homefix_user_has_role('provider')
          )
        )
    )
    AND NOT EXISTS (
      SELECT 1
      FROM public.conversation_messages AS message
      WHERE message.attachment_path = name
    )
  );

CREATE FUNCTION public.send_conversation_message_with_attachment(
  p_conversation_id uuid,
  p_body text,
  p_attachment_path text
)
RETURNS public.conversation_messages
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog
AS $function$
DECLARE
  v_user_id uuid := auth.uid();
  v_conversation public.conversations%ROWTYPE;
  v_message public.conversation_messages%ROWTYPE;
  v_body text := NULLIF(pg_catalog.btrim(COALESCE(p_body, '')), '');
BEGIN
  IF v_user_id IS NULL
     OR (v_body IS NULL AND p_attachment_path IS NULL)
     OR pg_catalog.char_length(COALESCE(v_body, '')) > 4000 THEN
    RAISE EXCEPTION
      'A message or image attachment is required; message text must be at most 4,000 characters.'
      USING ERRCODE = '22023';
  END IF;

  SELECT conversation.*
  INTO v_conversation
  FROM public.conversations AS conversation
  WHERE conversation.id = p_conversation_id
    AND (
      (
        conversation.customer_id = v_user_id
        AND public.homefix_user_has_role('customer')
      )
      OR (
        conversation.provider_id = v_user_id
        AND public.homefix_user_has_role('provider')
      )
    )
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'The conversation was not found for this account.'
      USING ERRCODE = '42501';
  END IF;

  IF p_attachment_path IS NOT NULL AND (
    p_attachment_path !~ (
      '^' || v_user_id::text || '/' || p_conversation_id::text || '/[^/]+$'
    )
    OR p_attachment_path ~ '(^|/)\.\.?(/|$)'
    OR p_attachment_path !~* '\.(jpe?g|png|webp)$'
    OR NOT EXISTS (
      SELECT 1
      FROM storage.objects AS object
      WHERE object.bucket_id = 'homefix-message-media'
        AND object.name = p_attachment_path
    )
  ) THEN
    RAISE EXCEPTION 'The uploaded conversation attachment is invalid.'
      USING ERRCODE = '22023';
  END IF;

  INSERT INTO public.conversation_messages (
    conversation_id,
    sender_id,
    body,
    attachment_path
  )
  VALUES (
    p_conversation_id,
    v_user_id,
    COALESCE(v_body, 'Image attachment'),
    p_attachment_path
  )
  RETURNING *
  INTO v_message;

  RETURN v_message;
END;
$function$;

REVOKE ALL ON FUNCTION
  public.send_conversation_message_with_attachment(uuid, text, text)
FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION
  public.send_conversation_message_with_attachment(uuid, text, text)
TO authenticated;

-- END SOURCE MIGRATION: 20261123190000_conversation_message_attachments.sql

-- BEGIN SOURCE MIGRATION: 20261123200000_booking_service_selection.sql

DO $preflight$
DECLARE
  v_service_attnum smallint;
  v_booking_service_attnum smallint;
BEGIN
  IF to_regclass('public.bookings') IS NULL
     OR to_regclass('public.provider_services') IS NULL
     OR to_regclass('public.service_categories') IS NULL THEN
    RAISE EXCEPTION
      'Bookings, provider services, and service categories are required before adding booking service selection.';
  END IF;

  IF to_regprocedure(
    'public.create_customer_booking(uuid,text,text,text,text,date,time,uuid)'
  ) IS NULL THEN
    RAISE EXCEPTION
      'The request-id booking RPC is required before adding booking service selection.';
  END IF;

  IF NOT EXISTS (
    SELECT 1
    FROM pg_attribute
    WHERE attrelid = 'public.provider_services'::regclass
      AND attname = 'id'
      AND atttypid = 'uuid'::regtype
      AND NOT attisdropped
  ) OR NOT EXISTS (
    SELECT 1
    FROM pg_attribute
    WHERE attrelid = 'public.provider_services'::regclass
      AND attname = 'provider_id'
      AND atttypid = 'uuid'::regtype
      AND NOT attisdropped
  ) OR NOT EXISTS (
    SELECT 1
    FROM pg_attribute
    WHERE attrelid = 'public.provider_services'::regclass
      AND attname = 'category_id'
      AND atttypid = 'text'::regtype
      AND NOT attisdropped
  ) OR NOT EXISTS (
    SELECT 1
    FROM pg_attribute
    WHERE attrelid = 'public.provider_services'::regclass
      AND attname = 'price_amount'
      AND atttypid = 'numeric'::regtype
      AND NOT attisdropped
  ) OR NOT EXISTS (
    SELECT 1
    FROM pg_attribute
    WHERE attrelid = 'public.provider_services'::regclass
      AND attname = 'currency'
      AND atttypid = 'text'::regtype
      AND NOT attisdropped
  ) OR NOT EXISTS (
    SELECT 1
    FROM pg_attribute
    WHERE attrelid = 'public.service_categories'::regclass
      AND attname = 'id'
      AND atttypid = 'text'::regtype
      AND NOT attisdropped
  ) OR NOT EXISTS (
    SELECT 1
    FROM pg_attribute
    WHERE attrelid = 'public.service_categories'::regclass
      AND attname = 'is_active'
      AND atttypid = 'boolean'::regtype
      AND NOT attisdropped
  ) THEN
    RAISE EXCEPTION
      'The existing provider_services or service_categories schema is incompatible with booking service selection.';
  END IF;

  IF EXISTS (
    SELECT 1
    FROM pg_attribute
    WHERE attrelid = 'public.bookings'::regclass
      AND attname = 'provider_service_id'
      AND atttypid <> 'uuid'::regtype
      AND NOT attisdropped
  ) OR EXISTS (
    SELECT 1
    FROM pg_attribute
    WHERE attrelid = 'public.bookings'::regclass
      AND attname = 'quoted_price_amount'
      AND atttypid <> 'numeric'::regtype
      AND NOT attisdropped
  ) OR EXISTS (
    SELECT 1
    FROM pg_attribute
    WHERE attrelid = 'public.bookings'::regclass
      AND attname = 'quoted_currency'
      AND atttypid <> 'text'::regtype
      AND NOT attisdropped
  ) THEN
    RAISE EXCEPTION
      'Existing booking service or quote columns have incompatible types; inspect public.bookings before continuing.';
  END IF;

  SELECT attnum INTO v_service_attnum
  FROM pg_attribute
  WHERE attrelid = 'public.provider_services'::regclass
    AND attname = 'id'
    AND NOT attisdropped;

  SELECT attnum INTO v_booking_service_attnum
  FROM pg_attribute
  WHERE attrelid = 'public.bookings'::regclass
    AND attname = 'provider_service_id'
    AND NOT attisdropped;

  IF EXISTS (
    SELECT 1
    FROM pg_constraint AS constraint_row
    WHERE constraint_row.conrelid = 'public.bookings'::regclass
      AND constraint_row.conname = 'bookings_provider_service_id_fkey'
      AND (
        constraint_row.contype <> 'f'
        OR constraint_row.confrelid <> 'public.provider_services'::regclass
        OR constraint_row.conkey <> ARRAY[v_booking_service_attnum]::smallint[]
        OR constraint_row.confkey <> ARRAY[v_service_attnum]::smallint[]
      )
  ) THEN
    RAISE EXCEPTION
      'Constraint bookings_provider_service_id_fkey already exists with an incompatible definition.';
  END IF;

  IF v_booking_service_attnum IS NOT NULL AND EXISTS (
    SELECT 1
    FROM pg_constraint AS constraint_row
    WHERE constraint_row.conrelid = 'public.bookings'::regclass
      AND constraint_row.contype = 'f'
      AND constraint_row.conkey = ARRAY[v_booking_service_attnum]::smallint[]
      AND (
        constraint_row.confrelid <> 'public.provider_services'::regclass
        OR constraint_row.confkey <> ARRAY[v_service_attnum]::smallint[]
      )
  ) THEN
    RAISE EXCEPTION
      'public.bookings.provider_service_id already references an incompatible table or column.';
  END IF;

END;
$preflight$;

ALTER TABLE public.bookings
  ADD COLUMN IF NOT EXISTS provider_service_id uuid,
  ADD COLUMN IF NOT EXISTS quoted_price_amount numeric(12, 2),
  ADD COLUMN IF NOT EXISTS quoted_currency text;

DO $constraints$
DECLARE
  v_booking_service_attnum smallint;
  v_service_attnum smallint;
BEGIN
  SELECT attnum INTO v_booking_service_attnum
  FROM pg_attribute
  WHERE attrelid = 'public.bookings'::regclass
    AND attname = 'provider_service_id'
    AND NOT attisdropped;

  SELECT attnum INTO v_service_attnum
  FROM pg_attribute
  WHERE attrelid = 'public.provider_services'::regclass
    AND attname = 'id'
    AND NOT attisdropped;

  IF NOT EXISTS (
    SELECT 1
    FROM pg_constraint
    WHERE conrelid = 'public.bookings'::regclass
      AND contype = 'f'
      AND conkey = ARRAY[v_booking_service_attnum]::smallint[]
      AND confrelid = 'public.provider_services'::regclass
      AND confkey = ARRAY[v_service_attnum]::smallint[]
  ) THEN
    ALTER TABLE public.bookings
      ADD CONSTRAINT bookings_provider_service_id_fkey
      FOREIGN KEY (provider_service_id)
      REFERENCES public.provider_services (id)
      ON DELETE SET NULL;
  END IF;

END;
$constraints$;

CREATE INDEX IF NOT EXISTS bookings_provider_service_idx
  ON public.bookings (provider_service_id)
  WHERE provider_service_id IS NOT NULL;

CREATE FUNCTION public.create_customer_booking_with_service(
  p_provider_id uuid,
  p_provider_service_id uuid,
  p_category_id text,
  p_description text,
  p_instructions text,
  p_service_address text,
  p_preferred_date date,
  p_preferred_time time,
  p_request_id uuid
)
RETURNS public.bookings
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog
AS $function$
DECLARE
  v_service public.provider_services%ROWTYPE;
  v_booking public.bookings%ROWTYPE;
BEGIN
  IF p_provider_service_id IS NULL THEN
    RAISE EXCEPTION 'Choose a service offered by this provider.'
      USING ERRCODE = '22023';
  END IF;

  SELECT service.*
  INTO v_service
  FROM public.provider_services AS service
  JOIN public.service_categories AS category
    ON category.id = service.category_id
  WHERE service.id = p_provider_service_id
    AND service.provider_id = p_provider_id
    AND service.category_id = p_category_id
    AND category.is_active IS TRUE
  FOR SHARE OF service, category;

  IF NOT FOUND THEN
    RAISE EXCEPTION
      'The selected service is unavailable for this provider or category.'
      USING ERRCODE = '22023';
  END IF;

  v_booking := public.create_customer_booking(
    p_provider_id,
    p_category_id,
    p_description,
    p_instructions,
    p_service_address,
    p_preferred_date,
    p_preferred_time,
    p_request_id
  );

  IF v_booking.provider_service_id IS NOT NULL THEN
    IF v_booking.provider_service_id <> p_provider_service_id THEN
      RAISE EXCEPTION
        'This booking request ID was already used for a different provider service.'
        USING ERRCODE = '23505';
    END IF;
    RETURN v_booking;
  END IF;

  UPDATE public.bookings
  SET provider_service_id = p_provider_service_id,
      quoted_price_amount = v_service.price_amount,
      quoted_currency = v_service.currency
  WHERE id = v_booking.id
    AND provider_service_id IS NULL
  RETURNING *
  INTO v_booking;

  IF NOT FOUND THEN
    RAISE EXCEPTION
      'The booking service could not be attached safely; start a new request.'
      USING ERRCODE = '40001';
  END IF;

  RETURN v_booking;
END;
$function$;

REVOKE ALL ON FUNCTION public.create_customer_booking_with_service(
  uuid, uuid, text, text, text, text, date, time, uuid
) FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.create_customer_booking_with_service(
  uuid, uuid, text, text, text, text, date, time, uuid
) TO authenticated;

CREATE FUNCTION public.get_provider_bookings_with_service()
RETURNS TABLE (
  id uuid,
  customer_id uuid,
  provider_id uuid,
  category_id text,
  description text,
  instructions text,
  service_address text,
  preferred_date date,
  preferred_time time,
  status text,
  created_at timestamptz,
  updated_at timestamptz,
  provider_service_id uuid,
  quoted_price_amount numeric,
  quoted_currency text,
  customer_name text,
  customer_phone text
)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog
AS $function$
DECLARE
  v_provider_id uuid := auth.uid();
BEGIN
  IF v_provider_id IS NULL
     OR NOT EXISTS (
       SELECT 1
       FROM public.user_roles AS role
       WHERE role.user_id = v_provider_id
         AND role.role::text = 'provider'
     ) THEN
    RAISE EXCEPTION 'An authenticated provider account is required.'
      USING ERRCODE = '42501';
  END IF;

  RETURN QUERY
  SELECT
    booking.id,
    booking.customer_id,
    booking.provider_id,
    booking.category_id,
    booking.description,
    booking.instructions,
    booking.service_address,
    booking.preferred_date,
    booking.preferred_time,
    booking.status,
    booking.created_at,
    booking.updated_at,
    booking.provider_service_id,
    booking.quoted_price_amount,
    booking.quoted_currency,
    profile.full_name,
    profile.phone
  FROM public.bookings AS booking
  LEFT JOIN public.profiles AS profile
    ON profile.id = booking.customer_id
  WHERE booking.provider_id = v_provider_id
  ORDER BY booking.created_at DESC;
END;
$function$;

REVOKE ALL ON FUNCTION public.get_provider_bookings_with_service()
  FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.get_provider_bookings_with_service()
  TO authenticated;


-- END SOURCE MIGRATION: 20261123200000_booking_service_selection.sql

-- BEGIN SOURCE MIGRATION: 20261123200100_customer_profile_media.sql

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


-- END SOURCE MIGRATION: 20261123200100_customer_profile_media.sql
CREATE TABLE public.homefix_admin_activity_audit (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  actor_id uuid REFERENCES auth.users (id) ON DELETE SET NULL,
  action text NOT NULL,
  entity_type text NOT NULL,
  entity_id text NOT NULL,
  before_state jsonb,
  after_state jsonb,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX homefix_admin_activity_audit_entity_idx
  ON public.homefix_admin_activity_audit (entity_type, entity_id, created_at DESC);

ALTER TABLE public.homefix_admin_activity_audit ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.homefix_admin_activity_audit
  FROM PUBLIC, anon, authenticated, service_role;

CREATE TABLE public.homefix_marketplace_settings (
  singleton_id smallint PRIMARY KEY CHECK (singleton_id = 1),
  bookings_enabled boolean NOT NULL DEFAULT true,
  notifications_enabled boolean NOT NULL DEFAULT true,
  updated_at timestamptz NOT NULL DEFAULT now(),
  updated_by uuid REFERENCES auth.users (id) ON DELETE SET NULL
);

ALTER TABLE public.homefix_marketplace_settings ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.homefix_marketplace_settings
  FROM PUBLIC, anon, authenticated, service_role;

INSERT INTO public.homefix_marketplace_settings (singleton_id)
VALUES (1)
ON CONFLICT (singleton_id) DO NOTHING;

ALTER TABLE public.conversations
  ADD COLUMN admin_status text NOT NULL DEFAULT 'open'
  CHECK (admin_status IN ('open', 'resolved'));

CREATE FUNCTION public.get_admin_marketplace_settings()
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog
AS $function$
DECLARE
  v_settings public.homefix_marketplace_settings%ROWTYPE;
BEGIN
  IF auth.uid() IS NULL OR NOT public.homefix_user_has_role('admin') THEN
    RAISE EXCEPTION 'Only authenticated admins may read marketplace settings.'
      USING ERRCODE = '42501';
  END IF;

  SELECT * INTO STRICT v_settings
  FROM public.homefix_marketplace_settings
  WHERE singleton_id = 1;

  RETURN pg_catalog.jsonb_build_object(
    'bookings_enabled', v_settings.bookings_enabled,
    'notifications_enabled', v_settings.notifications_enabled,
    'updated_at', v_settings.updated_at
  );
END;
$function$;

CREATE FUNCTION public.admin_update_marketplace_settings(
  p_bookings_enabled boolean,
  p_notifications_enabled boolean
)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog
AS $function$
DECLARE
  v_before public.homefix_marketplace_settings%ROWTYPE;
  v_after public.homefix_marketplace_settings%ROWTYPE;
BEGIN
  IF auth.uid() IS NULL OR NOT public.homefix_user_has_role('admin') THEN
    RAISE EXCEPTION 'Only authenticated admins may update marketplace settings.'
      USING ERRCODE = '42501';
  END IF;
  IF p_bookings_enabled IS NULL OR p_notifications_enabled IS NULL THEN
    RAISE EXCEPTION 'Marketplace setting values are required.'
      USING ERRCODE = '22023';
  END IF;

  SELECT * INTO STRICT v_before
  FROM public.homefix_marketplace_settings
  WHERE singleton_id = 1
  FOR UPDATE;

  UPDATE public.homefix_marketplace_settings
  SET bookings_enabled = p_bookings_enabled,
      notifications_enabled = p_notifications_enabled,
      updated_at = pg_catalog.now(),
      updated_by = auth.uid()
  WHERE singleton_id = 1
  RETURNING * INTO v_after;

  IF v_before.bookings_enabled IS DISTINCT FROM v_after.bookings_enabled
     OR v_before.notifications_enabled IS DISTINCT FROM v_after.notifications_enabled THEN
    INSERT INTO public.homefix_admin_activity_audit (
      actor_id, action, entity_type, entity_id, before_state, after_state
    )
    VALUES (
      auth.uid(),
      'marketplace_settings_updated',
      'marketplace_settings',
      '1',
      pg_catalog.jsonb_build_object(
        'bookings_enabled', v_before.bookings_enabled,
        'notifications_enabled', v_before.notifications_enabled
      ),
      pg_catalog.jsonb_build_object(
        'bookings_enabled', v_after.bookings_enabled,
        'notifications_enabled', v_after.notifications_enabled
      )
    );
  END IF;
END;
$function$;

CREATE FUNCTION public.admin_set_conversation_status(
  p_conversation_id uuid,
  p_status text
)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog
AS $function$
DECLARE
  v_before text;
BEGIN
  IF auth.uid() IS NULL OR NOT public.homefix_user_has_role('admin') THEN
    RAISE EXCEPTION 'Only authenticated admins may update conversation status.'
      USING ERRCODE = '42501';
  END IF;
  IF p_status NOT IN ('open', 'resolved') THEN
    RAISE EXCEPTION 'Conversation status must be open or resolved.'
      USING ERRCODE = '22023';
  END IF;

  SELECT admin_status INTO v_before
  FROM public.conversations
  WHERE id = p_conversation_id
  FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Conversation was not found.'
      USING ERRCODE = 'P0002';
  END IF;

  IF v_before IS DISTINCT FROM p_status THEN
    UPDATE public.conversations
    SET admin_status = p_status
    WHERE id = p_conversation_id;

    INSERT INTO public.homefix_admin_activity_audit (
      actor_id, action, entity_type, entity_id, before_state, after_state
    )
    VALUES (
      auth.uid(),
      'conversation_status_updated',
      'conversation',
      p_conversation_id::text,
      pg_catalog.jsonb_build_object('admin_status', v_before),
      pg_catalog.jsonb_build_object('admin_status', p_status)
    );
  END IF;
END;
$function$;

CREATE FUNCTION public.get_admin_dashboard_metrics()
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog
AS $function$
BEGIN
  IF auth.uid() IS NULL OR NOT public.homefix_user_has_role('admin') THEN
    RAISE EXCEPTION 'Only authenticated admins may read dashboard statistics.'
      USING ERRCODE = '42501';
  END IF;

  RETURN pg_catalog.jsonb_build_object(
    'customer_count', (SELECT count(*) FROM public.user_roles WHERE role::text = 'customer'),
    'provider_count', (SELECT count(*) FROM public.user_roles WHERE role::text = 'provider'),
    'published_provider_count', (SELECT count(*) FROM public.provider_profiles WHERE is_published),
    'pending_verification_count', (SELECT count(*) FROM public.provider_verification_requests WHERE status = 'pending'),
    'approved_verification_count', (SELECT count(*) FROM public.provider_verification_requests WHERE status = 'approved'),
    'rejected_verification_count', (SELECT count(*) FROM public.provider_verification_requests WHERE status = 'rejected'),
    'booking_count', (SELECT count(*) FROM public.bookings),
    'active_booking_count', (SELECT count(*) FROM public.bookings WHERE status IN ('pending', 'accepted', 'in_progress')),
    'booking_status_counts', COALESCE(
      (SELECT pg_catalog.jsonb_object_agg(status, total)
       FROM (SELECT status, count(*) AS total FROM public.bookings GROUP BY status) AS booking_counts),
      '{}'::jsonb
    ),
    'conversation_count', (SELECT count(*) FROM public.conversations),
    'unread_notification_count', (
      SELECT count(*) FROM public.notifications
      WHERE user_id = auth.uid() AND read_at IS NULL
    ),
    'visible_review_count', (SELECT count(*) FROM public.provider_reviews WHERE is_visible),
    'average_visible_rating', (
      SELECT round(avg(rating)::numeric, 2)
      FROM public.provider_reviews
      WHERE is_visible
    ),
    'complaint_status_counts', COALESCE(
      (SELECT pg_catalog.jsonb_object_agg(status, total)
       FROM (SELECT status, count(*) AS total FROM public.customer_complaints GROUP BY status) AS complaint_counts),
      '{}'::jsonb
    )
  );
END;
$function$;

CREATE FUNCTION public.enforce_homefix_marketplace_booking_settings()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = pg_catalog
AS $function$
DECLARE
  v_enabled boolean;
BEGIN
  SELECT bookings_enabled INTO v_enabled
  FROM public.homefix_marketplace_settings
  WHERE singleton_id = 1;

  IF COALESCE(v_enabled, true) IS FALSE THEN
    RAISE EXCEPTION 'New HomeFix bookings are temporarily disabled.'
      USING ERRCODE = '55000';
  END IF;
  RETURN NEW;
END;
$function$;

REVOKE ALL ON FUNCTION public.enforce_homefix_marketplace_booking_settings()
  FROM PUBLIC, anon, authenticated, service_role;

CREATE TRIGGER bookings_enforce_marketplace_settings
  BEFORE INSERT ON public.bookings
  FOR EACH ROW
  EXECUTE FUNCTION public.enforce_homefix_marketplace_booking_settings();

CREATE FUNCTION public.enforce_homefix_notification_settings()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = pg_catalog
AS $function$
DECLARE
  v_enabled boolean;
BEGIN
  SELECT notifications_enabled INTO v_enabled
  FROM public.homefix_marketplace_settings
  WHERE singleton_id = 1;

  IF COALESCE(v_enabled, true) IS FALSE THEN
    RETURN NULL;
  END IF;
  RETURN NEW;
END;
$function$;

REVOKE ALL ON FUNCTION public.enforce_homefix_notification_settings()
  FROM PUBLIC, anon, authenticated, service_role;

CREATE TRIGGER notifications_enforce_marketplace_settings
  BEFORE INSERT ON public.notifications
  FOR EACH ROW
  EXECUTE FUNCTION public.enforce_homefix_notification_settings();

CREATE FUNCTION public.audit_homefix_category_changes()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog
AS $function$
BEGIN
  INSERT INTO public.homefix_admin_activity_audit (
    actor_id, action, entity_type, entity_id, before_state, after_state
  )
  VALUES (
    auth.uid(),
    CASE WHEN TG_OP = 'INSERT' THEN 'service_category_created' ELSE 'service_category_updated' END,
    'service_category',
    COALESCE(NEW.id, OLD.id),
    CASE WHEN TG_OP = 'INSERT' THEN NULL ELSE
      pg_catalog.jsonb_build_object(
        'name', OLD.name,
        'description', OLD.description,
        'icon', OLD.icon,
        'is_active', OLD.is_active
      )
    END,
    pg_catalog.jsonb_build_object(
      'name', NEW.name,
      'description', NEW.description,
      'icon', NEW.icon,
      'is_active', NEW.is_active
    )
  );
  RETURN NEW;
END;
$function$;

REVOKE ALL ON FUNCTION public.audit_homefix_category_changes()
  FROM PUBLIC, anon, authenticated, service_role;

CREATE TRIGGER service_categories_audit_admin_changes
  AFTER INSERT OR UPDATE OF name, description, icon, is_active
  ON public.service_categories
  FOR EACH ROW
  EXECUTE FUNCTION public.audit_homefix_category_changes();

CREATE FUNCTION public.audit_homefix_review_visibility()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog
AS $function$
BEGIN
  IF OLD.is_visible IS DISTINCT FROM NEW.is_visible THEN
    INSERT INTO public.homefix_admin_activity_audit (
      actor_id, action, entity_type, entity_id, before_state, after_state
    )
    VALUES (
      auth.uid(),
      'provider_review_visibility_updated',
      'provider_review',
      NEW.id::text,
      pg_catalog.jsonb_build_object('is_visible', OLD.is_visible),
      pg_catalog.jsonb_build_object('is_visible', NEW.is_visible)
    );
  END IF;
  RETURN NEW;
END;
$function$;

REVOKE ALL ON FUNCTION public.audit_homefix_review_visibility()
  FROM PUBLIC, anon, authenticated, service_role;

CREATE TRIGGER provider_reviews_audit_admin_visibility
  AFTER UPDATE OF is_visible ON public.provider_reviews
  FOR EACH ROW
  EXECUTE FUNCTION public.audit_homefix_review_visibility();

CREATE FUNCTION public.audit_homefix_complaint_status()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog
AS $function$
BEGIN
  IF OLD.status IS DISTINCT FROM NEW.status THEN
    INSERT INTO public.homefix_admin_activity_audit (
      actor_id, action, entity_type, entity_id, before_state, after_state
    )
    VALUES (
      auth.uid(),
      'customer_complaint_status_updated',
      'customer_complaint',
      NEW.id::text,
      pg_catalog.jsonb_build_object('status', OLD.status),
      pg_catalog.jsonb_build_object('status', NEW.status)
    );
  END IF;
  RETURN NEW;
END;
$function$;

REVOKE ALL ON FUNCTION public.audit_homefix_complaint_status()
  FROM PUBLIC, anon, authenticated, service_role;

CREATE TRIGGER customer_complaints_audit_admin_status
  AFTER UPDATE OF status ON public.customer_complaints
  FOR EACH ROW
  EXECUTE FUNCTION public.audit_homefix_complaint_status();

REVOKE ALL ON FUNCTION public.get_admin_marketplace_settings()
  FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.get_admin_marketplace_settings()
  TO authenticated;
REVOKE ALL ON FUNCTION public.admin_update_marketplace_settings(boolean, boolean)
  FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.admin_update_marketplace_settings(boolean, boolean)
  TO authenticated;
REVOKE ALL ON FUNCTION public.admin_set_conversation_status(uuid, text)
  FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.admin_set_conversation_status(uuid, text)
  TO authenticated;
REVOKE ALL ON FUNCTION public.get_admin_dashboard_metrics()
  FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.get_admin_dashboard_metrics()
  TO authenticated;

COMMIT;
