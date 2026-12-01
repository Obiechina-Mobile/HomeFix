BEGIN;

DO $preflight$
BEGIN
  IF to_regclass('auth.users') IS NULL
     OR to_regclass('public.user_roles') IS NULL
     OR to_regclass('public.provider_profiles') IS NULL
     OR to_regclass('public.provider_verification_requests') IS NULL
     OR to_regclass('public.bookings') IS NULL
     OR to_regclass('public.profiles') IS NULL
     OR to_regclass('storage.objects') IS NULL
     OR to_regclass('storage.buckets') IS NULL THEN
    RAISE EXCEPTION
      'HomeFix auth, provider, verification, booking, profile, and Storage foundations must be applied first.';
  END IF;
  IF to_regprocedure('public.homefix_user_has_role(text)') IS NULL
     OR to_regprocedure('auth.uid()') IS NULL THEN
    RAISE EXCEPTION 'The HomeFix role helper and auth.uid() are required.';
  END IF;
  IF NOT EXISTS (
    SELECT 1
    FROM information_schema.columns
    WHERE (table_schema, table_name, column_name) IN (
      ('public', 'user_roles', 'user_id'),
      ('public', 'user_roles', 'role'),
      ('public', 'provider_profiles', 'user_id'),
      ('public', 'provider_profiles', 'full_name'),
      ('public', 'provider_profiles', 'profile_image_url'),
      ('public', 'provider_profiles', 'is_published'),
      ('public', 'provider_verification_requests', 'provider_user_id'),
      ('public', 'provider_verification_requests', 'status'),
      ('public', 'provider_verification_requests', 'submitted_at'),
      ('public', 'profiles', 'id'),
      ('public', 'profiles', 'full_name'),
      ('public', 'bookings', 'id'),
      ('public', 'bookings', 'customer_id'),
      ('public', 'bookings', 'provider_id'),
      ('public', 'bookings', 'status')
    )
    GROUP BY table_schema
    HAVING count(*) = 15
  ) THEN
    RAISE EXCEPTION
      'A required HomeFix account, provider, verification, or booking column was not found.';
  END IF;
  IF NOT EXISTS (
    SELECT 1
    FROM pg_class
    WHERE oid = 'storage.objects'::regclass
      AND relrowsecurity
  ) THEN
    RAISE EXCEPTION 'RLS must already be enabled on storage.objects.';
  END IF;
  IF to_regclass('public.conversations') IS NOT NULL
     OR to_regclass('public.conversation_messages') IS NOT NULL
     OR to_regclass('public.notifications') IS NOT NULL
     OR to_regclass('public.provider_portfolio_projects') IS NOT NULL
     OR to_regclass('public.provider_portfolio_media') IS NOT NULL THEN
    RAISE EXCEPTION
      'A HomeFix messaging, notification, or portfolio table already exists; inspect it before applying this migration.';
  END IF;
  IF EXISTS (
    SELECT 1 FROM storage.buckets WHERE id = 'homefix-provider-media'
  ) THEN
    RAISE EXCEPTION
      'The homefix-provider-media bucket already exists; inspect its configuration before applying this migration.';
  END IF;
  IF NOT EXISTS (
    SELECT 1 FROM pg_publication WHERE pubname = 'supabase_realtime'
  ) THEN
    RAISE EXCEPTION 'The Supabase supabase_realtime publication is required.';
  END IF;
END;
$preflight$;

CREATE TABLE public.conversations (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  customer_id uuid NOT NULL REFERENCES auth.users (id) ON DELETE CASCADE,
  provider_id uuid NOT NULL
    REFERENCES public.provider_profiles (user_id) ON DELETE CASCADE,
  booking_id uuid REFERENCES public.bookings (id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  last_message_at timestamptz NOT NULL DEFAULT now(),
  customer_last_read_at timestamptz NOT NULL DEFAULT now(),
  provider_last_read_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT conversations_distinct_participants
    CHECK (customer_id <> provider_id)
);

CREATE UNIQUE INDEX conversations_customer_provider_direct_unique
  ON public.conversations (customer_id, provider_id)
  WHERE booking_id IS NULL;

CREATE UNIQUE INDEX conversations_customer_provider_booking_unique
  ON public.conversations (customer_id, provider_id, booking_id)
  WHERE booking_id IS NOT NULL;

CREATE INDEX conversations_customer_recent_idx
  ON public.conversations (customer_id, last_message_at DESC);

CREATE INDEX conversations_provider_recent_idx
  ON public.conversations (provider_id, last_message_at DESC);

CREATE TABLE public.conversation_messages (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  conversation_id uuid NOT NULL
    REFERENCES public.conversations (id) ON DELETE CASCADE,
  sender_id uuid NOT NULL REFERENCES auth.users (id) ON DELETE CASCADE,
  body text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  read_at timestamptz,
  CONSTRAINT conversation_messages_body_check
    CHECK (char_length(btrim(body)) BETWEEN 1 AND 4000)
);

CREATE INDEX conversation_messages_conversation_created_idx
  ON public.conversation_messages (conversation_id, created_at);

CREATE INDEX conversation_messages_unread_idx
  ON public.conversation_messages (conversation_id, created_at)
  WHERE read_at IS NULL;

CREATE TABLE public.provider_portfolio_projects (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  provider_id uuid NOT NULL
    REFERENCES public.provider_profiles (user_id) ON DELETE CASCADE,
  title text NOT NULL,
  category_id text NOT NULL,
  description text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT provider_portfolio_title_check
    CHECK (char_length(btrim(title)) BETWEEN 1 AND 120),
  CONSTRAINT provider_portfolio_category_check
    CHECK (char_length(btrim(category_id)) BETWEEN 1 AND 100),
  CONSTRAINT provider_portfolio_description_check
    CHECK (char_length(btrim(description)) BETWEEN 8 AND 3000)
);

CREATE INDEX provider_portfolio_projects_provider_created_idx
  ON public.provider_portfolio_projects (provider_id, created_at DESC);

CREATE TABLE public.provider_portfolio_media (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  project_id uuid NOT NULL
    REFERENCES public.provider_portfolio_projects (id) ON DELETE CASCADE,
  storage_path text NOT NULL UNIQUE,
  media_type text NOT NULL CHECK (media_type IN ('image', 'video')),
  sort_order integer NOT NULL DEFAULT 0 CHECK (sort_order >= 0),
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT provider_portfolio_media_storage_path_check
    CHECK (
      storage_path !~ '(^|/)\.\.?(/|$)'
      AND split_part(storage_path, '/', 2) = 'portfolio'
    )
);

CREATE INDEX provider_portfolio_media_project_order_idx
  ON public.provider_portfolio_media (project_id, sort_order);

CREATE TABLE public.notifications (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES auth.users (id) ON DELETE CASCADE,
  notification_type text NOT NULL CHECK (
    notification_type IN (
      'booking_created',
      'booking_updated',
      'verification_submitted',
      'verification_decided',
      'provider_publication',
      'new_message'
    )
  ),
  title text NOT NULL CHECK (char_length(title) BETWEEN 1 AND 120),
  body text NOT NULL CHECK (char_length(body) BETWEEN 1 AND 500),
  booking_id uuid REFERENCES public.bookings (id) ON DELETE SET NULL,
  conversation_id uuid
    REFERENCES public.conversations (id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  read_at timestamptz
);

CREATE INDEX notifications_user_unread_recent_idx
  ON public.notifications (user_id, created_at DESC)
  WHERE read_at IS NULL;

CREATE INDEX notifications_user_recent_idx
  ON public.notifications (user_id, created_at DESC);

ALTER TABLE public.conversations ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.conversation_messages ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.provider_portfolio_projects ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.provider_portfolio_media ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.notifications ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON TABLE public.conversations,
  public.conversation_messages,
  public.provider_portfolio_projects,
  public.provider_portfolio_media,
  public.notifications
FROM PUBLIC, anon, authenticated, service_role;

GRANT SELECT ON TABLE public.conversations,
  public.conversation_messages,
  public.provider_portfolio_projects,
  public.provider_portfolio_media,
  public.notifications
TO authenticated;
GRANT UPDATE (read_at) ON TABLE public.notifications TO authenticated;

CREATE POLICY conversations_read_customer
  ON public.conversations
  FOR SELECT TO authenticated
  USING (
    customer_id = (SELECT auth.uid())
    AND public.homefix_user_has_role('customer')
  );

CREATE POLICY conversations_read_assigned_provider
  ON public.conversations
  FOR SELECT TO authenticated
  USING (
    provider_id = (SELECT auth.uid())
    AND public.homefix_user_has_role('provider')
  );

CREATE POLICY conversations_read_admin_metadata
  ON public.conversations
  FOR SELECT TO authenticated
  USING (public.homefix_user_has_role('admin'));

CREATE POLICY conversation_messages_read_participant
  ON public.conversation_messages
  FOR SELECT TO authenticated
  USING (
    EXISTS (
      SELECT 1
      FROM public.conversations AS conversation
      WHERE conversation.id = conversation_id
        AND (
          (
            conversation.customer_id = (SELECT auth.uid())
            AND public.homefix_user_has_role('customer')
          )
          OR (
            conversation.provider_id = (SELECT auth.uid())
            AND public.homefix_user_has_role('provider')
          )
        )
    )
  );

CREATE POLICY provider_portfolio_projects_read_published
  ON public.provider_portfolio_projects
  FOR SELECT TO authenticated
  USING (
    EXISTS (
      SELECT 1
      FROM public.provider_profiles AS profile
      WHERE profile.user_id = provider_id
        AND profile.is_published IS TRUE
        AND public.homefix_user_has_role('customer')
    )
  );

CREATE POLICY provider_portfolio_projects_read_owner
  ON public.provider_portfolio_projects
  FOR SELECT TO authenticated
  USING (
    provider_id = (SELECT auth.uid())
    AND public.homefix_user_has_role('provider')
  );

CREATE POLICY provider_portfolio_projects_read_admin
  ON public.provider_portfolio_projects
  FOR SELECT TO authenticated
  USING (public.homefix_user_has_role('admin'));

CREATE POLICY provider_portfolio_media_read_published
  ON public.provider_portfolio_media
  FOR SELECT TO authenticated
  USING (
    EXISTS (
      SELECT 1
      FROM public.provider_portfolio_projects AS project
      JOIN public.provider_profiles AS profile
        ON profile.user_id = project.provider_id
      WHERE project.id = project_id
        AND profile.is_published IS TRUE
        AND public.homefix_user_has_role('customer')
    )
  );

CREATE POLICY provider_portfolio_media_read_owner
  ON public.provider_portfolio_media
  FOR SELECT TO authenticated
  USING (
    EXISTS (
      SELECT 1
      FROM public.provider_portfolio_projects AS project
      WHERE project.id = project_id
        AND project.provider_id = (SELECT auth.uid())
        AND public.homefix_user_has_role('provider')
    )
  );

CREATE POLICY provider_portfolio_media_read_admin
  ON public.provider_portfolio_media
  FOR SELECT TO authenticated
  USING (public.homefix_user_has_role('admin'));

CREATE POLICY notifications_read_own
  ON public.notifications
  FOR SELECT TO authenticated
  USING (user_id = (SELECT auth.uid()));

CREATE POLICY notifications_update_own_read_state
  ON public.notifications
  FOR UPDATE TO authenticated
  USING (user_id = (SELECT auth.uid()))
  WITH CHECK (user_id = (SELECT auth.uid()));

CREATE POLICY provider_media_upload_own
  ON storage.objects
  FOR INSERT TO authenticated
  WITH CHECK (
    bucket_id = 'homefix-provider-media'
    AND (storage.foldername(name))[1] = (SELECT auth.uid())::text
    AND (storage.foldername(name))[2] IN ('profile', 'portfolio')
    AND public.homefix_user_has_role('provider')
  );

CREATE POLICY provider_media_read_participant
  ON storage.objects
  FOR SELECT TO authenticated
  USING (
    bucket_id = 'homefix-provider-media'
    AND (
      (storage.foldername(name))[2] IN ('profile', 'portfolio')
      AND (
      (
        (storage.foldername(name))[1] = (SELECT auth.uid())::text
        AND public.homefix_user_has_role('provider')
      )
      OR public.homefix_user_has_role('admin')
      OR EXISTS (
        SELECT 1
        FROM public.provider_profiles AS profile
        WHERE profile.user_id::text = (storage.foldername(name))[1]
          AND profile.is_published IS TRUE
          AND public.homefix_user_has_role('customer')
      )
      )
    )
  );

CREATE POLICY provider_media_delete_own
  ON storage.objects
  FOR DELETE TO authenticated
  USING (
    bucket_id = 'homefix-provider-media'
    AND (storage.foldername(name))[1] = (SELECT auth.uid())::text
    AND public.homefix_user_has_role('provider')
  );

CREATE POLICY provider_media_upload_fence_authenticated
  ON storage.objects
  AS RESTRICTIVE
  FOR INSERT
  TO authenticated
  WITH CHECK (
    bucket_id <> 'homefix-provider-media'
    OR (
      (storage.foldername(name))[1] = (SELECT auth.uid())::text
      AND (storage.foldername(name))[2] IN ('profile', 'portfolio')
      AND public.homefix_user_has_role('provider')
    )
  );

CREATE POLICY provider_media_upload_fence_anon
  ON storage.objects
  AS RESTRICTIVE
  FOR INSERT
  TO anon
  WITH CHECK (bucket_id <> 'homefix-provider-media');

CREATE POLICY provider_media_read_fence_authenticated
  ON storage.objects
  AS RESTRICTIVE
  FOR SELECT
  TO authenticated
  USING (
    bucket_id <> 'homefix-provider-media'
    OR (
      (storage.foldername(name))[2] IN ('profile', 'portfolio')
      AND (
        (
          (storage.foldername(name))[1] = (SELECT auth.uid())::text
          AND public.homefix_user_has_role('provider')
        )
        OR public.homefix_user_has_role('admin')
        OR EXISTS (
          SELECT 1
          FROM public.provider_profiles AS profile
          WHERE profile.user_id::text = (storage.foldername(name))[1]
            AND profile.is_published IS TRUE
            AND public.homefix_user_has_role('customer')
        )
      )
    )
  );

CREATE POLICY provider_media_read_fence_anon
  ON storage.objects
  AS RESTRICTIVE
  FOR SELECT
  TO anon
  USING (bucket_id <> 'homefix-provider-media');

CREATE POLICY provider_media_update_fence_authenticated
  ON storage.objects
  AS RESTRICTIVE
  FOR UPDATE
  TO authenticated
  USING (bucket_id <> 'homefix-provider-media')
  WITH CHECK (bucket_id <> 'homefix-provider-media');

CREATE POLICY provider_media_update_fence_anon
  ON storage.objects
  AS RESTRICTIVE
  FOR UPDATE
  TO anon
  USING (bucket_id <> 'homefix-provider-media')
  WITH CHECK (bucket_id <> 'homefix-provider-media');

CREATE POLICY provider_media_delete_fence_authenticated
  ON storage.objects
  AS RESTRICTIVE
  FOR DELETE
  TO authenticated
  USING (
    bucket_id <> 'homefix-provider-media'
    OR (
      (storage.foldername(name))[1] = (SELECT auth.uid())::text
      AND public.homefix_user_has_role('provider')
    )
  );

CREATE POLICY provider_media_delete_fence_anon
  ON storage.objects
  AS RESTRICTIVE
  FOR DELETE
  TO anon
  USING (bucket_id <> 'homefix-provider-media');

INSERT INTO storage.buckets (
  id,
  name,
  public,
  allowed_mime_types,
  file_size_limit
)
VALUES (
  'homefix-provider-media',
  'homefix-provider-media',
  false,
  ARRAY[
    'image/jpeg',
    'image/png',
    'image/webp',
    'video/mp4',
    'video/quicktime'
  ],
  52428800
);

CREATE FUNCTION public.create_customer_conversation(
  p_provider_id uuid,
  p_booking_id uuid DEFAULT NULL
)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog
AS $function$
DECLARE
  v_customer_id uuid := auth.uid();
  v_conversation_id uuid;
BEGIN
  IF v_customer_id IS NULL
     OR NOT public.homefix_user_has_role('customer') THEN
    RAISE EXCEPTION 'An authenticated customer account is required.'
      USING ERRCODE = '42501';
  END IF;

  IF p_provider_id IS NULL
     OR NOT EXISTS (
       SELECT 1
       FROM public.provider_profiles AS profile
       WHERE profile.user_id = p_provider_id
     ) THEN
    RAISE EXCEPTION 'The selected provider was not found.'
      USING ERRCODE = 'P0002';
  END IF;

  IF p_booking_id IS NOT NULL
     AND NOT EXISTS (
       SELECT 1
       FROM public.bookings AS booking
       WHERE booking.id = p_booking_id
         AND booking.customer_id = v_customer_id
         AND booking.provider_id = p_provider_id
     ) THEN
    RAISE EXCEPTION 'The booking does not belong to this customer-provider pair.'
      USING ERRCODE = '42501';
  END IF;

  IF p_booking_id IS NULL
     AND NOT EXISTS (
       SELECT 1
       FROM public.conversations AS conversation
       WHERE conversation.customer_id = v_customer_id
         AND conversation.provider_id = p_provider_id
         AND conversation.booking_id IS NULL
     )
     AND NOT EXISTS (
       SELECT 1
       FROM public.provider_profiles AS profile
       WHERE profile.user_id = p_provider_id
         AND profile.is_published IS TRUE
     ) THEN
    RAISE EXCEPTION 'A direct conversation can only be started with a published provider.'
      USING ERRCODE = '42501';
  END IF;

  IF p_booking_id IS NULL THEN
    INSERT INTO public.conversations (customer_id, provider_id)
    VALUES (v_customer_id, p_provider_id)
    ON CONFLICT (customer_id, provider_id)
      WHERE booking_id IS NULL
      DO NOTHING;
    SELECT conversation.id
    INTO v_conversation_id
    FROM public.conversations AS conversation
    WHERE conversation.customer_id = v_customer_id
      AND conversation.provider_id = p_provider_id
      AND conversation.booking_id IS NULL;
  ELSE
    INSERT INTO public.conversations (customer_id, provider_id, booking_id)
    VALUES (v_customer_id, p_provider_id, p_booking_id)
    ON CONFLICT (customer_id, provider_id, booking_id)
      WHERE booking_id IS NOT NULL
      DO NOTHING;
    SELECT conversation.id
    INTO v_conversation_id
    FROM public.conversations AS conversation
    WHERE conversation.customer_id = v_customer_id
      AND conversation.provider_id = p_provider_id
      AND conversation.booking_id = p_booking_id;
  END IF;

  RETURN v_conversation_id;
END;
$function$;

CREATE FUNCTION public.list_my_conversations()
RETURNS TABLE (
  conversation_id uuid,
  customer_id uuid,
  provider_id uuid,
  booking_id uuid,
  peer_name text,
  peer_image_path text,
  last_message text,
  last_message_at timestamptz,
  unread_count bigint
)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog
AS $function$
DECLARE
  v_user_id uuid := auth.uid();
BEGIN
  IF v_user_id IS NULL
     OR NOT (
       public.homefix_user_has_role('customer')
       OR public.homefix_user_has_role('provider')
     ) THEN
    RAISE EXCEPTION 'An authenticated customer or provider account is required.'
      USING ERRCODE = '42501';
  END IF;

  IF public.homefix_user_has_role('customer') THEN
    RETURN QUERY
    SELECT
      conversation.id,
      conversation.customer_id,
      conversation.provider_id,
      conversation.booking_id,
      profile.full_name,
      CASE
        WHEN profile.is_published IS TRUE THEN profile.profile_image_url
        ELSE NULL
      END,
      latest.body,
      COALESCE(latest.created_at, conversation.created_at),
      (
        SELECT count(*)
        FROM public.conversation_messages AS message
        WHERE message.conversation_id = conversation.id
          AND message.sender_id <> v_user_id
          AND message.read_at IS NULL
      )
    FROM public.conversations AS conversation
    JOIN public.provider_profiles AS profile
      ON profile.user_id = conversation.provider_id
    LEFT JOIN LATERAL (
      SELECT message.body, message.created_at
      FROM public.conversation_messages AS message
      WHERE message.conversation_id = conversation.id
      ORDER BY message.created_at DESC, message.id DESC
      LIMIT 1
    ) AS latest ON true
    WHERE conversation.customer_id = v_user_id
    ORDER BY COALESCE(latest.created_at, conversation.created_at) DESC;
  ELSE
    RETURN QUERY
    SELECT
      conversation.id,
      conversation.customer_id,
      conversation.provider_id,
      conversation.booking_id,
      COALESCE(profile.full_name, 'Customer'),
      NULL::text,
      latest.body,
      COALESCE(latest.created_at, conversation.created_at),
      (
        SELECT count(*)
        FROM public.conversation_messages AS message
        WHERE message.conversation_id = conversation.id
          AND message.sender_id <> v_user_id
          AND message.read_at IS NULL
      )
    FROM public.conversations AS conversation
    LEFT JOIN public.profiles AS profile
      ON profile.id = conversation.customer_id
    LEFT JOIN LATERAL (
      SELECT message.body, message.created_at
      FROM public.conversation_messages AS message
      WHERE message.conversation_id = conversation.id
      ORDER BY message.created_at DESC, message.id DESC
      LIMIT 1
    ) AS latest ON true
    WHERE conversation.provider_id = v_user_id
    ORDER BY COALESCE(latest.created_at, conversation.created_at) DESC;
  END IF;
END;
$function$;

CREATE FUNCTION public.send_conversation_message(
  p_conversation_id uuid,
  p_body text
)
RETURNS public.conversation_messages
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog
AS $function$
DECLARE
  v_user_id uuid := auth.uid();
  v_conversation public.conversations%ROWTYPE;
  v_message public.conversation_messages%ROWTYPE;
BEGIN
  IF v_user_id IS NULL
     OR p_body IS NULL
     OR pg_catalog.char_length(pg_catalog.btrim(p_body)) NOT BETWEEN 1 AND 4000 THEN
    RAISE EXCEPTION 'A non-empty message of at most 4,000 characters is required.'
      USING ERRCODE = '22023';
  END IF;

  SELECT conversation.*
  INTO v_conversation
  FROM public.conversations AS conversation
  WHERE conversation.id = p_conversation_id
    AND (
      (
        conversation.customer_id = v_user_id
        AND public.homefix_user_has_role('customer')
      )
      OR (
        conversation.provider_id = v_user_id
        AND public.homefix_user_has_role('provider')
      )
    )
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'The conversation was not found for this account.'
      USING ERRCODE = '42501';
  END IF;

  INSERT INTO public.conversation_messages (
    conversation_id,
    sender_id,
    body
  )
  VALUES (
    p_conversation_id,
    v_user_id,
    pg_catalog.btrim(p_body)
  )
  RETURNING *
  INTO v_message;

  RETURN v_message;
END;
$function$;

CREATE FUNCTION public.mark_conversation_read(p_conversation_id uuid)
RETURNS integer
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog
AS $function$
DECLARE
  v_user_id uuid := auth.uid();
  v_conversation public.conversations%ROWTYPE;
  v_updated_count integer;
BEGIN
  SELECT conversation.*
  INTO v_conversation
  FROM public.conversations AS conversation
  WHERE conversation.id = p_conversation_id
    AND (
      (
        conversation.customer_id = v_user_id
        AND public.homefix_user_has_role('customer')
      )
      OR (
        conversation.provider_id = v_user_id
        AND public.homefix_user_has_role('provider')
      )
    )
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'The conversation was not found for this account.'
      USING ERRCODE = '42501';
  END IF;

  UPDATE public.conversation_messages
  SET read_at = pg_catalog.now()
  WHERE conversation_id = p_conversation_id
    AND sender_id <> v_user_id
    AND read_at IS NULL;
  GET DIAGNOSTICS v_updated_count = ROW_COUNT;

  IF v_user_id = v_conversation.customer_id THEN
    UPDATE public.conversations
    SET customer_last_read_at = pg_catalog.now()
    WHERE id = p_conversation_id;
  ELSE
    UPDATE public.conversations
    SET provider_last_read_at = pg_catalog.now()
    WHERE id = p_conversation_id;
  END IF;

  RETURN v_updated_count;
END;
$function$;

CREATE FUNCTION public.mark_notification_read(p_notification_id uuid)
RETURNS boolean
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog
AS $function$
DECLARE
  v_user_id uuid := auth.uid();
  v_updated boolean;
BEGIN
  IF v_user_id IS NULL THEN
    RAISE EXCEPTION 'An authenticated account is required.'
      USING ERRCODE = '42501';
  END IF;

  UPDATE public.notifications
  SET read_at = COALESCE(read_at, pg_catalog.now())
  WHERE id = p_notification_id
    AND user_id = v_user_id
  RETURNING true
  INTO v_updated;

  RETURN COALESCE(v_updated, false);
END;
$function$;

CREATE FUNCTION public.mark_all_notifications_read()
RETURNS integer
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog
AS $function$
DECLARE
  v_user_id uuid := auth.uid();
  v_updated_count integer;
BEGIN
  IF v_user_id IS NULL THEN
    RAISE EXCEPTION 'An authenticated account is required.'
      USING ERRCODE = '42501';
  END IF;

  UPDATE public.notifications
  SET read_at = pg_catalog.now()
  WHERE user_id = v_user_id
    AND read_at IS NULL;
  GET DIAGNOSTICS v_updated_count = ROW_COUNT;
  RETURN v_updated_count;
END;
$function$;

CREATE FUNCTION public.save_provider_portfolio_project(
  p_project_id uuid,
  p_title text,
  p_category_id text,
  p_description text,
  p_media jsonb
)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog
AS $function$
DECLARE
  v_provider_id uuid := auth.uid();
  v_project_id uuid;
BEGIN
  IF v_provider_id IS NULL
     OR NOT public.homefix_user_has_role('provider') THEN
    RAISE EXCEPTION 'An authenticated provider account is required.'
      USING ERRCODE = '42501';
  END IF;

  IF p_title IS NULL
     OR pg_catalog.char_length(pg_catalog.btrim(p_title)) NOT BETWEEN 1 AND 120
     OR p_category_id IS NULL
     OR pg_catalog.char_length(pg_catalog.btrim(p_category_id)) NOT BETWEEN 1 AND 100
     OR p_description IS NULL
     OR pg_catalog.char_length(pg_catalog.btrim(p_description)) NOT BETWEEN 8 AND 3000
     OR pg_catalog.jsonb_typeof(p_media) <> 'array'
     OR p_media IS NULL
     OR pg_catalog.jsonb_array_length(p_media) NOT BETWEEN 1 AND 25
     OR EXISTS (
       SELECT 1
       FROM pg_catalog.jsonb_array_elements(p_media) AS item(value)
       WHERE pg_catalog.jsonb_typeof(item.value) <> 'object'
          OR item.value->>'storage_path' IS NULL
          OR item.value->>'media_type' NOT IN ('image', 'video')
          OR (item.value->>'sort_order') !~ '^[0-9]+$'
          OR pg_catalog.split_part(item.value->>'storage_path', '/', 1)
               <> v_provider_id::text
          OR pg_catalog.split_part(item.value->>'storage_path', '/', 2)
               <> 'portfolio'
          OR (item.value->>'storage_path') ~ '(^|/)\.\.?(/|$)'
     ) THEN
    RAISE EXCEPTION 'The portfolio project or media list is invalid.'
      USING ERRCODE = '22023';
  END IF;

  IF EXISTS (
    SELECT 1
    FROM pg_catalog.jsonb_array_elements(p_media) AS item(value)
    GROUP BY item.value->>'storage_path'
    HAVING count(*) > 1
  ) THEN
    RAISE EXCEPTION 'The portfolio media list contains duplicate storage paths.'
      USING ERRCODE = '22023';
  END IF;

  IF p_project_id IS NULL THEN
    INSERT INTO public.provider_portfolio_projects (
      provider_id, title, category_id, description
    )
    VALUES (
      v_provider_id,
      pg_catalog.btrim(p_title),
      pg_catalog.btrim(p_category_id),
      pg_catalog.btrim(p_description)
    )
    RETURNING id INTO v_project_id;
  ELSE
    UPDATE public.provider_portfolio_projects
    SET title = pg_catalog.btrim(p_title),
        category_id = pg_catalog.btrim(p_category_id),
        description = pg_catalog.btrim(p_description),
        updated_at = pg_catalog.now()
    WHERE id = p_project_id
      AND provider_id = v_provider_id
    RETURNING id INTO v_project_id;

    IF NOT FOUND THEN
      RAISE EXCEPTION 'The portfolio project was not found for this provider.'
        USING ERRCODE = '42501';
    END IF;
  END IF;

  DELETE FROM public.provider_portfolio_media
  WHERE project_id = v_project_id;

  INSERT INTO public.provider_portfolio_media (
    project_id, storage_path, media_type, sort_order
  )
  SELECT
    v_project_id,
    item.value->>'storage_path',
    item.value->>'media_type',
    (item.value->>'sort_order')::integer
  FROM pg_catalog.jsonb_array_elements(p_media) AS item(value);

  RETURN v_project_id;
END;
$function$;

CREATE FUNCTION public.delete_provider_portfolio_project(p_project_id uuid)
RETURNS text[]
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog
AS $function$
DECLARE
  v_provider_id uuid := auth.uid();
  v_storage_paths text[];
BEGIN
  IF v_provider_id IS NULL
     OR NOT public.homefix_user_has_role('provider') THEN
    RAISE EXCEPTION 'An authenticated provider account is required.'
      USING ERRCODE = '42501';
  END IF;

  SELECT COALESCE(
    pg_catalog.array_agg(media.storage_path ORDER BY media.sort_order),
    ARRAY[]::text[]
  )
  INTO v_storage_paths
  FROM public.provider_portfolio_media AS media
  JOIN public.provider_portfolio_projects AS project
    ON project.id = media.project_id
  WHERE project.id = p_project_id
    AND project.provider_id = v_provider_id;

  DELETE FROM public.provider_portfolio_projects
  WHERE id = p_project_id
    AND provider_id = v_provider_id;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'The portfolio project was not found for this provider.'
      USING ERRCODE = 'P0002';
  END IF;

  RETURN v_storage_paths;
END;
$function$;

-- Verification approval is intentionally separate; this RPC only changes publication.
CREATE FUNCTION public.admin_set_provider_publication(
  p_provider_id uuid,
  p_is_published boolean
)
RETURNS boolean
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog
AS $function$
DECLARE
  v_admin_id uuid := auth.uid();
  v_previous boolean;
BEGIN
  IF v_admin_id IS NULL
     OR NOT public.homefix_user_has_role('admin') THEN
    RAISE EXCEPTION 'Only authenticated admins may change provider publication.'
      USING ERRCODE = '42501';
  END IF;
  IF p_provider_id IS NULL OR p_is_published IS NULL THEN
    RAISE EXCEPTION 'A provider and publication decision are required.'
      USING ERRCODE = '22023';
  END IF;

  SELECT profile.is_published
  INTO v_previous
  FROM public.provider_profiles AS profile
  WHERE profile.user_id = p_provider_id
  FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'The provider profile was not found.'
      USING ERRCODE = 'P0002';
  END IF;

  IF v_previous IS DISTINCT FROM p_is_published THEN
    IF p_is_published IS TRUE
       AND (
         SELECT request.status
         FROM public.provider_verification_requests AS request
         WHERE request.provider_user_id = p_provider_id
         ORDER BY request.submitted_at DESC, request.id DESC
         LIMIT 1
       ) IS DISTINCT FROM 'approved' THEN
      RAISE EXCEPTION
         'The latest verification request must be approved before publication.'
        USING ERRCODE = '42501';
    END IF;

    UPDATE public.provider_profiles
    SET is_published = p_is_published
    WHERE user_id = p_provider_id;

    INSERT INTO public.notifications (user_id, notification_type, title, body)
    VALUES (
      p_provider_id,
      'provider_publication',
      CASE WHEN p_is_published THEN 'Profile published' ELSE 'Profile unpublished' END,
      CASE
        WHEN p_is_published THEN 'Your provider profile is now visible to customers.'
        ELSE 'Your provider profile is no longer visible to customers.'
      END
    );
  END IF;

  RETURN p_is_published;
END;
$function$;

CREATE FUNCTION public.get_admin_dashboard_overview()
RETURNS TABLE (
  customer_count bigint,
  provider_count bigint,
  published_provider_count bigint,
  pending_verification_count bigint,
  approved_verification_count bigint,
  rejected_verification_count bigint,
  booking_count bigint,
  active_booking_count bigint,
  conversation_count bigint,
  unread_notification_count bigint
)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog
AS $function$
BEGIN
  IF auth.uid() IS NULL
     OR NOT public.homefix_user_has_role('admin') THEN
    RAISE EXCEPTION 'Only authenticated admins may read dashboard statistics.'
      USING ERRCODE = '42501';
  END IF;

  RETURN QUERY
  SELECT
    (SELECT count(*) FROM public.user_roles AS role WHERE role.role::text = 'customer'),
    (SELECT count(*) FROM public.user_roles AS role WHERE role.role::text = 'provider'),
    (SELECT count(*) FROM public.provider_profiles AS profile WHERE profile.is_published IS TRUE),
    (SELECT count(*) FROM public.provider_verification_requests AS request WHERE request.status = 'pending'),
    (SELECT count(*) FROM public.provider_verification_requests AS request WHERE request.status = 'approved'),
    (SELECT count(*) FROM public.provider_verification_requests AS request WHERE request.status = 'rejected'),
    (SELECT count(*) FROM public.bookings),
    (SELECT count(*) FROM public.bookings WHERE status IN ('pending', 'accepted', 'in_progress')),
    (SELECT count(*) FROM public.conversations),
    (SELECT count(*) FROM public.notifications WHERE user_id = auth.uid() AND read_at IS NULL);
END;
$function$;

CREATE FUNCTION public.touch_homefix_updated_at()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = pg_catalog
AS $function$
BEGIN
  NEW.updated_at := pg_catalog.now();
  RETURN NEW;
END;
$function$;

CREATE FUNCTION public.notify_booking_change()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog
AS $function$
BEGIN
  IF TG_OP = 'INSERT' THEN
    INSERT INTO public.notifications (
      user_id, notification_type, title, body, booking_id
    )
    VALUES (
      NEW.provider_id,
      'booking_created',
      'New booking request',
      'A customer sent you a service request.',
      NEW.id
    );
    INSERT INTO public.notifications (
      user_id, notification_type, title, body, booking_id
    )
    SELECT role.user_id, 'booking_created', 'New booking request',
      'A customer submitted a booking request.', NEW.id
    FROM public.user_roles AS role
    WHERE role.role::text = 'admin';
    RETURN NEW;
  END IF;

  IF OLD.status IS DISTINCT FROM NEW.status THEN
    IF auth.uid() = NEW.customer_id THEN
      INSERT INTO public.notifications (
        user_id, notification_type, title, body, booking_id
      )
      VALUES (
        NEW.provider_id,
        'booking_updated',
        'Booking status updated',
        'A customer updated a booking request.',
        NEW.id
      );
    ELSE
      INSERT INTO public.notifications (
        user_id, notification_type, title, body, booking_id
      )
      VALUES (
        NEW.customer_id,
        'booking_updated',
        'Booking status updated',
        'Your service request status has changed.',
        NEW.id
      );
    END IF;
  END IF;
  RETURN NEW;
END;
$function$;

CREATE FUNCTION public.notify_verification_change()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog
AS $function$
BEGIN
  IF TG_OP = 'INSERT' THEN
    INSERT INTO public.notifications (user_id, notification_type, title, body)
    SELECT role.user_id, 'verification_submitted', 'New provider verification',
      'A provider submitted a verification request.'
    FROM public.user_roles AS role
    WHERE role.role::text = 'admin';
  ELSIF OLD.status IS DISTINCT FROM NEW.status THEN
    INSERT INTO public.notifications (user_id, notification_type, title, body)
    VALUES (
      NEW.provider_user_id,
      'verification_decided',
      'Verification decision available',
      'Your provider verification request has been reviewed.'
    );
  END IF;
  RETURN NEW;
END;
$function$;

CREATE FUNCTION public.notify_conversation_message()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog
AS $function$
DECLARE
  v_conversation public.conversations%ROWTYPE;
  v_recipient_id uuid;
BEGIN
  SELECT conversation.*
  INTO v_conversation
  FROM public.conversations AS conversation
  WHERE conversation.id = NEW.conversation_id;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'The conversation for this message was not found.';
  END IF;

  IF NEW.sender_id = v_conversation.customer_id THEN
    v_recipient_id := v_conversation.provider_id;
    UPDATE public.conversations
    SET last_message_at = NEW.created_at,
        updated_at = pg_catalog.now(),
        customer_last_read_at = NEW.created_at
    WHERE id = v_conversation.id;
  ELSIF NEW.sender_id = v_conversation.provider_id THEN
    v_recipient_id := v_conversation.customer_id;
    UPDATE public.conversations
    SET last_message_at = NEW.created_at,
        updated_at = pg_catalog.now(),
        provider_last_read_at = NEW.created_at
    WHERE id = v_conversation.id;
  ELSE
    RAISE EXCEPTION 'The message sender is not a conversation participant.'
      USING ERRCODE = '42501';
  END IF;

  INSERT INTO public.notifications (
    user_id, notification_type, title, body, conversation_id
  )
  VALUES (
    v_recipient_id,
    'new_message',
    'New message',
    'You have a new message.',
    v_conversation.id
  );
  RETURN NEW;
END;
$function$;

CREATE TRIGGER provider_portfolio_projects_touch_updated_at
  BEFORE UPDATE ON public.provider_portfolio_projects
  FOR EACH ROW
  EXECUTE FUNCTION public.touch_homefix_updated_at();

CREATE TRIGGER bookings_create_notifications
  AFTER INSERT OR UPDATE OF status ON public.bookings
  FOR EACH ROW
  EXECUTE FUNCTION public.notify_booking_change();

CREATE TRIGGER verification_create_notifications
  AFTER INSERT OR UPDATE OF status ON public.provider_verification_requests
  FOR EACH ROW
  EXECUTE FUNCTION public.notify_verification_change();

CREATE TRIGGER conversation_message_notifications
  AFTER INSERT ON public.conversation_messages
  FOR EACH ROW
  EXECUTE FUNCTION public.notify_conversation_message();

REVOKE ALL ON FUNCTION public.create_customer_conversation(uuid, uuid)
  FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.create_customer_conversation(uuid, uuid)
  TO authenticated;
REVOKE ALL ON FUNCTION public.list_my_conversations()
  FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.list_my_conversations()
  TO authenticated;
REVOKE ALL ON FUNCTION public.send_conversation_message(uuid, text)
  FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.send_conversation_message(uuid, text)
  TO authenticated;
REVOKE ALL ON FUNCTION public.mark_conversation_read(uuid)
  FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.mark_conversation_read(uuid)
  TO authenticated;
REVOKE ALL ON FUNCTION public.mark_notification_read(uuid)
  FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.mark_notification_read(uuid)
  TO authenticated;
REVOKE ALL ON FUNCTION public.mark_all_notifications_read()
  FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.mark_all_notifications_read()
  TO authenticated;
REVOKE ALL ON FUNCTION public.save_provider_portfolio_project(
  uuid, text, text, text, jsonb
) FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.save_provider_portfolio_project(
  uuid, text, text, text, jsonb
) TO authenticated;
REVOKE ALL ON FUNCTION public.delete_provider_portfolio_project(uuid)
  FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.delete_provider_portfolio_project(uuid)
  TO authenticated;
REVOKE ALL ON FUNCTION public.admin_set_provider_publication(uuid, boolean)
  FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.admin_set_provider_publication(uuid, boolean)
  TO authenticated;
REVOKE ALL ON FUNCTION public.get_admin_dashboard_overview()
  FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.get_admin_dashboard_overview()
  TO authenticated;
REVOKE ALL ON FUNCTION public.touch_homefix_updated_at()
  FROM PUBLIC, anon, authenticated, service_role;
REVOKE ALL ON FUNCTION public.notify_booking_change()
  FROM PUBLIC, anon, authenticated, service_role;
REVOKE ALL ON FUNCTION public.notify_verification_change()
  FROM PUBLIC, anon, authenticated, service_role;
REVOKE ALL ON FUNCTION public.notify_conversation_message()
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

DO $postflight$
DECLARE
  v_table_name text;
  v_table regclass;
BEGIN
  IF NOT EXISTS (
    SELECT 1
    FROM pg_policies
    WHERE schemaname = 'public'
      AND tablename = 'conversation_messages'
      AND policyname = 'conversation_messages_read_participant'
      AND cmd = 'SELECT'
  )
     OR NOT EXISTS (
       SELECT 1
       FROM pg_policies
       WHERE schemaname = 'public'
         AND tablename = 'notifications'
         AND policyname = 'notifications_read_own'
         AND cmd = 'SELECT'
     )
     OR NOT EXISTS (
       SELECT 1
       FROM pg_publication_tables
       WHERE pubname = 'supabase_realtime'
         AND schemaname = 'public'
         AND tablename = 'conversation_messages'
     ) THEN
    RAISE EXCEPTION
      'Messaging RLS or Realtime publication checks failed.';
  END IF;

  FOREACH v_table_name IN ARRAY ARRAY[
    'conversations',
    'conversation_messages',
    'provider_portfolio_projects',
    'provider_portfolio_media',
    'notifications'
  ]
  LOOP
    v_table := pg_catalog.to_regclass(
      pg_catalog.format('public.%I', v_table_name)
    );

    IF has_table_privilege('anon', v_table, 'SELECT')
       OR has_table_privilege('anon', v_table, 'INSERT')
       OR has_table_privilege('anon', v_table, 'UPDATE')
       OR has_table_privilege('anon', v_table, 'DELETE')
       OR has_table_privilege('anon', v_table, 'TRUNCATE')
       OR has_any_column_privilege('anon', v_table, 'INSERT')
       OR has_any_column_privilege('anon', v_table, 'UPDATE') THEN
      RAISE EXCEPTION 'anon has effective privileges on public.% .', v_table_name;
    END IF;

    IF NOT has_table_privilege('authenticated', v_table, 'SELECT') THEN
      RAISE EXCEPTION
        'authenticated is missing required SELECT privilege on public.% .',
        v_table_name;
    END IF;

    IF has_table_privilege('authenticated', v_table, 'INSERT')
       OR has_table_privilege('authenticated', v_table, 'DELETE')
       OR has_table_privilege('authenticated', v_table, 'TRUNCATE')
       OR (
         v_table_name <> 'notifications'
         AND (
           has_table_privilege('authenticated', v_table, 'UPDATE')
           OR has_any_column_privilege('authenticated', v_table, 'INSERT')
           OR has_any_column_privilege('authenticated', v_table, 'UPDATE')
         )
       )
       OR (
         v_table_name = 'notifications'
         AND (
           has_table_privilege('authenticated', v_table, 'UPDATE')
           OR has_any_column_privilege('authenticated', v_table, 'INSERT')
           OR EXISTS (
             SELECT 1
             FROM pg_attribute AS attribute
             WHERE attribute.attrelid = v_table
               AND attribute.attnum > 0
               AND NOT attribute.attisdropped
               AND attribute.attname <> 'read_at'
               AND has_column_privilege(
                 'authenticated',
                 v_table,
                 attribute.attname,
                 'UPDATE'
               )
           )
           OR NOT has_column_privilege(
             'authenticated', v_table, 'read_at', 'UPDATE'
           )
         )
       ) THEN
      RAISE EXCEPTION
        'authenticated write privileges exceed the intended access on public.% .',
        v_table_name;
    END IF;

    IF EXISTS (
      SELECT 1
      FROM pg_class AS relation
      CROSS JOIN LATERAL aclexplode(
        COALESCE(
          relation.relacl,
          acldefault('r', relation.relowner)
        )
      ) AS table_grant
      WHERE relation.oid = v_table
        AND table_grant.grantee = 0
        AND table_grant.privilege_type IN (
          'SELECT', 'INSERT', 'UPDATE', 'DELETE', 'TRUNCATE'
        )
    ) OR EXISTS (
      SELECT 1
      FROM pg_attribute AS attribute
      CROSS JOIN LATERAL aclexplode(attribute.attacl) AS column_grant
      WHERE attribute.attrelid = v_table
        AND attribute.attnum > 0
        AND NOT attribute.attisdropped
        AND column_grant.grantee = 0
        AND column_grant.privilege_type IN ('SELECT', 'INSERT', 'UPDATE')
    ) THEN
      RAISE EXCEPTION 'PUBLIC has privileges on public.% .', v_table_name;
    END IF;
  END LOOP;
END;
$postflight$;

COMMIT;
