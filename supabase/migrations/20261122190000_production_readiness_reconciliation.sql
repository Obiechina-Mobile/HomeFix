BEGIN;

DO $preflight$
BEGIN
  IF to_regclass('auth.users') IS NULL
     OR to_regclass('public.user_roles') IS NULL
     OR to_regclass('public.profiles') IS NULL
     OR to_regclass('public.provider_profiles') IS NULL
     OR NOT EXISTS (
       SELECT 1
       FROM pg_attribute
       WHERE attrelid = 'auth.users'::regclass
         AND attname = 'raw_user_meta_data'
         AND atttypid = 'jsonb'::regtype
         AND NOT attisdropped
     ) THEN
    RAISE EXCEPTION
      'Auth, account profile, and user metadata foundations are required.';
  END IF;
END;
$preflight$;

CREATE OR REPLACE FUNCTION public.handle_new_homefix_auth_user()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog
AS $function$
DECLARE
  v_account_type text := lower(
    COALESCE(NEW.raw_user_meta_data->>'account_type', '')
  );
  v_full_name text := pg_catalog.btrim(
    COALESCE(NEW.raw_user_meta_data->>'full_name', '')
  );
  v_phone text := pg_catalog.btrim(
    COALESCE(NEW.raw_user_meta_data->>'phone', '')
  );
BEGIN
  IF v_account_type = 'admin' THEN
    RETURN NEW;
  END IF;

  IF v_account_type = 'provider' THEN
    INSERT INTO public.user_roles (user_id, role)
    VALUES (NEW.id, 'provider')
    ON CONFLICT (user_id) DO NOTHING;

    INSERT INTO public.provider_profiles (
      user_id,
      full_name,
      phone,
      is_published
    )
    VALUES (
      NEW.id,
      NULLIF(v_full_name, ''),
      NULLIF(v_phone, ''),
      false
    )
    ON CONFLICT (user_id) DO NOTHING;
  ELSIF v_account_type = 'customer' THEN
    INSERT INTO public.user_roles (user_id, role)
    VALUES (NEW.id, 'customer')
    ON CONFLICT (user_id) DO NOTHING;

    INSERT INTO public.profiles (id, full_name, phone)
    VALUES (
      NEW.id,
      NULLIF(v_full_name, ''),
      NULLIF(v_phone, '')
    )
    ON CONFLICT (id) DO NOTHING;
  END IF;

  RETURN NEW;
END;
$function$;

DROP TRIGGER IF EXISTS on_auth_user_created_assign_role ON auth.users;
DROP TRIGGER IF EXISTS homefix_auth_user_role_trigger ON auth.users;
CREATE TRIGGER homefix_auth_user_role_trigger
  AFTER INSERT ON auth.users
  FOR EACH ROW
  EXECUTE FUNCTION public.handle_new_homefix_auth_user();

DO $backfill$
DECLARE
  v_user record;
BEGIN
  FOR v_user IN
    SELECT
      users.id,
      lower(COALESCE(users.raw_user_meta_data->>'account_type', '')) AS account_type,
      pg_catalog.btrim(COALESCE(users.raw_user_meta_data->>'full_name', '')) AS full_name,
      pg_catalog.btrim(COALESCE(users.raw_user_meta_data->>'phone', '')) AS phone
    FROM auth.users AS users
  LOOP
    IF NOT EXISTS (
      SELECT 1
      FROM public.user_roles AS role
      WHERE role.user_id = v_user.id
    ) THEN
      IF v_user.account_type = 'admin' THEN
        CONTINUE;
      END IF;
      IF v_user.account_type = 'provider' THEN
        INSERT INTO public.user_roles (user_id, role)
        VALUES (v_user.id, 'provider')
        ON CONFLICT (user_id) DO NOTHING;
      ELSIF v_user.account_type = 'customer' THEN
        INSERT INTO public.user_roles (user_id, role)
        VALUES (v_user.id, 'customer')
        ON CONFLICT (user_id) DO NOTHING;
      END IF;
    END IF;

    IF EXISTS (
      SELECT 1
      FROM public.user_roles AS role
      WHERE role.user_id = v_user.id
        AND role.role = 'provider'
    ) THEN
      INSERT INTO public.provider_profiles (
        user_id, full_name, phone, is_published
      )
      VALUES (
        v_user.id,
        NULLIF(v_user.full_name, ''),
        NULLIF(v_user.phone, ''),
        false
      )
      ON CONFLICT (user_id) DO NOTHING;
    ELSIF EXISTS (
      SELECT 1
      FROM public.user_roles AS role
      WHERE role.user_id = v_user.id
        AND role.role = 'customer'
    ) THEN
      INSERT INTO public.profiles (id, full_name, phone)
      VALUES (
        v_user.id,
        NULLIF(v_user.full_name, ''),
        NULLIF(v_user.phone, '')
      )
      ON CONFLICT (id) DO NOTHING;
    END IF;
  END LOOP;
END;
$backfill$;

REVOKE ALL ON FUNCTION public.handle_new_homefix_auth_user()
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

COMMIT;
