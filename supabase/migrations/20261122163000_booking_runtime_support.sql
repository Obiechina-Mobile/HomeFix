BEGIN;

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

COMMIT;
