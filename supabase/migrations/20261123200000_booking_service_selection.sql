BEGIN;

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

COMMIT;
