BEGIN;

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

COMMIT;
