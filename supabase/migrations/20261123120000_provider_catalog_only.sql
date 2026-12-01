BEGIN;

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

COMMIT;
