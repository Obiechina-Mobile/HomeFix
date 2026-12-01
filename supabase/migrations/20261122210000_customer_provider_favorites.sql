BEGIN;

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

COMMIT;
