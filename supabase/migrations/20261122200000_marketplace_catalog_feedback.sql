BEGIN;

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

COMMIT;
