BEGIN;

CREATE OR REPLACE FUNCTION public.get_published_provider_verification_statuses(
  p_provider_ids uuid[]
)
RETURNS TABLE (provider_id uuid, is_verified boolean)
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
  SELECT
    profile.user_id,
    COALESCE(latest.status = 'approved', false)
  FROM public.provider_profiles AS profile
  LEFT JOIN LATERAL (
    SELECT request.status
    FROM public.provider_verification_requests AS request
    WHERE request.provider_user_id = profile.user_id
    ORDER BY request.submitted_at DESC, request.id DESC
    LIMIT 1
  ) AS latest ON true
  WHERE profile.is_published IS TRUE
    AND profile.user_id = ANY(COALESCE(p_provider_ids, ARRAY[]::uuid[]));
END;
$function$;

REVOKE ALL ON FUNCTION public.get_published_provider_verification_statuses(uuid[])
  FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.get_published_provider_verification_statuses(uuid[])
  TO authenticated;

COMMIT;
