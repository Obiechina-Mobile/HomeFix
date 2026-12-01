DO $preflight$
DECLARE
  v_relation oid;
BEGIN
  IF to_regclass('public.conversations') IS NULL
     OR to_regclass('public.conversation_messages') IS NULL
     OR to_regclass('storage.buckets') IS NULL
     OR to_regclass('storage.objects') IS NULL THEN
    RAISE EXCEPTION
      'Conversation attachment migration prerequisites are missing.';
  END IF;

  SELECT c.oid
  INTO v_relation
  FROM pg_catalog.pg_class AS c
  WHERE c.oid = to_regclass('storage.objects')
    AND c.relrowsecurity IS TRUE;
  IF v_relation IS NULL THEN
    RAISE EXCEPTION
      'RLS must be enabled on storage.objects before adding message media.';
  END IF;

  IF EXISTS (
    SELECT 1
    FROM pg_catalog.pg_attribute AS a
    WHERE a.attrelid = to_regclass('public.conversation_messages')
      AND a.attname = 'attachment_path'
      AND a.attnum > 0
      AND NOT a.attisdropped
  ) THEN
    RAISE EXCEPTION
      'conversation_messages.attachment_path already exists; reconcile the column before continuing.';
  END IF;

  IF EXISTS (
    SELECT 1
    FROM pg_catalog.pg_constraint
    WHERE conrelid = to_regclass('public.conversation_messages')
      AND conname = 'conversation_messages_attachment_path_check'
  ) THEN
    RAISE EXCEPTION
      'Constraint conversation_messages_attachment_path_check already exists; reconcile it before continuing.';
  END IF;

  IF EXISTS (
    SELECT 1
    FROM storage.buckets
    WHERE id = 'homefix-message-media'
  ) THEN
    RAISE EXCEPTION
      'Bucket homefix-message-media already exists; reconcile its configuration before continuing.';
  END IF;

  IF EXISTS (
    SELECT 1
    FROM pg_catalog.pg_policies
    WHERE schemaname = 'storage'
      AND tablename = 'objects'
      AND policyname IN (
        'conversation_message_media_upload_participant',
        'conversation_message_media_read_participant',
        'conversation_message_media_delete_unattached',
        'conversation_message_media_upload_scope',
        'conversation_message_media_read_scope',
        'conversation_message_media_update_scope',
        'conversation_message_media_delete_scope',
        'conversation_message_media_upload_fence_anon',
        'conversation_message_media_read_fence_anon',
        'conversation_message_media_delete_fence_anon'
      )
  ) THEN
    RAISE EXCEPTION
      'A conversation message media policy name already exists; reconcile it before continuing.';
  END IF;

  IF to_regprocedure(
    'public.send_conversation_message_with_attachment(uuid,text,text)'
  ) IS NOT NULL THEN
    RAISE EXCEPTION
      'send_conversation_message_with_attachment already exists; reconcile it before continuing.';
  END IF;
END;
$preflight$;

ALTER TABLE public.conversation_messages
  ADD COLUMN attachment_path text;

ALTER TABLE public.conversation_messages
  ADD CONSTRAINT conversation_messages_attachment_path_check
  CHECK (
    attachment_path IS NULL
    OR (
      attachment_path !~ '(^|/)\.\.?(/|$)'
      AND split_part(attachment_path, '/', 1) = sender_id::text
      AND split_part(attachment_path, '/', 2) = conversation_id::text
      AND split_part(attachment_path, '/', 3) <> ''
      AND split_part(attachment_path, '/', 4) = ''
    )
  );

INSERT INTO storage.buckets (
  id,
  name,
  public,
  allowed_mime_types,
  file_size_limit
)
VALUES (
  'homefix-message-media',
  'homefix-message-media',
  false,
  ARRAY['image/jpeg', 'image/png', 'image/webp'],
  10485760
);

CREATE POLICY conversation_message_media_upload_participant
  ON storage.objects
  AS PERMISSIVE
  FOR INSERT
  TO authenticated
  WITH CHECK (
    bucket_id = 'homefix-message-media'
    AND (storage.foldername(name))[1] = (SELECT auth.uid())::text
    AND EXISTS (
      SELECT 1
      FROM public.conversations AS conversation
      WHERE conversation.id::text = (storage.foldername(name))[2]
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

CREATE POLICY conversation_message_media_read_participant
  ON storage.objects
  AS PERMISSIVE
  FOR SELECT
  TO authenticated
  USING (
    bucket_id = 'homefix-message-media'
    AND EXISTS (
      SELECT 1
      FROM public.conversations AS conversation
      WHERE conversation.id::text = (storage.foldername(name))[2]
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
        AND (storage.foldername(name))[1] IN (
          conversation.customer_id::text,
          conversation.provider_id::text
        )
    )
  );

CREATE POLICY conversation_message_media_upload_scope
  ON storage.objects
  AS RESTRICTIVE
  FOR INSERT
  TO authenticated
  WITH CHECK (
    bucket_id <> 'homefix-message-media'
    OR (
      (storage.foldername(name))[1] = (SELECT auth.uid())::text
      AND EXISTS (
        SELECT 1
        FROM public.conversations AS conversation
        WHERE conversation.id::text = (storage.foldername(name))[2]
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
    )
  );

CREATE POLICY conversation_message_media_upload_fence_anon
  ON storage.objects
  AS RESTRICTIVE
  FOR INSERT
  TO anon
  WITH CHECK (bucket_id <> 'homefix-message-media');

CREATE POLICY conversation_message_media_read_scope
  ON storage.objects
  AS RESTRICTIVE
  FOR SELECT
  TO authenticated
  USING (
    bucket_id <> 'homefix-message-media'
    OR EXISTS (
      SELECT 1
      FROM public.conversations AS conversation
      WHERE conversation.id::text = (storage.foldername(name))[2]
        AND (storage.foldername(name))[1] IN (
          conversation.customer_id::text,
          conversation.provider_id::text
        )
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

CREATE POLICY conversation_message_media_read_fence_anon
  ON storage.objects
  AS RESTRICTIVE
  FOR SELECT
  TO anon
  USING (bucket_id <> 'homefix-message-media');

CREATE POLICY conversation_message_media_update_scope
  ON storage.objects
  AS RESTRICTIVE
  FOR UPDATE
  TO public
  USING (bucket_id <> 'homefix-message-media')
  WITH CHECK (bucket_id <> 'homefix-message-media');

CREATE POLICY conversation_message_media_delete_scope
  ON storage.objects
  AS RESTRICTIVE
  FOR DELETE
  TO authenticated
  USING (
    bucket_id <> 'homefix-message-media'
    OR (
      (storage.foldername(name))[1] = (SELECT auth.uid())::text
      AND EXISTS (
        SELECT 1
        FROM public.conversations AS conversation
        WHERE conversation.id::text = (storage.foldername(name))[2]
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
      AND NOT EXISTS (
        SELECT 1
        FROM public.conversation_messages AS message
        WHERE message.attachment_path = name
      )
    )
  );

CREATE POLICY conversation_message_media_delete_fence_anon
  ON storage.objects
  AS RESTRICTIVE
  FOR DELETE
  TO anon
  USING (bucket_id <> 'homefix-message-media');

CREATE POLICY conversation_message_media_delete_unattached
  ON storage.objects
  AS PERMISSIVE
  FOR DELETE
  TO authenticated
  USING (
    bucket_id = 'homefix-message-media'
    AND (storage.foldername(name))[1] = (SELECT auth.uid())::text
    AND EXISTS (
      SELECT 1
      FROM public.conversations AS conversation
      WHERE conversation.id::text = (storage.foldername(name))[2]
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
    AND NOT EXISTS (
      SELECT 1
      FROM public.conversation_messages AS message
      WHERE message.attachment_path = name
    )
  );

CREATE FUNCTION public.send_conversation_message_with_attachment(
  p_conversation_id uuid,
  p_body text,
  p_attachment_path text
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
  v_body text := NULLIF(pg_catalog.btrim(COALESCE(p_body, '')), '');
BEGIN
  IF v_user_id IS NULL
     OR (v_body IS NULL AND p_attachment_path IS NULL)
     OR pg_catalog.char_length(COALESCE(v_body, '')) > 4000 THEN
    RAISE EXCEPTION
      'A message or image attachment is required; message text must be at most 4,000 characters.'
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

  IF p_attachment_path IS NOT NULL AND (
    p_attachment_path !~ (
      '^' || v_user_id::text || '/' || p_conversation_id::text || '/[^/]+$'
    )
    OR p_attachment_path ~ '(^|/)\.\.?(/|$)'
    OR p_attachment_path !~* '\.(jpe?g|png|webp)$'
    OR NOT EXISTS (
      SELECT 1
      FROM storage.objects AS object
      WHERE object.bucket_id = 'homefix-message-media'
        AND object.name = p_attachment_path
    )
  ) THEN
    RAISE EXCEPTION 'The uploaded conversation attachment is invalid.'
      USING ERRCODE = '22023';
  END IF;

  INSERT INTO public.conversation_messages (
    conversation_id,
    sender_id,
    body,
    attachment_path
  )
  VALUES (
    p_conversation_id,
    v_user_id,
    COALESCE(v_body, 'Image attachment'),
    p_attachment_path
  )
  RETURNING *
  INTO v_message;

  RETURN v_message;
END;
$function$;

REVOKE ALL ON FUNCTION
  public.send_conversation_message_with_attachment(uuid, text, text)
FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION
  public.send_conversation_message_with_attachment(uuid, text, text)
TO authenticated;
