BEGIN;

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

COMMIT;
