-- This migration requires provider_profiles.user_id to be a unique UUID.
-- It uses the verified self-readable user_roles table directly rather than
-- depending on an unverified homefix_user_has_role function definition.
BEGIN;

DO $preflight$
DECLARE
  provider_profiles_table regclass := to_regclass('public.provider_profiles');
  user_roles_table regclass := to_regclass('public.user_roles');
  provider_user_id_attnum smallint;
  storage_objects_has_rls boolean;
BEGIN
  IF to_regclass('auth.users') IS NULL THEN
    RAISE EXCEPTION 'Required table auth.users was not found.';
  END IF;

  IF provider_profiles_table IS NULL THEN
    RAISE EXCEPTION 'Required table public.provider_profiles was not found.';
  END IF;

  SELECT attnum
  INTO provider_user_id_attnum
  FROM pg_attribute
  WHERE attrelid = provider_profiles_table
    AND attname = 'user_id'
    AND atttypid = 'uuid'::regtype
    AND NOT attisdropped;

  IF provider_user_id_attnum IS NULL THEN
    RAISE EXCEPTION
      'Expected public.provider_profiles.user_id to exist with type uuid.';
  END IF;

  IF NOT EXISTS (
    SELECT 1
    FROM pg_index
    WHERE indrelid = provider_profiles_table
      AND indisunique
      AND indisvalid
      AND indpred IS NULL
      AND indexprs IS NULL
      AND indnkeyatts = 1
      AND indkey[0] = provider_user_id_attnum
  ) THEN
    RAISE EXCEPTION
      'Expected public.provider_profiles.user_id to have a single-column unique constraint or index.';
  END IF;

  IF user_roles_table IS NULL
     OR NOT EXISTS (
       SELECT 1
       FROM information_schema.columns
       WHERE table_schema = 'public'
         AND table_name = 'user_roles'
         AND column_name = 'user_id'
         AND data_type = 'uuid'
     )
     OR NOT EXISTS (
       SELECT 1
       FROM information_schema.columns
       WHERE table_schema = 'public'
         AND table_name = 'user_roles'
         AND column_name = 'role'
     ) THEN
    RAISE EXCEPTION
      'Expected public.user_roles with user_id uuid and role columns.';
  END IF;

  IF to_regclass('storage.buckets') IS NULL
     OR to_regclass('storage.objects') IS NULL THEN
    RAISE EXCEPTION 'Supabase Storage tables were not found.';
  END IF;

  SELECT relrowsecurity
  INTO storage_objects_has_rls
  FROM pg_class
  WHERE oid = to_regclass('storage.objects');

  IF storage_objects_has_rls IS DISTINCT FROM true THEN
    RAISE EXCEPTION
      'RLS must already be enabled on storage.objects; this migration will not change that existing table setting.';
  END IF;

  IF to_regclass('public.provider_verification_requests') IS NOT NULL
     OR to_regclass('public.provider_approval_audit') IS NOT NULL THEN
    RAISE EXCEPTION
      'A provider verification table already exists; inspect it before applying this migration.';
  END IF;

  IF EXISTS (
    SELECT 1
    FROM storage.buckets
    WHERE id = 'homefix-provider-verification-documents'
  ) THEN
    RAISE EXCEPTION
      'The provider verification bucket already exists; inspect its configuration and policies before applying this migration.';
  END IF;
END;
$preflight$;

CREATE TABLE public.provider_verification_requests (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  provider_user_id uuid NOT NULL,
  document_type text NOT NULL
    CHECK (
      document_type IN (
        'National Identity Card',
        'Driver''s Licence',
        'International Passport'
      )
    ),
  storage_file_path text NOT NULL UNIQUE,
  status text NOT NULL DEFAULT 'pending'
    CHECK (status IN ('pending', 'approved', 'rejected')),
  admin_review_notes text,
  submitted_at timestamptz NOT NULL DEFAULT now(),
  reviewed_at timestamptz,
  reviewer_user_id uuid,
  CONSTRAINT provider_verification_provider_auth_fk
    FOREIGN KEY (provider_user_id)
    REFERENCES auth.users (id),
  CONSTRAINT provider_verification_provider_profile_fk
    FOREIGN KEY (provider_user_id)
    REFERENCES public.provider_profiles (user_id),
  CONSTRAINT provider_verification_reviewer_auth_fk
    FOREIGN KEY (reviewer_user_id)
    REFERENCES auth.users (id),
  CONSTRAINT provider_verification_storage_path_check
    CHECK (
      storage_file_path <> ''
      AND split_part(storage_file_path, '/', 1) = provider_user_id::text
      AND storage_file_path !~ '(^|/)\.\.?(/|$)'
    ),
  CONSTRAINT provider_verification_review_state_check
    CHECK (
      (
        status = 'pending'
        AND admin_review_notes IS NULL
        AND reviewed_at IS NULL
        AND reviewer_user_id IS NULL
      )
      OR (
        status IN ('approved', 'rejected')
        AND reviewed_at IS NOT NULL
        AND reviewer_user_id IS NOT NULL
      )
    )
);

CREATE TABLE public.provider_approval_audit (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  request_id uuid NOT NULL
    REFERENCES public.provider_verification_requests (id),
  provider_user_id uuid NOT NULL REFERENCES auth.users (id),
  admin_user_id uuid NOT NULL REFERENCES auth.users (id),
  previous_status text NOT NULL CHECK (previous_status = 'pending'),
  new_status text NOT NULL CHECK (new_status IN ('approved', 'rejected')),
  decision_notes text,
  created_at timestamptz NOT NULL DEFAULT now()
);

-- Owner-executed views provide separate, column-limited provider and admin reads.
-- Their predicates must continue to enforce identity and role checks.
CREATE VIEW public.provider_verification_status
WITH (security_barrier = true)
AS
SELECT
  request.id,
  request.document_type,
  request.status,
  request.submitted_at,
  request.reviewed_at
FROM public.provider_verification_requests AS request
WHERE request.provider_user_id = (SELECT auth.uid())
  AND EXISTS (
    SELECT 1
    FROM public.user_roles AS ur
    WHERE ur.user_id = (SELECT auth.uid())
      AND ur.role::text = 'provider'
  );

CREATE VIEW public.admin_provider_verification_queue
WITH (security_barrier = true)
AS
SELECT
  request.id,
  request.provider_user_id,
  request.document_type,
  request.storage_file_path,
  request.status,
  request.admin_review_notes,
  request.submitted_at,
  request.reviewed_at,
  request.reviewer_user_id
FROM public.provider_verification_requests AS request
WHERE EXISTS (
  SELECT 1
  FROM public.user_roles AS ur
  WHERE ur.user_id = (SELECT auth.uid())
    AND ur.role::text = 'admin'
);

ALTER TABLE public.provider_verification_requests
  ENABLE ROW LEVEL SECURITY;

ALTER TABLE public.provider_approval_audit
  ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON TABLE public.provider_verification_requests
  FROM PUBLIC, anon, authenticated, service_role;
GRANT INSERT (provider_user_id, document_type, storage_file_path)
  ON TABLE public.provider_verification_requests
  TO authenticated;

REVOKE ALL ON TABLE public.provider_approval_audit
  FROM PUBLIC, anon, authenticated, service_role;
GRANT SELECT ON TABLE public.provider_approval_audit
  TO authenticated;

REVOKE ALL ON TABLE public.provider_verification_status
  FROM PUBLIC, anon, authenticated, service_role;
GRANT SELECT ON TABLE public.provider_verification_status
  TO authenticated;

REVOKE ALL ON TABLE public.admin_provider_verification_queue
  FROM PUBLIC, anon, authenticated, service_role;
GRANT SELECT ON TABLE public.admin_provider_verification_queue
  TO authenticated;

CREATE POLICY provider_verification_requests_read_admin
  ON public.provider_verification_requests
  FOR SELECT
  TO authenticated
  USING (
    EXISTS (
      SELECT 1
      FROM public.user_roles AS ur
      WHERE ur.user_id = (SELECT auth.uid())
        AND ur.role::text = 'admin'
    )
  );

CREATE POLICY provider_verification_requests_insert_own_pending
  ON public.provider_verification_requests
  FOR INSERT
  TO authenticated
  WITH CHECK (
    provider_user_id = (SELECT auth.uid())
    AND status = 'pending'
    AND admin_review_notes IS NULL
    AND reviewed_at IS NULL
    AND reviewer_user_id IS NULL
    AND EXISTS (
      SELECT 1
      FROM public.user_roles AS ur
      WHERE ur.user_id = (SELECT auth.uid())
        AND ur.role::text = 'provider'
    )
  );

CREATE POLICY provider_approval_audit_read_admin
  ON public.provider_approval_audit
  FOR SELECT
  TO authenticated
  USING (
    EXISTS (
      SELECT 1
      FROM public.user_roles AS ur
      WHERE ur.user_id = (SELECT auth.uid())
        AND ur.role::text = 'admin'
    )
  );

CREATE FUNCTION public.admin_decide_provider_verification(
  p_request_id uuid,
  p_decision text,
  p_decision_notes text DEFAULT NULL
)
RETURNS TABLE (
  request_id uuid,
  provider_user_id uuid,
  status text,
  reviewed_at timestamptz
)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog
AS $function$
DECLARE
  v_admin_id uuid := auth.uid();
  v_provider_user_id uuid;
  v_reviewed_at timestamptz := pg_catalog.clock_timestamp();
BEGIN
  IF v_admin_id IS NULL
     OR NOT EXISTS (
       SELECT 1
       FROM public.user_roles AS ur
       WHERE ur.user_id = v_admin_id
         AND ur.role::text = 'admin'
     ) THEN
    RAISE EXCEPTION 'Only authenticated admins may decide provider verifications.'
      USING ERRCODE = '42501';
  END IF;

  IF p_decision IS NULL OR p_decision NOT IN ('approved', 'rejected') THEN
    RAISE EXCEPTION 'Decision must be approved or rejected.'
      USING ERRCODE = '22023';
  END IF;

  UPDATE public.provider_verification_requests AS request
  SET status = p_decision,
      admin_review_notes = p_decision_notes,
      reviewed_at = v_reviewed_at,
      reviewer_user_id = v_admin_id
  WHERE request.id = p_request_id
    AND request.status = 'pending'
  RETURNING request.provider_user_id
  INTO v_provider_user_id;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'No pending verification request was found for that ID.'
      USING ERRCODE = 'P0002';
  END IF;

  INSERT INTO public.provider_approval_audit (
    request_id,
    provider_user_id,
    admin_user_id,
    previous_status,
    new_status,
    decision_notes
  )
  VALUES (
    p_request_id,
    v_provider_user_id,
    v_admin_id,
    'pending',
    p_decision,
    p_decision_notes
  );

  RETURN QUERY
  SELECT p_request_id, v_provider_user_id, p_decision, v_reviewed_at;
END;
$function$;

REVOKE ALL ON FUNCTION public.admin_decide_provider_verification(uuid, text, text)
  FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.admin_decide_provider_verification(uuid, text, text)
  TO authenticated;

INSERT INTO storage.buckets (
  id,
  name,
  public,
  allowed_mime_types,
  file_size_limit
)
VALUES (
  'homefix-provider-verification-documents',
  'homefix-provider-verification-documents',
  false,
  ARRAY['image/jpeg', 'image/png', 'application/pdf'],
  10485760
);

CREATE POLICY provider_verification_documents_upload_own_folder
  ON storage.objects
  AS PERMISSIVE
  FOR INSERT
  TO authenticated
  WITH CHECK (
    bucket_id = 'homefix-provider-verification-documents'
    AND (storage.foldername(name))[1] = (SELECT auth.uid())::text
    AND EXISTS (
      SELECT 1
      FROM public.user_roles AS ur
      WHERE ur.user_id = (SELECT auth.uid())
        AND ur.role::text = 'provider'
    )
  );

CREATE POLICY provider_verification_documents_read_admin
  ON storage.objects
  AS PERMISSIVE
  FOR SELECT
  TO authenticated
  USING (
    bucket_id = 'homefix-provider-verification-documents'
    AND EXISTS (
      SELECT 1
      FROM public.user_roles AS ur
      WHERE ur.user_id = (SELECT auth.uid())
        AND ur.role::text = 'admin'
    )
  );

CREATE POLICY provider_verification_documents_select_fence_authenticated
  ON storage.objects
  AS RESTRICTIVE
  FOR SELECT
  TO authenticated
  USING (
    bucket_id <> 'homefix-provider-verification-documents'
    OR EXISTS (
      SELECT 1
      FROM public.user_roles AS ur
      WHERE ur.user_id = (SELECT auth.uid())
        AND ur.role::text = 'admin'
    )
  );

CREATE POLICY provider_verification_documents_select_fence_anon
  ON storage.objects
  AS RESTRICTIVE
  FOR SELECT
  TO anon
  USING (bucket_id <> 'homefix-provider-verification-documents');

CREATE POLICY provider_verification_documents_insert_fence_authenticated
  ON storage.objects
  AS RESTRICTIVE
  FOR INSERT
  TO authenticated
  WITH CHECK (
    bucket_id <> 'homefix-provider-verification-documents'
    OR (
      (storage.foldername(name))[1] = (SELECT auth.uid())::text
      AND EXISTS (
        SELECT 1
        FROM public.user_roles AS ur
        WHERE ur.user_id = (SELECT auth.uid())
          AND ur.role::text = 'provider'
      )
    )
  );

CREATE POLICY provider_verification_documents_insert_fence_anon
  ON storage.objects
  AS RESTRICTIVE
  FOR INSERT
  TO anon
  WITH CHECK (bucket_id <> 'homefix-provider-verification-documents');

CREATE POLICY provider_verification_documents_update_fence_authenticated
  ON storage.objects
  AS RESTRICTIVE
  FOR UPDATE
  TO authenticated
  USING (bucket_id <> 'homefix-provider-verification-documents')
  WITH CHECK (bucket_id <> 'homefix-provider-verification-documents');

CREATE POLICY provider_verification_documents_update_fence_anon
  ON storage.objects
  AS RESTRICTIVE
  FOR UPDATE
  TO anon
  USING (bucket_id <> 'homefix-provider-verification-documents')
  WITH CHECK (bucket_id <> 'homefix-provider-verification-documents');

CREATE POLICY provider_verification_documents_delete_fence_authenticated
  ON storage.objects
  AS RESTRICTIVE
  FOR DELETE
  TO authenticated
  USING (bucket_id <> 'homefix-provider-verification-documents');

CREATE POLICY provider_verification_documents_delete_fence_anon
  ON storage.objects
  AS RESTRICTIVE
  FOR DELETE
  TO anon
  USING (bucket_id <> 'homefix-provider-verification-documents');

COMMIT;
