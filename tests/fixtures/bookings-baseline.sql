-- Synthetic, isolated Supabase baseline assembled from migration prerequisites
-- and the confirmed provider profile policies; it contains no project data.
CREATE ROLE anon NOLOGIN;
CREATE ROLE authenticated NOLOGIN;
CREATE ROLE service_role NOLOGIN BYPASSRLS;

CREATE SCHEMA auth;
CREATE SCHEMA storage;

CREATE TABLE auth.users (
  id uuid PRIMARY KEY,
  raw_user_meta_data jsonb NOT NULL DEFAULT '{}'::jsonb
);

CREATE FUNCTION auth.uid()
RETURNS uuid
LANGUAGE sql
STABLE
AS $function$
  SELECT NULLIF(current_setting('request.jwt.claim.sub', true), '')::uuid
$function$;

CREATE TABLE public.user_roles (
  user_id uuid NOT NULL,
  role text NOT NULL,
  PRIMARY KEY (user_id)
);

CREATE FUNCTION public.handle_new_user_role()
RETURNS trigger
LANGUAGE plpgsql
AS $function$
DECLARE
  v_role text;
BEGIN
  v_role := CASE
    WHEN NEW.raw_user_meta_data->>'account_type' = 'provider' THEN 'provider'
    ELSE 'customer'
  END;

  INSERT INTO public.user_roles (user_id, role)
  VALUES (NEW.id, v_role)
  ON CONFLICT (user_id) DO NOTHING;

  RETURN NEW;
END;
$function$;

CREATE TRIGGER on_auth_user_created_assign_role
  AFTER INSERT ON auth.users
  FOR EACH ROW
  EXECUTE FUNCTION public.handle_new_user_role();

CREATE TABLE public.profiles (
  id uuid PRIMARY KEY REFERENCES auth.users (id),
  full_name text,
  phone text
);

CREATE TABLE public.provider_profiles (
  user_id uuid PRIMARY KEY REFERENCES auth.users (id),
  full_name text,
  business_name text,
  phone text,
  location text,
  category_ids text[] NOT NULL DEFAULT '{}',
  years_experience integer,
  biography text,
  service_areas text[] NOT NULL DEFAULT '{}',
  availability text,
  working_hours text,
  profile_image_url text,
  is_published boolean NOT NULL DEFAULT false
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
    FROM public.user_roles
    WHERE user_id = auth.uid()
      AND role = p_role
  )
$function$;

ALTER TABLE public.user_roles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.provider_profiles ENABLE ROW LEVEL SECURITY;

GRANT SELECT ON public.user_roles TO authenticated, service_role;
GRANT SELECT ON public.provider_profiles TO authenticated;
GRANT INSERT, UPDATE, DELETE, TRUNCATE
  ON public.provider_profiles TO anon;
GRANT DELETE, TRUNCATE
  ON public.provider_profiles TO authenticated;
GRANT INSERT, UPDATE, DELETE, TRUNCATE
  ON public.user_roles TO anon, authenticated;

CREATE POLICY user_roles_read_own
  ON public.user_roles
  FOR SELECT TO authenticated
  USING (user_id = (SELECT auth.uid()));

CREATE POLICY provider_profiles_admin_read
  ON public.provider_profiles
  FOR SELECT TO authenticated
  USING (homefix_user_has_role('admin'::text));

CREATE POLICY provider_profiles_customer_read_published
  ON public.provider_profiles
  FOR SELECT TO authenticated
  USING (
    (is_published = true)
    AND homefix_user_has_role('customer'::text)
  );

CREATE POLICY provider_profiles_provider_read_own
  ON public.provider_profiles
  FOR SELECT TO authenticated
  USING (
    (user_id = (SELECT auth.uid() AS uid))
    AND homefix_user_has_role('provider'::text)
  );

CREATE POLICY provider_profiles_provider_insert_own
  ON public.provider_profiles
  FOR INSERT TO authenticated
  WITH CHECK (
    user_id = (SELECT auth.uid() AS uid)
    AND homefix_user_has_role('provider'::text)
    AND is_published = false
  );

CREATE POLICY provider_profiles_provider_update_own
  ON public.provider_profiles
  FOR UPDATE TO authenticated
  USING (
    user_id = (SELECT auth.uid() AS uid)
    AND homefix_user_has_role('provider'::text)
  )
  WITH CHECK (
    user_id = (SELECT auth.uid() AS uid)
    AND homefix_user_has_role('provider'::text)
  );

CREATE TABLE storage.buckets (
  id text PRIMARY KEY,
  name text NOT NULL,
  public boolean NOT NULL,
  allowed_mime_types text[],
  file_size_limit bigint
);

CREATE TABLE storage.objects (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  bucket_id text,
  name text
);

ALTER TABLE storage.objects ENABLE ROW LEVEL SECURITY;

CREATE FUNCTION storage.foldername(p_name text)
RETURNS text[]
LANGUAGE sql
IMMUTABLE
AS $function$
  SELECT string_to_array(p_name, '/')
$function$;

CREATE PUBLICATION supabase_realtime;
