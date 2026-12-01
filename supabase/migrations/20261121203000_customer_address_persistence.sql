BEGIN;

CREATE TABLE public.customer_addresses (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  customer_id uuid NOT NULL
    REFERENCES auth.users (id)
    ON DELETE CASCADE,
  label text NOT NULL,
  address text NOT NULL,
  is_default boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT customer_addresses_label_check
    CHECK (char_length(btrim(label)) BETWEEN 1 AND 80),
  CONSTRAINT customer_addresses_address_check
    CHECK (char_length(btrim(address)) BETWEEN 1 AND 1000)
);

CREATE INDEX customer_addresses_customer_created_idx
  ON public.customer_addresses (customer_id, created_at DESC);

CREATE UNIQUE INDEX customer_addresses_one_default_per_customer_idx
  ON public.customer_addresses (customer_id)
  WHERE is_default;

CREATE FUNCTION public.set_customer_address_updated_at()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = pg_catalog
AS $function$
BEGIN
  NEW.updated_at := pg_catalog.now();
  RETURN NEW;
END;
$function$;

REVOKE ALL ON FUNCTION public.set_customer_address_updated_at()
  FROM PUBLIC, anon, authenticated, service_role;

CREATE TRIGGER customer_addresses_set_updated_at
  BEFORE UPDATE ON public.customer_addresses
  FOR EACH ROW
  EXECUTE FUNCTION public.set_customer_address_updated_at();

ALTER TABLE public.customer_addresses
  ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON TABLE public.customer_addresses
  FROM PUBLIC, anon, authenticated, service_role;
GRANT SELECT, DELETE ON TABLE public.customer_addresses
  TO authenticated;
GRANT INSERT (customer_id, label, address, is_default)
  ON TABLE public.customer_addresses
  TO authenticated;
GRANT UPDATE (label, address)
  ON TABLE public.customer_addresses
  TO authenticated;

CREATE POLICY customer_addresses_read_own
  ON public.customer_addresses
  FOR SELECT
  TO authenticated
  USING (
    customer_id = (SELECT auth.uid())
    AND EXISTS (
      SELECT 1
      FROM public.user_roles AS ur
      WHERE ur.user_id = (SELECT auth.uid())
        AND ur.role::text = 'customer'
    )
  );

CREATE POLICY customer_addresses_read_admin
  ON public.customer_addresses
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

CREATE POLICY customer_addresses_insert_own
  ON public.customer_addresses
  FOR INSERT
  TO authenticated
  WITH CHECK (
    customer_id = (SELECT auth.uid())
    AND EXISTS (
      SELECT 1
      FROM public.user_roles AS ur
      WHERE ur.user_id = (SELECT auth.uid())
        AND ur.role::text = 'customer'
    )
  );

CREATE POLICY customer_addresses_update_own
  ON public.customer_addresses
  FOR UPDATE
  TO authenticated
  USING (
    customer_id = (SELECT auth.uid())
    AND EXISTS (
      SELECT 1
      FROM public.user_roles AS ur
      WHERE ur.user_id = (SELECT auth.uid())
        AND ur.role::text = 'customer'
    )
  )
  WITH CHECK (
    customer_id = (SELECT auth.uid())
    AND EXISTS (
      SELECT 1
      FROM public.user_roles AS ur
      WHERE ur.user_id = (SELECT auth.uid())
        AND ur.role::text = 'customer'
    )
  );

CREATE POLICY customer_addresses_delete_own
  ON public.customer_addresses
  FOR DELETE
  TO authenticated
  USING (
    customer_id = (SELECT auth.uid())
    AND EXISTS (
      SELECT 1
      FROM public.user_roles AS ur
      WHERE ur.user_id = (SELECT auth.uid())
        AND ur.role::text = 'customer'
    )
  );

CREATE FUNCTION public.set_customer_default_address(p_address_id uuid)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog
AS $function$
DECLARE
  v_customer_id uuid := auth.uid();
BEGIN
  IF v_customer_id IS NULL THEN
    RAISE EXCEPTION 'An authenticated customer is required.'
      USING ERRCODE = '42501';
  END IF;

  IF NOT EXISTS (
    SELECT 1
    FROM public.user_roles AS ur
    WHERE ur.user_id = v_customer_id
      AND ur.role::text = 'customer'
  ) THEN
    RAISE EXCEPTION 'Only customer accounts may manage saved addresses.'
      USING ERRCODE = '42501';
  END IF;

  PERFORM pg_catalog.pg_advisory_xact_lock(
    pg_catalog.hashtextextended(v_customer_id::text, 0)
  );

  IF NOT EXISTS (
    SELECT 1
    FROM public.customer_addresses AS address
    WHERE address.id = p_address_id
      AND address.customer_id = v_customer_id
  ) THEN
    RAISE EXCEPTION 'The saved address was not found for this customer.'
      USING ERRCODE = 'P0002';
  END IF;

  UPDATE public.customer_addresses
  SET is_default = false
  WHERE customer_id = v_customer_id
    AND is_default;

  UPDATE public.customer_addresses
  SET is_default = true
  WHERE id = p_address_id
    AND customer_id = v_customer_id;
END;
$function$;

REVOKE ALL ON FUNCTION public.set_customer_default_address(uuid)
  FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.set_customer_default_address(uuid)
  TO authenticated;

COMMIT;
