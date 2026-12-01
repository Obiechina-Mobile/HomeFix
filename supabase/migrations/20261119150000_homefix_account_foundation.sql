BEGIN;

DO $preflight$
DECLARE
  v_storage_objects_has_rls boolean;
BEGIN
  IF to_regrole('anon') IS NULL
     OR to_regrole('authenticated') IS NULL
     OR to_regrole('service_role') IS NULL THEN
    RAISE EXCEPTION
      'Supabase API roles anon, authenticated, and service_role are required.';
  END IF;

  IF to_regclass('auth.users') IS NULL
     OR to_regprocedure('auth.uid()') IS NULL
     OR to_regclass('storage.buckets') IS NULL
     OR to_regclass('storage.objects') IS NULL
     OR to_regprocedure('storage.foldername(text)') IS NULL
     OR NOT EXISTS (
       SELECT 1
       FROM pg_attribute
       WHERE attrelid = 'auth.users'::regclass
         AND attname = 'id'
         AND atttypid = 'uuid'::regtype
         AND NOT attisdropped
     )
     OR NOT EXISTS (
       SELECT 1
       FROM pg_attribute
       WHERE attrelid = 'auth.users'::regclass
         AND attname = 'raw_user_meta_data'
         AND atttypid = 'jsonb'::regtype
         AND NOT attisdropped
     ) THEN
    RAISE EXCEPTION
      'Supabase Auth and Storage foundations do not match the required HomeFix prerequisites.';
  END IF;

  SELECT relrowsecurity
  INTO v_storage_objects_has_rls
  FROM pg_class
  WHERE oid = to_regclass('storage.objects');

  IF v_storage_objects_has_rls IS DISTINCT FROM true THEN
    RAISE EXCEPTION
      'RLS must already be enabled on storage.objects; this migration will not change Supabase Storage security.';
  END IF;

  IF NOT EXISTS (
    SELECT 1
    FROM pg_publication
    WHERE pubname = 'supabase_realtime'
  ) THEN
    RAISE EXCEPTION
      'The Supabase supabase_realtime publication is required.';
  END IF;

  IF to_regclass('public.user_roles') IS NOT NULL
     OR to_regclass('public.profiles') IS NOT NULL
     OR to_regclass('public.provider_profiles') IS NOT NULL
     OR EXISTS (
       SELECT 1
       FROM pg_proc AS function
       JOIN pg_namespace AS namespace
         ON namespace.oid = function.pronamespace
       WHERE namespace.nspname = 'public'
         AND function.proname = 'homefix_user_has_role'
     ) THEN
    RAISE EXCEPTION
      'A HomeFix account foundation object already exists; inspect and reconcile it instead of applying this fresh-project migration.';
  END IF;
END;
$preflight$;

CREATE TABLE public.user_roles (
  user_id uuid NOT NULL,
  role text NOT NULL,
  CONSTRAINT user_roles_pkey PRIMARY KEY (user_id),
  CONSTRAINT user_roles_user_id_fkey
    FOREIGN KEY (user_id)
    REFERENCES auth.users (id)
    ON DELETE CASCADE,
  CONSTRAINT user_roles_role_check
    CHECK (role IN ('customer', 'provider', 'admin'))
);

CREATE TABLE public.profiles (
  id uuid NOT NULL,
  full_name text,
  phone text,
  avatar_url text,
  CONSTRAINT profiles_pkey PRIMARY KEY (id),
  CONSTRAINT profiles_id_fkey
    FOREIGN KEY (id)
    REFERENCES auth.users (id)
    ON DELETE CASCADE
);

CREATE TABLE public.provider_profiles (
  user_id uuid NOT NULL,
  full_name text,
  business_name text,
  phone text,
  location text,
  category_ids text[] NOT NULL DEFAULT ARRAY[]::text[],
  years_experience integer,
  biography text,
  service_areas text[] NOT NULL DEFAULT ARRAY[]::text[],
  availability text,
  working_hours text,
  profile_image_url text,
  is_published boolean NOT NULL DEFAULT false,
  CONSTRAINT provider_profiles_pkey PRIMARY KEY (user_id),
  CONSTRAINT provider_profiles_user_id_fkey
    FOREIGN KEY (user_id)
    REFERENCES auth.users (id)
    ON DELETE CASCADE,
  CONSTRAINT provider_profiles_years_experience_check
    CHECK (years_experience IS NULL OR years_experience >= 0)
);

CREATE FUNCTION public.homefix_user_has_role(p_role text)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = pg_catalog
AS $function$
  SELECT EXISTS (
    SELECT 1
    FROM public.user_roles AS role
    WHERE role.user_id = auth.uid()
      AND role.role = p_role
  )
$function$;

REVOKE ALL ON FUNCTION public.homefix_user_has_role(text)
  FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.homefix_user_has_role(text)
  TO authenticated;

ALTER TABLE public.user_roles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.profiles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.provider_profiles ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON TABLE public.user_roles,
  public.profiles,
  public.provider_profiles
FROM PUBLIC, anon, authenticated, service_role;

GRANT SELECT ON TABLE public.user_roles,
  public.profiles,
  public.provider_profiles
TO authenticated, service_role;
GRANT INSERT (id, full_name, phone)
  ON TABLE public.profiles
  TO authenticated;
GRANT UPDATE (full_name, phone)
  ON TABLE public.profiles
  TO authenticated;

CREATE POLICY user_roles_read_own
  ON public.user_roles
  FOR SELECT
  TO authenticated
  USING (user_id = (SELECT auth.uid()));

CREATE POLICY user_roles_read_admin
  ON public.user_roles
  FOR SELECT
  TO authenticated
  USING (public.homefix_user_has_role('admin'));

CREATE POLICY profiles_read_own_customer
  ON public.profiles
  FOR SELECT
  TO authenticated
  USING (
    id = (SELECT auth.uid())
    AND public.homefix_user_has_role('customer')
  );

CREATE POLICY profiles_read_admin
  ON public.profiles
  FOR SELECT
  TO authenticated
  USING (public.homefix_user_has_role('admin'));

CREATE POLICY profiles_insert_own_customer
  ON public.profiles
  FOR INSERT
  TO authenticated
  WITH CHECK (
    id = (SELECT auth.uid())
    AND public.homefix_user_has_role('customer')
  );

CREATE POLICY profiles_update_own_customer
  ON public.profiles
  FOR UPDATE
  TO authenticated
  USING (
    id = (SELECT auth.uid())
    AND public.homefix_user_has_role('customer')
  )
  WITH CHECK (
    id = (SELECT auth.uid())
    AND public.homefix_user_has_role('customer')
  );

CREATE POLICY provider_profiles_admin_read
  ON public.provider_profiles
  FOR SELECT
  TO authenticated
  USING (public.homefix_user_has_role('admin'));

CREATE POLICY provider_profiles_customer_read_published
  ON public.provider_profiles
  FOR SELECT
  TO authenticated
  USING (
    is_published = true
    AND public.homefix_user_has_role('customer')
  );

CREATE POLICY provider_profiles_provider_read_own
  ON public.provider_profiles
  FOR SELECT
  TO authenticated
  USING (
    user_id = (SELECT auth.uid())
    AND public.homefix_user_has_role('provider')
  );

CREATE POLICY provider_profiles_provider_insert_own
  ON public.provider_profiles
  FOR INSERT
  TO authenticated
  WITH CHECK (
    user_id = (SELECT auth.uid())
    AND public.homefix_user_has_role('provider')
    AND is_published = false
  );

CREATE POLICY provider_profiles_provider_update_own
  ON public.provider_profiles
  FOR UPDATE
  TO authenticated
  USING (
    user_id = (SELECT auth.uid())
    AND public.homefix_user_has_role('provider')
  )
  WITH CHECK (
    user_id = (SELECT auth.uid())
    AND public.homefix_user_has_role('provider')
  );

COMMIT;
