import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { test } from "node:test";
import { PGlite } from "@electric-sql/pglite";

const migrationNames = [
  "20261120160000_provider_verification_foundation.sql",
  "20261121203000_customer_address_persistence.sql",
  "20261122134000_bookings_database_foundation.sql",
  "20261122143200_provider_role_permissions_lockdown.sql",
  "20261122163000_booking_runtime_support.sql",
  "20261122180000_messaging_media_notifications_publication.sql",
  "20261122190000_production_readiness_reconciliation.sql",
  "20261122200000_marketplace_catalog_feedback.sql",
  "20261122210000_customer_provider_favorites.sql",
  "20261123010000_marketplace_catalog_integrity.sql",
  "20261123120000_provider_catalog_only.sql",
  "20261123190000_conversation_message_attachments.sql",
  "20261123200000_booking_service_selection.sql",
  "20261126100000_public_provider_verification_status.sql",
];

const customerId = "10000000-0000-4000-8000-000000000001";
const secondCustomerId = "10000000-0000-4000-8000-000000000002";
const providerId = "20000000-0000-4000-8000-000000000001";
const secondProviderId = "20000000-0000-4000-8000-000000000002";
const adminId = "30000000-0000-4000-8000-000000000001";
const requestId = "40000000-0000-4000-8000-000000000001";
const secondRequestId = "40000000-0000-4000-8000-000000000002";
const description = "Repair the leaking kitchen faucet";

async function asRole(db, role, userId, callback) {
  await db.exec(`SET ROLE ${role}`);
  if (userId) {
    await db.query(
      "SELECT set_config('request.jwt.claim.sub', $1, false)",
      [userId],
    );
  } else {
    await db.query("SELECT set_config('request.jwt.claim.sub', '', false)");
  }
  try {
    return await callback();
  } finally {
    await db.exec("RESET ROLE");
    await db.query("SELECT set_config('request.jwt.claim.sub', '', false)");
  }
}

async function executeMigrations(db, beforeReconciliation = null) {
  const baseline = await readFile(
    new URL("./fixtures/bookings-baseline.sql", import.meta.url),
    "utf8",
  );
  await db.exec(baseline);
  for (const migrationName of migrationNames) {
    if (
      beforeReconciliation &&
      migrationName === "20261122190000_production_readiness_reconciliation.sql"
    ) {
      await beforeReconciliation(db);
    }
    const migration = await readFile(
      new URL(`../supabase/migrations/${migrationName}`, import.meta.url),
      "utf8",
    );
    await db.exec(migration);
  }
}

async function executeAdminCompletionBundle(db, beforeBundle = null) {
  const baseline = await readFile(
    new URL("./fixtures/bookings-baseline.sql", import.meta.url),
    "utf8",
  );
  await db.exec(baseline);
  for (const migrationName of [
    "20261120160000_provider_verification_foundation.sql",
    "20261121203000_customer_address_persistence.sql",
  ]) {
    const migration = await readFile(
      new URL(`../supabase/migrations/${migrationName}`, import.meta.url),
      "utf8",
    );
    await db.exec(migration);
  }
  await db.exec(`
    ALTER TABLE public.profiles ADD COLUMN avatar_url text;
    ALTER TABLE public.profiles ENABLE ROW LEVEL SECURITY;
    ALTER POLICY provider_profiles_admin_read
      ON public.provider_profiles RENAME TO admin_can_read_provider_profiles;
    ALTER POLICY provider_profiles_customer_read_published
      ON public.provider_profiles
      RENAME TO customers_can_read_listed_providers;
    ALTER POLICY provider_profiles_provider_read_own
      ON public.provider_profiles RENAME TO providers_can_read_own_profile;
    ALTER POLICY provider_profiles_provider_insert_own
      ON public.provider_profiles RENAME TO providers_can_create_profile;
    ALTER POLICY provider_profiles_provider_update_own
      ON public.provider_profiles RENAME TO providers_can_edit_own_profile;
    ALTER POLICY providers_can_read_own_profile
      ON public.provider_profiles
      USING (
        auth.uid() = user_id
        AND public.homefix_user_has_role('provider')
      );
    ALTER POLICY providers_can_create_profile
      ON public.provider_profiles
      WITH CHECK (
        auth.uid() = user_id
        AND public.homefix_user_has_role('provider')
        AND is_published = false
      );
    ALTER POLICY providers_can_edit_own_profile
      ON public.provider_profiles
      USING (
        auth.uid() = user_id
        AND public.homefix_user_has_role('provider')
      )
      WITH CHECK (
        auth.uid() = user_id
        AND public.homefix_user_has_role('provider')
      );
    CREATE POLICY "Users can update own profile"
      ON public.profiles
      FOR UPDATE TO authenticated
      USING (
        auth.uid() = id
      )
      WITH CHECK (
        auth.uid() = id
      );
  `);
  if (beforeBundle) {
    await beforeBundle(db);
  }
  const bundle = await readFile(
    new URL(
      "../supabase/migration-tools/homefix_admin_completion.sql",
      import.meta.url,
    ),
    "utf8",
  );
  await db.exec(bundle);
}

async function seedAccounts(db) {
  await db.query(
    `INSERT INTO auth.users (id, raw_user_meta_data) VALUES
      ($1::uuid, '{"account_type":"customer"}'::jsonb),
      ($2::uuid, '{"account_type":"customer"}'::jsonb),
      ($3::uuid, '{"account_type":"provider"}'::jsonb),
      ($4::uuid, '{"account_type":"provider"}'::jsonb)`,
    [customerId, secondCustomerId, providerId, secondProviderId],
  );
  await db.query(
    `INSERT INTO auth.users (id, raw_user_meta_data)
     VALUES ($1::uuid, '{"account_type":"admin"}'::jsonb)`,
    [adminId],
  );
  await db.query(
    `INSERT INTO public.user_roles (user_id, role) VALUES
      ($1::uuid, 'customer'),
      ($2::uuid, 'customer'),
      ($3::uuid, 'provider'),
      ($4::uuid, 'provider'),
      ($5::uuid, 'admin')
     ON CONFLICT (user_id) DO NOTHING`,
    [customerId, secondCustomerId, providerId, secondProviderId, adminId],
  );
  await db.query(
    `INSERT INTO public.profiles (id, full_name, phone) VALUES
      ($1::uuid, 'Customer One', '111'),
      ($2::uuid, 'Customer Two', '222')
     ON CONFLICT (id) DO UPDATE
     SET full_name = EXCLUDED.full_name,
         phone = EXCLUDED.phone`,
    [customerId, secondCustomerId],
  );
  await db.query(
    `INSERT INTO public.provider_profiles (
      user_id, full_name, business_name, phone, location, category_ids,
      years_experience, biography, service_areas, availability, working_hours,
      profile_image_url, is_published
    ) VALUES
      ($1::uuid, 'Provider One', 'One Services', '333', 'North', ARRAY['plumber'],
       4, 'Experienced repair professional', ARRAY['North'], 'Available', 'Weekdays',
       NULL, true),
      ($2::uuid, 'Provider Two', 'Two Services', '444', 'South', ARRAY['electrician'],
       3, 'Experienced home professional', ARRAY['South'], 'Available', 'Weekdays',
       NULL, false)
     ON CONFLICT (user_id) DO UPDATE
     SET full_name = EXCLUDED.full_name,
         business_name = EXCLUDED.business_name,
         phone = EXCLUDED.phone,
         location = EXCLUDED.location,
         category_ids = EXCLUDED.category_ids,
         years_experience = EXCLUDED.years_experience,
         biography = EXCLUDED.biography,
         service_areas = EXCLUDED.service_areas,
         availability = EXCLUDED.availability,
         working_hours = EXCLUDED.working_hours,
         profile_image_url = EXCLUDED.profile_image_url,
         is_published = EXCLUDED.is_published`,
    [providerId, secondProviderId],
  );
  await db.query(
    `INSERT INTO public.provider_verification_requests (
      provider_user_id, document_type, storage_file_path, status,
      reviewed_at, reviewer_user_id
    ) VALUES
      ($1::uuid, 'Driver''s Licence', $2, 'approved', now(), $3::uuid),
      ($4::uuid, 'Driver''s Licence', $5, 'approved', now(), $3::uuid)`,
    [
      providerId,
      `${providerId}/approved.pdf`,
      adminId,
      secondProviderId,
      `${secondProviderId}/approved.pdf`,
    ],
  );
}

async function createBooking(db, customer, request, provider = providerId) {
  const { rows } = await db.query(
    `SELECT id, customer_id, provider_id, category_id, description, status
     FROM public.create_customer_booking(
       $1::uuid, 'plumber', $2, NULL, '1 Main Street, North',
       CURRENT_DATE + 1, '09:00'::time, $3::uuid
     )`,
    [provider, description, request],
  );
  assert.equal(rows.length, 1);
  assert.equal(rows[0].customer_id, customer);
  return rows[0];
}

test("booking migrations apply and enforce isolated booking access and transitions", async (t) => {
  const db = new PGlite();
  t.after(() => db.close());

  await executeMigrations(db);
  await seedAccounts(db);

  const firstBooking = await asRole(db, "authenticated", customerId, () =>
    createBooking(db, customerId, requestId),
  );
  assert.equal(firstBooking.status, "pending");

  const retry = await asRole(db, "authenticated", customerId, () =>
    createBooking(db, customerId, requestId),
  );
  assert.equal(retry.id, firstBooking.id, "same request must return same booking");

  await assert.rejects(
    asRole(db, "authenticated", customerId, () =>
      db.query(
        `SELECT * FROM public.create_customer_booking(
          $1::uuid, 'plumber', 'Different valid description', NULL,
          '1 Main Street, North', CURRENT_DATE + 1, '09:00'::time, $2::uuid
        )`,
        [providerId, requestId],
      ),
    ),
    /already used for different details/,
  );

  const secondBooking = await asRole(db, "authenticated", secondCustomerId, () =>
    createBooking(db, secondCustomerId, secondRequestId),
  );

  await assert.rejects(
    asRole(db, "authenticated", customerId, () =>
      db.query(
        `SELECT * FROM public.create_customer_booking(
          $1::uuid, 'plumber', $2, NULL, '1 Main Street, North',
          CURRENT_DATE + 1, '09:00'::time, $3::uuid
        )`,
        [secondProviderId, description, "40000000-0000-4000-8000-000000000003"],
      ),
    ),
    /not available for bookings/,
  );
  await assert.rejects(
    asRole(db, "authenticated", customerId, () =>
      db.query(
        `SELECT * FROM public.create_customer_booking(
          $1::uuid, 'electrical', $2, NULL, '1 Main Street, North',
          CURRENT_DATE + 1, '09:00'::time, '40000000-0000-4000-8000-000000000004'
        )`,
        [providerId, description],
      ),
    ),
    /does not offer this category/,
  );
  await asRole(db, "authenticated", providerId, () =>
    db.query(
      `UPDATE public.provider_profiles
       SET category_ids = array_append(category_ids, 'missing-category')
       WHERE user_id = $1::uuid`,
      [providerId],
    ),
  );
  await assert.rejects(
    asRole(db, "authenticated", customerId, () =>
      db.query(
        `SELECT * FROM public.create_customer_booking(
          $1::uuid, 'missing-category', $2, NULL, '1 Main Street, North',
          CURRENT_DATE + 1, '09:00'::time, $3::uuid
        )`,
        [providerId, description, "40000000-0000-4000-8000-000000000003"],
      ),
    ),
    /category does not exist/,
  );

  const customerRows = await asRole(db, "authenticated", customerId, async () => {
    const { rows } = await db.query(
      "SELECT id FROM public.bookings",
    );
    return rows;
  });
  assert.deepEqual(customerRows.map((row) => row.id), [firstBooking.id]);

  const providerTableRows = await asRole(
    db,
    "authenticated",
    providerId,
    async () => {
      const { rows } = await db.query("SELECT id FROM public.bookings");
      return rows;
    },
  );
  assert.equal(providerTableRows.length, 2);

  const unrelatedProviderTableRows = await asRole(
    db,
    "authenticated",
    secondProviderId,
    async () => {
      const { rows } = await db.query("SELECT id FROM public.bookings");
      return rows;
    },
  );
  assert.deepEqual(unrelatedProviderTableRows, []);

  const providerRows = await asRole(
    db,
    "authenticated",
    providerId,
    async () => {
      const { rows } = await db.query(
        "SELECT id, customer_name FROM public.get_provider_bookings()",
      );
      return rows;
    },
  );
  assert.equal(providerRows.length, 2);
  assert.ok(providerRows.every((row) => row.customer_name.startsWith("Customer")));

  const unrelatedProviderRows = await asRole(
    db,
    "authenticated",
    secondProviderId,
    async () => {
      const { rows } = await db.query("SELECT * FROM public.get_provider_bookings()");
      return rows;
    },
  );
  assert.deepEqual(unrelatedProviderRows, []);

  const adminRows = await asRole(db, "authenticated", adminId, async () => {
    const { rows } = await db.query("SELECT id FROM public.bookings");
    return rows;
  });
  assert.equal(adminRows.length, 2);

  await assert.rejects(
    asRole(db, "authenticated", customerId, () =>
      db.query(
        "SELECT * FROM public.update_booking_status($1::uuid, 'accepted')",
        [firstBooking.id],
      ),
    ),
    /not allowed/,
  );
  await assert.rejects(
    asRole(db, "authenticated", secondProviderId, () =>
      db.query(
        "SELECT * FROM public.update_booking_status($1::uuid, 'accepted')",
        [firstBooking.id],
      ),
    ),
    /not allowed/,
  );

  const accepted = await asRole(db, "authenticated", providerId, async () => {
    const { rows } = await db.query(
      "SELECT id, status FROM public.update_booking_status($1::uuid, 'accepted')",
      [firstBooking.id],
    );
    return rows[0];
  });
  assert.equal(accepted.status, "accepted");

  await asRole(db, "authenticated", providerId, async () => {
    await db.query(
      "SELECT * FROM public.update_booking_status($1::uuid, 'in_progress')",
      [firstBooking.id],
    );
    await db.query(
      "SELECT * FROM public.update_booking_status($1::uuid, 'completed')",
      [firstBooking.id],
    );
  });

  const cancelled = await asRole(
    db,
    "authenticated",
    secondCustomerId,
    async () => {
      const { rows } = await db.query(
        "SELECT id, status FROM public.update_booking_status($1::uuid, 'cancelled')",
        [secondBooking.id],
      );
      return rows[0];
    },
  );
  assert.equal(cancelled.status, "cancelled");

  const privileges = await db.query(`
    SELECT
      has_table_privilege('anon', 'public.provider_profiles', 'INSERT')
        OR has_any_column_privilege('anon', 'public.provider_profiles', 'INSERT')
        AS anon_profile_insert,
      has_table_privilege('authenticated', 'public.user_roles', 'UPDATE')
        OR has_any_column_privilege('authenticated', 'public.user_roles', 'UPDATE')
        AS authenticated_role_update,
      has_column_privilege(
        'authenticated', 'public.provider_profiles', 'is_published', 'UPDATE'
      ) AS provider_can_publish,
      has_column_privilege(
        'authenticated', 'public.provider_profiles', 'profile_image_url', 'UPDATE'
      ) AS provider_can_save_profile_image,
      has_table_privilege('service_role', 'public.bookings', 'SELECT')
        AS service_role_can_read_bookings,
      EXISTS (
        SELECT 1
        FROM pg_publication_tables
        WHERE pubname = 'supabase_realtime'
          AND schemaname = 'public'
          AND tablename = 'bookings'
      ) AS bookings_are_realtime_published
  `);
  assert.deepEqual(privileges.rows[0], {
    anon_profile_insert: false,
    authenticated_role_update: false,
    provider_can_publish: false,
    provider_can_save_profile_image: true,
    service_role_can_read_bookings: false,
    bookings_are_realtime_published: true,
  });

  const missingRealtimeTables = await db.query(`
    SELECT required.tablename
    FROM unnest(ARRAY[
      'bookings',
      'conversation_messages',
      'conversations',
      'customer_complaints',
      'customer_provider_favorites',
      'notifications',
      'profiles',
      'provider_portfolio_media',
      'provider_portfolio_projects',
      'provider_profiles',
      'provider_reviews',
      'provider_services',
      'provider_verification_requests',
      'service_categories',
      'user_roles'
    ]::text[]) AS required(tablename)
    WHERE NOT EXISTS (
      SELECT 1
      FROM pg_publication_tables
      WHERE pubname = 'supabase_realtime'
        AND schemaname = 'public'
        AND tablename = required.tablename
    )
    ORDER BY required.tablename
  `);
  assert.deepEqual(missingRealtimeTables.rows, []);

  await assert.rejects(
    asRole(db, "authenticated", customerId, () =>
      db.query(
        `INSERT INTO public.bookings (
          customer_id, provider_id, category_id, description, service_address,
          preferred_date, preferred_time
        ) VALUES (
          $1::uuid, $2::uuid, 'plumber', $3, '1 Main Street, North',
          CURRENT_DATE + 1, '09:00'::time
        )`,
        [customerId, providerId, description],
      ),
    ),
    /permission denied/,
  );
  await assert.rejects(
    asRole(db, "authenticated", customerId, () =>
      db.query("UPDATE public.bookings SET status = 'accepted'"),
    ),
    /permission denied/,
  );

  await asRole(db, "anon", null, async () => {
    await assert.rejects(
      db.query("SELECT * FROM public.bookings"),
      /permission denied/,
    );
    await assert.rejects(
      db.query(
        `SELECT * FROM public.create_customer_booking(
          $1::uuid, 'plumber', $2, NULL, '1 Main Street, North',
          CURRENT_DATE + 1, '09:00'::time, $3::uuid
        )`,
        [providerId, description, requestId],
      ),
      /permission denied/,
    );
  });
});

test("existing address and verification workflows remain usable", async (t) => {
  const db = new PGlite();
  t.after(() => db.close());
  await executeMigrations(db);
  await seedAccounts(db);

  const address = await asRole(db, "authenticated", customerId, async () => {
    const { rows } = await db.query(
      `INSERT INTO public.customer_addresses (customer_id, label, address)
       VALUES ($1::uuid, 'Home', '1 Main Street, North')
       RETURNING id, is_default`,
      [customerId],
    );
    await db.query("SELECT public.set_customer_default_address($1::uuid)", [
      rows[0].id,
    ]);
    const result = await db.query(
      "SELECT is_default FROM public.customer_addresses WHERE id = $1::uuid",
      [rows[0].id],
    );
    return result.rows[0];
  });
  assert.equal(address.is_default, true);

  await asRole(
    db,
    "authenticated",
    secondProviderId,
    async () => {
      await db.query(
        `INSERT INTO public.provider_verification_requests (
          provider_user_id, document_type, storage_file_path
        ) VALUES ($1::uuid, 'Driver''s Licence', $2)`,
        [secondProviderId, `${secondProviderId}/resubmission.pdf`],
      );
    },
  );
  const { rows: insertedVerification } = await db.query(
    `SELECT id FROM public.provider_verification_requests
     WHERE storage_file_path = $1`,
    [`${secondProviderId}/resubmission.pdf`],
  );
  assert.equal(insertedVerification.length, 1);
  const insertedVerificationId = insertedVerification[0].id;

  await db.query(
    "UPDATE public.provider_profiles SET is_published = true WHERE user_id = $1::uuid",
    [secondProviderId],
  );
  await assert.rejects(
    asRole(db, "authenticated", customerId, () =>
      createBooking(
        db,
        customerId,
        "40000000-0000-4000-8000-000000000005",
        secondProviderId,
      ),
    ),
    /not approved for bookings/,
  );
  await db.query(
    "UPDATE public.provider_profiles SET is_published = false WHERE user_id = $1::uuid",
    [secondProviderId],
  );

  const result = await asRole(db, "authenticated", adminId, async () => {
    const { rows } = await db.query(
      `SELECT status FROM public.admin_decide_provider_verification(
        $1::uuid, 'approved', 'Reviewed in isolated test'
      )`,
      [insertedVerificationId],
    );
    return rows[0].status;
  });
  assert.equal(result, "approved");

  const published = await db.query(
    "SELECT is_published FROM public.provider_profiles WHERE user_id = $1::uuid",
    [secondProviderId],
  );
  assert.equal(published.rows[0].is_published, false);
});

test("messaging, notification, portfolio, and publication RPCs enforce participant roles", async (t) => {
  const db = new PGlite();
  t.after(() => db.close());
  await executeMigrations(db);
  await seedAccounts(db);

  const booking = await asRole(db, "authenticated", customerId, () =>
    createBooking(
      db,
      customerId,
      "40000000-0000-4000-8000-000000000011",
    ),
  );
  const conversationId = await asRole(
    db,
    "authenticated",
    customerId,
    async () => {
      const { rows } = await db.query(
        `SELECT public.create_customer_conversation(
          $1::uuid, $2::uuid
        ) AS id`,
        [providerId, booking.id],
      );
      return rows[0].id;
    },
  );
  await asRole(db, "authenticated", customerId, async () => {
    await db.query(
      "SELECT public.send_conversation_message($1::uuid, $2)",
      [conversationId, "Please message me about the repair"],
    );
  });

  const providerConversations = await asRole(
    db,
    "authenticated",
    providerId,
    async () => {
      const { rows } = await db.query("SELECT * FROM public.list_my_conversations()");
      assert.equal(rows.length, 1);
      assert.equal(rows[0].unread_count, 1);
      const { rows: providerNotifications } = await db.query(
        "SELECT notification_type FROM public.notifications",
      );
      assert.ok(
        providerNotifications.some(
          (row) => row.notification_type === "booking_created",
        ),
      );
      assert.ok(
        providerNotifications.some(
          (row) => row.notification_type === "new_message",
        ),
      );
      await db.query(
        "SELECT public.mark_conversation_read($1::uuid)",
        [conversationId],
      );
      return rows;
    },
  );
  assert.equal(providerConversations[0].peer_name, "Customer One");

  await asRole(db, "authenticated", secondProviderId, async () => {
    assert.deepEqual(
      (await db.query("SELECT id FROM public.conversations")).rows,
      [],
    );
    await assert.rejects(
      db.query(
        "SELECT public.send_conversation_message($1::uuid, 'intrusion')",
        [conversationId],
      ),
      /not found for this account/,
    );
  });
  await assert.rejects(
    asRole(db, "authenticated", providerId, () =>
      db.query(
        `INSERT INTO public.conversations (customer_id, provider_id)
         VALUES ($1::uuid, $2::uuid)`,
        [secondCustomerId, providerId],
      ),
    ),
    /permission denied/,
  );
  const adminMessageRows = await asRole(db, "authenticated", adminId, async () => {
    const { rows } = await db.query(
      "SELECT id FROM public.conversation_messages",
    );
    return rows;
  });
  assert.deepEqual(adminMessageRows, []);

  const unreadAfterRead = await asRole(
    db,
    "authenticated",
    providerId,
    async () => {
      const { rows } = await db.query(
        "SELECT count(*) AS count FROM public.conversation_messages WHERE conversation_id = $1::uuid AND read_at IS NULL",
        [conversationId],
      );
      return rows[0].count;
    },
  );
  assert.equal(unreadAfterRead, 0);

  await asRole(db, "authenticated", providerId, async () => {
    await db.query(
      `SELECT public.save_provider_portfolio_project(
        NULL, 'Kitchen repair', 'plumber',
        'Completed a careful kitchen plumbing repair.',
        $1::jsonb
      )`,
      [
        JSON.stringify([
          {
            storage_path: `${providerId}/portfolio/project.jpg`,
            media_type: "image",
            sort_order: 0,
          },
        ]),
      ],
    );
  });

  await assert.rejects(
    asRole(db, "authenticated", secondProviderId, () =>
      db.query(
        `SELECT public.save_provider_portfolio_project(
          NULL, 'Kitchen repair', 'plumber',
          'Completed a careful kitchen plumbing repair.',
          $1::jsonb
        )`,
        [
          JSON.stringify([
            {
              storage_path: `${providerId}/portfolio/forged.jpg`,
              media_type: "image",
              sort_order: 0,
            },
          ]),
        ],
      ),
    ),
    /invalid|provider account/i,
  );

  const publication = await asRole(db, "authenticated", adminId, async () => {
    const { rows } = await db.query(
      "SELECT public.admin_set_provider_publication($1::uuid, true) AS published",
      [secondProviderId],
    );
    return rows[0].published;
  });
  assert.equal(publication, true);
  const verificationStatus = await db.query(
    "SELECT status FROM public.provider_verification_requests WHERE provider_user_id = $1::uuid",
    [secondProviderId],
  );
  assert.equal(verificationStatus.rows[0].status, "approved");

  await asRole(db, "authenticated", adminId, async () => {
    await db.query(
      "SELECT public.admin_set_provider_publication($1::uuid, false)",
      [secondProviderId],
    );
  });
  await asRole(db, "authenticated", secondProviderId, async () => {
    await db.query(
      `INSERT INTO public.provider_verification_requests (
        provider_user_id, document_type, storage_file_path
      ) VALUES ($1::uuid, 'Driver''s Licence', $2)`,
      [secondProviderId, `${secondProviderId}/new-pending.pdf`],
    );
  });
  await assert.rejects(
    asRole(db, "authenticated", adminId, () =>
      db.query(
        "SELECT public.admin_set_provider_publication($1::uuid, true)",
        [secondProviderId],
      ),
    ),
    /latest verification request must be approved/,
  );

  await assert.rejects(
    asRole(db, "authenticated", customerId, () =>
      db.query(
        "SELECT public.admin_set_provider_publication($1::uuid, false)",
        [secondProviderId],
      ),
    ),
    /Only authenticated admins/,
  );
  await asRole(db, "authenticated", adminId, async () => {
    const { rows } = await db.query(
      "SELECT * FROM public.get_admin_dashboard_overview()",
    );
    assert.equal(rows[0].customer_count, 2);
    assert.equal(rows[0].provider_count, 2);
    assert.equal(rows[0].booking_count, 1);
    assert.equal(rows[0].conversation_count, 1);
  });

  await asRole(db, "anon", null, async () => {
    await assert.rejects(
      db.query("SELECT * FROM public.notifications"),
      /permission denied/,
    );
    await assert.rejects(
      db.query("SELECT public.list_my_conversations()"),
      /permission denied/,
    );
  });
});

test("message image attachments require an authorized conversation participant", async (t) => {
  const db = new PGlite();
  t.after(() => db.close());
  await executeMigrations(db);
  await seedAccounts(db);
  await db.exec(
    `GRANT USAGE ON SCHEMA storage TO anon, authenticated;
     GRANT SELECT, INSERT, UPDATE, DELETE
       ON storage.objects TO anon, authenticated`,
  );

  const conversationId = await asRole(
    db,
    "authenticated",
    customerId,
    async () => {
      const { rows } = await db.query(
        "SELECT public.create_customer_conversation($1::uuid, NULL) AS id",
        [providerId],
      );
      return rows[0].id;
    },
  );
  const attachmentPath =
    `${customerId}/${conversationId}/repair-photo.jpg`;
  const orphanAttachmentPath =
    `${customerId}/${conversationId}/unsent-photo.png`;

  await asRole(db, "authenticated", customerId, async () => {
    await db.query(
      `INSERT INTO storage.objects (bucket_id, name)
       VALUES
         ('homefix-message-media', $1),
         ('homefix-message-media', $2)`,
      [attachmentPath, orphanAttachmentPath],
    );
    const { rows } = await db.query(
      `SELECT (public.send_conversation_message_with_attachment(
        $1::uuid, '', $2
      )).body AS body`,
      [conversationId, attachmentPath],
    );
    assert.equal(rows[0].body, "Image attachment");
  });

  const storedMessage = await asRole(
    db,
    "authenticated",
    providerId,
    async () => {
      const { rows } = await db.query(
        `SELECT attachment_path
         FROM public.conversation_messages
         WHERE conversation_id = $1::uuid`,
        [conversationId],
      );
      assert.deepEqual(
        (await db.query(
          `SELECT name
           FROM storage.objects
           WHERE bucket_id = 'homefix-message-media'
             AND name = $1`,
          [attachmentPath],
        )).rows,
        [{ name: attachmentPath }],
      );
      return rows[0];
    },
  );
  assert.equal(storedMessage.attachment_path, attachmentPath);

  const customerAttachment = await asRole(
    db,
    "authenticated",
    customerId,
    () =>
      db.query(
        `SELECT name FROM storage.objects
         WHERE bucket_id = 'homefix-message-media'
           AND name = $1`,
        [attachmentPath],
      ),
  );
  assert.deepEqual(customerAttachment.rows, [{ name: attachmentPath }]);

  await db.exec(`
    INSERT INTO storage.buckets (id, name, public)
    VALUES ('test-unrelated-media', 'test-unrelated-media', false);
    INSERT INTO storage.objects (bucket_id, name)
    VALUES ('test-unrelated-media', 'unrelated.jpg');

    CREATE POLICY test_broad_message_media_anon
      ON storage.objects
      FOR ALL
      TO anon
      USING (bucket_id = 'homefix-message-media')
      WITH CHECK (bucket_id = 'homefix-message-media');
    CREATE POLICY test_broad_unrelated_media_anon
      ON storage.objects
      FOR SELECT
      TO anon
      USING (bucket_id = 'test-unrelated-media');
  `);

  await db.exec(`
    CREATE POLICY test_broad_message_media_read
      ON storage.objects FOR SELECT TO authenticated
      USING (bucket_id = 'homefix-message-media');
    CREATE POLICY test_broad_message_media_insert
      ON storage.objects FOR INSERT TO authenticated
      WITH CHECK (bucket_id = 'homefix-message-media');
    CREATE POLICY test_broad_message_media_update
      ON storage.objects FOR UPDATE TO authenticated
      USING (bucket_id = 'homefix-message-media')
      WITH CHECK (bucket_id = 'homefix-message-media');
    CREATE POLICY test_broad_message_media_delete
      ON storage.objects FOR DELETE TO authenticated
      USING (bucket_id = 'homefix-message-media');
  `);

  await asRole(db, "authenticated", secondCustomerId, async () => {
    assert.deepEqual(
      (await db.query(
        `SELECT name FROM storage.objects
         WHERE bucket_id = 'homefix-message-media'`,
      )).rows,
      [],
    );
    await assert.rejects(
      db.query(
        `INSERT INTO storage.objects (bucket_id, name)
         VALUES ('homefix-message-media', $1)`,
        [`${secondCustomerId}/${conversationId}/forged.png`],
      ),
      /row-level security policy/,
    );
    assert.deepEqual(
      (await db.query(
        `UPDATE storage.objects
         SET name = 'forged-update.jpg'
         WHERE bucket_id = 'homefix-message-media'
         RETURNING id`,
      )).rows,
      [],
    );
    assert.deepEqual(
      (await db.query(
        `DELETE FROM storage.objects
         WHERE bucket_id = 'homefix-message-media'
         RETURNING id`,
      )).rows,
      [],
    );
    await assert.rejects(
      db.query(
        `SELECT public.send_conversation_message_with_attachment(
          $1::uuid, 'forged', $2
        )`,
        [conversationId, attachmentPath],
      ),
      /not found for this account/,
    );
  });

  await asRole(db, "anon", null, async () => {
    assert.deepEqual(
      (await db.query(
        `SELECT name FROM storage.objects
         WHERE bucket_id = 'homefix-message-media'`,
      )).rows,
      [],
    );
    await assert.rejects(
      db.query(
        `INSERT INTO storage.objects (bucket_id, name)
         VALUES ('homefix-message-media', $1)`,
        [`anonymous/${conversationId}/forged.png`],
      ),
      /row-level security policy/i,
    );
    assert.deepEqual(
      (await db.query(
        `DELETE FROM storage.objects
         WHERE bucket_id = 'homefix-message-media'
         RETURNING id`,
      )).rows,
      [],
    );
    assert.deepEqual(
      (await db.query(
        `SELECT name FROM storage.objects
         WHERE bucket_id = 'test-unrelated-media'`,
      )).rows,
      [{ name: "unrelated.jpg" }],
    );
  });

  await asRole(db, "authenticated", customerId, async () => {
    assert.deepEqual(
      (await db.query(
        `DELETE FROM storage.objects
         WHERE bucket_id = 'homefix-message-media'
           AND name = $1
         RETURNING id`,
        [attachmentPath],
      )).rows,
      [],
    );
    assert.equal(
      (await db.query(
        `DELETE FROM storage.objects
         WHERE bucket_id = 'homefix-message-media'
           AND name = $1
         RETURNING id`,
        [orphanAttachmentPath],
      )).rows.length,
      1,
    );
  });

  const unchangedStorageObject = await asRole(
    db,
    "authenticated",
    providerId,
    async () => {
      const { rows } = await db.query(
        `SELECT name FROM storage.objects
         WHERE bucket_id = 'homefix-message-media'`,
      );
      return rows[0];
    },
  );
  assert.deepEqual(unchangedStorageObject, { name: attachmentPath });

  const unsafePolicies = await db.query(`
    SELECT policyname, cmd
    FROM pg_policies
    WHERE schemaname = 'storage'
      AND tablename = 'objects'
      AND policyname IN (
        'conversation_message_media_update_scope',
        'conversation_message_media_delete_scope'
      )
      AND permissive = 'PERMISSIVE'
  `);
  assert.deepEqual(unsafePolicies.rows, []);
});

test("admin completion bundle enforces settings and audits metadata-only actions", async (t) => {
  const db = new PGlite();
  t.after(() => db.close());
  await executeAdminCompletionBundle(db);
  await seedAccounts(db);
  await db.query(
    "UPDATE public.user_roles SET role = 'admin' WHERE user_id = $1::uuid",
    [adminId],
  );

  const initialSettings = await asRole(
    db,
    "authenticated",
    adminId,
    () => db.query("SELECT public.get_admin_marketplace_settings() AS settings"),
  );
  assert.equal(initialSettings.rows[0].settings.bookings_enabled, true);
  assert.equal(initialSettings.rows[0].settings.notifications_enabled, true);

  await asRole(db, "authenticated", adminId, () =>
    db.query("SELECT public.admin_update_marketplace_settings(false, true)"),
  );
  await assert.rejects(
    asRole(db, "authenticated", customerId, () =>
      createBooking(db, customerId, "40000000-0000-4000-8000-000000000011"),
    ),
    /temporarily disabled/,
  );

  await asRole(db, "authenticated", adminId, () =>
    db.query("SELECT public.admin_update_marketplace_settings(true, false)"),
  );
  const suppressedNotification = await db.query(
    `INSERT INTO public.notifications (user_id, notification_type, title, body)
     VALUES ($1::uuid, 'new_message', 'New message', 'A new message arrived.')
     RETURNING id`,
    [customerId],
  );
  assert.deepEqual(suppressedNotification.rows, []);

  const conversationId = await asRole(
    db,
    "authenticated",
    customerId,
    async () => {
      const { rows } = await db.query(
        "SELECT public.create_customer_conversation($1::uuid, NULL) AS id",
        [providerId],
      );
      return rows[0].id;
    },
  );
  await asRole(db, "authenticated", adminId, () =>
    db.query(
      "SELECT public.admin_set_conversation_status($1::uuid, 'resolved')",
      [conversationId],
    ),
  );
  const { rows: conversationRows } = await asRole(
    db,
    "authenticated",
    adminId,
    () =>
      db.query(
        "SELECT admin_status FROM public.conversations WHERE id = $1::uuid",
        [conversationId],
      ),
  );
  assert.deepEqual(conversationRows, [{ admin_status: "resolved" }]);

  const { rows: metricsRows } = await asRole(
    db,
    "authenticated",
    adminId,
    () => db.query("SELECT public.get_admin_dashboard_metrics() AS metrics"),
  );
  assert.equal(metricsRows[0].metrics.customer_count, 2);
  assert.equal(metricsRows[0].metrics.provider_count, 2);
  assert.equal(metricsRows[0].metrics.conversation_count, 1);
  assert.equal(metricsRows[0].metrics.booking_count, 0);

  const { rows: auditRows } = await db.query(`
    SELECT action, entity_type, before_state, after_state
    FROM public.homefix_admin_activity_audit
    ORDER BY id
  `);
  assert.equal(
    auditRows.filter((row) => row.entity_type === "conversation").length,
    1,
  );
  assert.ok(
    auditRows.every(
      (row) => !JSON.stringify(row).includes("A new message arrived."),
    ),
  );
});

test("admin completion bundle rejects a profile update policy with OR ownership", async (t) => {
  const db = new PGlite();
  t.after(() => db.close());

  await assert.rejects(
    executeAdminCompletionBundle(db, (migrationDb) =>
      migrationDb.exec(`
        ALTER POLICY "Users can update own profile"
          ON public.profiles
          USING (auth.uid() = id OR true);
      `),
    ),
    /does not enforce row ownership/,
  );
});

test("marketplace catalog, pricing, feedback, and analytics enforce roles", async (t) => {
  const db = new PGlite();
  t.after(() => db.close());
  await executeMigrations(db);
  await seedAccounts(db);

  const completedBooking = await asRole(db, "authenticated", customerId, () =>
    createBooking(db, customerId, requestId),
  );
  await asRole(db, "authenticated", providerId, async () => {
    await db.query(
      "SELECT * FROM public.update_booking_status($1::uuid, 'accepted')",
      [completedBooking.id],
    );
    await db.query(
      "SELECT * FROM public.update_booking_status($1::uuid, 'in_progress')",
      [completedBooking.id],
    );
    await db.query(
      "SELECT * FROM public.update_booking_status($1::uuid, 'completed')",
      [completedBooking.id],
    );
  });

  const serviceId = await asRole(db, "authenticated", providerId, async () => {
    const { rows } = await db.query(
      `SELECT public.save_my_provider_service(
        'plumber', 'Leaking tap repairs', 2500, 'NGN'
      ) AS id`,
    );
    return rows[0].id;
  });
  assert.ok(serviceId);
  await asRole(db, "authenticated", providerId, () =>
    db.query(
      `UPDATE public.provider_profiles
       SET category_ids = ARRAY['electrician']
       WHERE user_id = $1::uuid`,
      [providerId],
    ),
  );
  const staleServices = await asRole(
    db,
    "authenticated",
    providerId,
    async () => {
      const { rows } = await db.query(
        "SELECT id FROM public.provider_services WHERE provider_id = $1::uuid",
        [providerId],
      );
      return rows;
    },
  );
  assert.deepEqual(staleServices.map((row) => row.id), [serviceId]);
  const hiddenStaleServices = await asRole(
    db,
    "authenticated",
    customerId,
    async () => {
      const { rows } = await db.query(
        "SELECT id FROM public.provider_services WHERE provider_id = $1::uuid",
        [providerId],
      );
      return rows;
    },
  );
  assert.deepEqual(hiddenStaleServices, []);
  await asRole(db, "authenticated", providerId, () =>
    db.query(
      `UPDATE public.provider_profiles
       SET category_ids = ARRAY['plumber']
       WHERE user_id = $1::uuid`,
      [providerId],
    ),
  );
  const visibleSelectedServices = await asRole(
    db,
    "authenticated",
    customerId,
    async () => {
      const { rows } = await db.query(
        "SELECT id FROM public.provider_services WHERE provider_id = $1::uuid",
        [providerId],
      );
      return rows;
    },
  );
  assert.deepEqual(visibleSelectedServices.map((row) => row.id), [serviceId]);

  await assert.rejects(
    asRole(db, "authenticated", secondProviderId, () =>
      db.query(
        `SELECT public.save_my_provider_service(
          'plumber', 'Not this provider category', 100, 'KES'
        )`,
      ),
    ),
    /invalid/,
  );
  await assert.rejects(
    asRole(db, "authenticated", customerId, () =>
      db.query(
        `INSERT INTO public.provider_services (
          provider_id, category_id, price_amount
        ) VALUES ($1::uuid, 'plumber', 10)`,
        [providerId],
      ),
    ),
    /permission denied/,
  );

  const reviewId = await asRole(db, "authenticated", customerId, async () => {
    const { rows } = await db.query(
      `SELECT public.create_customer_provider_review(
        $1::uuid, 5::smallint, 'Excellent and tidy work.'
      ) AS id`,
      [completedBooking.id],
    );
    return rows[0].id;
  });
  await assert.rejects(
    asRole(db, "authenticated", secondCustomerId, () =>
      db.query(
        `SELECT public.create_customer_provider_review(
          $1::uuid, 5::smallint, 'Not my booking.'
        )`,
        [completedBooking.id],
      ),
    ),
    /Only the customer/,
  );

  const complaintBooking = await asRole(
    db,
    "authenticated",
    customerId,
    () => createBooking(db, customerId, secondRequestId),
  );
  await assert.rejects(
    asRole(db, "authenticated", customerId, () =>
      db.query(
        `SELECT public.create_customer_provider_review(
          $1::uuid, 5::smallint, 'The work is not complete.'
        )`,
        [complaintBooking.id],
      ),
    ),
    /Only the customer on a completed booking/,
  );
  const complaintId = await asRole(db, "authenticated", customerId, async () => {
    const { rows } = await db.query(
      `SELECT public.create_customer_complaint(
        $1::uuid, 'The scheduled arrival time was missed.'
      ) AS id`,
      [complaintBooking.id],
    );
    return rows[0].id;
  });
  const directComplaintRows = await asRole(
    db,
    "authenticated",
    secondCustomerId,
    async () => {
      const { rows } = await db.query("SELECT id FROM public.customer_complaints");
      return rows;
    },
  );
  assert.deepEqual(directComplaintRows, []);
  const unauthorizedComplaints = await asRole(
    db,
    "authenticated",
    secondCustomerId,
    async () => {
      const { rows } = await db.query(
        "SELECT * FROM public.get_my_customer_complaints()",
      );
      return rows;
    },
  );
  assert.deepEqual(unauthorizedComplaints, []);

  const ownComplaints = await asRole(db, "authenticated", customerId, async () => {
    const { rows } = await db.query(
      "SELECT * FROM public.get_my_customer_complaints()",
    );
    return rows;
  });
  assert.equal(ownComplaints.length, 1);
  assert.equal("admin_notes" in ownComplaints[0], false);

  const adminAnalytics = await asRole(db, "authenticated", adminId, async () => {
    await db.query(
      `SELECT public.admin_set_provider_review_visibility($1::uuid, false)`,
      [reviewId],
    );
    await db.query(
      `SELECT public.admin_update_customer_complaint(
        $1::uuid, 'under_review', 'Contacting the provider.'
      )`,
      [complaintId],
    );
    const category = await db.query(
      `SELECT public.admin_save_service_category(
        'new-category', 'New Category', 'A useful service category.', '✦'
      )`,
    );
    assert.equal(category.rows[0].admin_save_service_category, "new-category");
    await db.query(
      "SELECT public.admin_set_service_category_active('plumber', false)",
    );
    const { rows } = await db.query(
      `SELECT public.get_admin_marketplace_analytics() AS analytics`,
    );
    return rows[0].analytics;
  });
  await assert.rejects(
    asRole(db, "authenticated", customerId, () =>
      db.query(
        `SELECT * FROM public.create_customer_booking(
          $1::uuid, 'plumber', $2, NULL, '1 Main Street, North',
          CURRENT_DATE + 1, '09:00'::time, '40000000-0000-4000-8000-000000000004'::uuid
        )`,
        [providerId, description],
      ),
    ),
    /category is inactive/,
  );
  const hiddenInactiveService = await asRole(
    db,
    "authenticated",
    customerId,
    async () => {
      const { rows } = await db.query(
        "SELECT id FROM public.provider_services WHERE provider_id = $1::uuid",
        [providerId],
      );
      return rows;
    },
  );
  assert.deepEqual(hiddenInactiveService, []);
  assert.equal(adminAnalytics.completed_booking_count, 1);
  assert.equal(adminAnalytics.visible_review_count, 0);
  assert.deepEqual(adminAnalytics.complaint_status_counts, { under_review: 1 });
  const savedProvider = await asRole(db, "authenticated", customerId, async () => {
    const { rows } = await db.query(
      "SELECT public.set_my_provider_favorite($1::uuid, true) AS saved",
      [providerId],
    );
    return rows[0].saved;
  });
  assert.equal(savedProvider, true);
  await assert.rejects(
    asRole(db, "authenticated", customerId, () =>
      db.query(
        "SELECT public.set_my_provider_favorite($1::uuid, true)",
        [secondProviderId],
      ),
    ),
    /Only published providers may be saved/,
  );
  const otherCustomerFavorites = await asRole(
    db,
    "authenticated",
    secondCustomerId,
    async () => {
      const { rows } = await db.query(
        "SELECT provider_id FROM public.customer_provider_favorites",
      );
      return rows;
    },
  );
  assert.deepEqual(otherCustomerFavorites, []);
  await assert.rejects(
    asRole(db, "authenticated", customerId, () =>
      db.query("DELETE FROM public.customer_provider_favorites"),
    ),
    /permission denied/,
  );
  await asRole(db, "authenticated", customerId, () =>
    db.query(
      "SELECT public.set_my_provider_favorite($1::uuid, false)",
      [providerId],
    ),
  );
  const removedFavorite = await asRole(
    db,
    "authenticated",
    customerId,
    async () => {
      const { rows } = await db.query(
        "SELECT provider_id FROM public.customer_provider_favorites",
      );
      return rows;
    },
  );
  assert.deepEqual(removedFavorite, []);
  await assert.rejects(
    asRole(db, "authenticated", customerId, () =>
      db.query(
        `SELECT * FROM public.create_customer_booking(
          $1::uuid, 'plumber', $2, NULL, '1 Main Street, North',
          CURRENT_DATE + 1, '09:00'::time,
          '40000000-0000-4000-8000-000000000003'::uuid
        )`,
        [providerId, description],
      ),
    ),
    /category is inactive/,
  );

  const customerReviewRows = await asRole(
    db,
    "authenticated",
    secondCustomerId,
    async () => {
      const { rows } = await db.query(
        "SELECT id FROM public.provider_reviews",
      );
      return rows;
    },
  );
  assert.deepEqual(customerReviewRows, []);
  const providerReviewRows = await asRole(
    db,
    "authenticated",
    providerId,
    async () => {
      const { rows } = await db.query(
        "SELECT id FROM public.provider_reviews",
      );
      return rows;
    },
  );
  assert.deepEqual(providerReviewRows, []);
  const reviewAuthorRows = await asRole(
    db,
    "authenticated",
    customerId,
    async () => {
      const { rows } = await db.query(
        `SELECT id, rating, comment, is_visible
        FROM public.provider_reviews
        WHERE booking_id = $1::uuid`,
        [completedBooking.id],
      );
      return rows;
    },
  );
  assert.deepEqual(reviewAuthorRows, [
    {
      id: reviewId,
      rating: 5,
      comment: "Excellent and tidy work.",
      is_visible: false,
    },
  ]);

  await assert.rejects(
    asRole(db, "authenticated", customerId, () =>
      db.query(
        `SELECT public.admin_update_customer_complaint(
          $1::uuid, 'resolved', 'Unauthorized.'
        )`,
        [complaintId],
      ),
    ),
    /Only authenticated admins/,
  );
});

test("auth reconciliation provisions only explicit customer or provider roles", async (t) => {
  const db = new PGlite();
  t.after(() => db.close());

  const existingAdminId = "60000000-0000-4000-8000-000000000001";
  await executeMigrations(db, async (migrationDb) => {
    await migrationDb.query(
      `INSERT INTO auth.users (id, raw_user_meta_data)
       VALUES ($1::uuid, '{"account_type":"provider"}'::jsonb)`,
      [existingAdminId],
    );
    await migrationDb.query(
      `UPDATE public.user_roles
       SET role = 'admin'
       WHERE user_id = $1::uuid`,
      [existingAdminId],
    );
  });
  await db.query(
    `INSERT INTO auth.users (id, raw_user_meta_data) VALUES
      ($1::uuid, '{"account_type":"customer","full_name":"Customer","phone":"111"}'::jsonb),
      ($2::uuid, '{"account_type":"provider","full_name":"Provider","phone":"222"}'::jsonb),
      ($3::uuid, '{"account_type":"admin"}'::jsonb),
      ($4::uuid, '{}'::jsonb)`,
    [
      "50000000-0000-4000-8000-000000000001",
      "50000000-0000-4000-8000-000000000002",
      "50000000-0000-4000-8000-000000000003",
      "50000000-0000-4000-8000-000000000004",
    ],
  );

  const { rows } = await db.query(
    `SELECT user_id, role
     FROM public.user_roles
     WHERE user_id::text LIKE '50000000-%'
     ORDER BY user_id, role`,
  );
  assert.deepEqual(
    rows,
    [
      {
        user_id: "50000000-0000-4000-8000-000000000001",
        role: "customer",
      },
      {
        user_id: "50000000-0000-4000-8000-000000000002",
        role: "provider",
      },
    ],
  );
  const existingAdminRole = await db.query(
    "SELECT role FROM public.user_roles WHERE user_id = $1::uuid",
    [existingAdminId],
  );
  assert.deepEqual(
    existingAdminRole.rows,
    [{ role: "admin" }],
    "reconciliation must not overwrite an existing role",
  );
});

test("provider-permissions postflight failure rolls back every grant change", async (t) => {
  const db = new PGlite();
  t.after(() => db.close());
  const baseline = await readFile(
    new URL("./fixtures/bookings-baseline.sql", import.meta.url),
    "utf8",
  );
  await db.exec(baseline);
  for (const migrationName of migrationNames.slice(0, 3)) {
    const migration = await readFile(
      new URL(`../supabase/migrations/${migrationName}`, import.meta.url),
      "utf8",
    );
    await db.exec(migration);
  }

  await db.exec(
    "GRANT INSERT (is_published) ON public.provider_profiles TO PUBLIC",
  );
  const permissionsMigration = await readFile(
    new URL(
      "../supabase/migrations/20261122143200_provider_role_permissions_lockdown.sql",
      import.meta.url,
    ),
    "utf8",
  );
  await assert.rejects(
    db.exec(permissionsMigration),
    /anon still has effective write or truncate privileges/,
  );
  await db.exec("ROLLBACK");

  const { rows } = await db.query(`
    SELECT
      has_column_privilege(
        'authenticated', 'public.provider_profiles', 'user_id', 'INSERT'
      ) AS authenticated_user_id_insert,
      has_table_privilege(
        'anon', 'public.provider_profiles', 'INSERT'
      ) AS original_anon_table_insert
  `);
  assert.deepEqual(rows[0], {
    authenticated_user_id_insert: false,
    original_anon_table_insert: true,
  });
});

test("provider catalog migration accepts compatible policies and rejects conflicts", async (t) => {
  const db = new PGlite();
  t.after(() => db.close());
  const baseline = await readFile(
    new URL("./fixtures/bookings-baseline.sql", import.meta.url),
    "utf8",
  );
  await db.exec(baseline);

  const migration = await readFile(
    new URL(
      "../supabase/migrations/20261123120000_provider_catalog_only.sql",
      import.meta.url,
    ),
    "utf8",
  );
  await db.exec(migration);
  await db.exec(`
    DROP POLICY provider_services_read_published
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
            AND provider_services.category_id = ANY(profile.category_ids)
            AND category.is_active IS TRUE
        )
      );
    CREATE POLICY service_categories_read_admin
      ON public.service_categories FOR SELECT TO authenticated
      USING (public.homefix_user_has_role('admin'));
    CREATE POLICY provider_services_read_admin
      ON public.provider_services FOR SELECT TO authenticated
      USING (public.homefix_user_has_role('admin'))
  `);
  await db.exec(migration);

  const { rows } = await db.query(`
    SELECT c.relname AS table_name, c.relrowsecurity, p.polname
    FROM pg_class AS c
    JOIN pg_namespace AS n ON n.oid = c.relnamespace
    LEFT JOIN pg_policy AS p ON p.polrelid = c.oid
    WHERE n.nspname = 'public'
      AND c.relname IN ('service_categories', 'provider_services')
    ORDER BY c.relname, p.polname
  `);
  assert.ok(rows.every((row) => row.relrowsecurity));
  assert.ok(
    rows.some(
      (row) =>
        row.table_name === "provider_services" &&
        row.polname === "provider_services_insert_owner",
    ),
  );

  await db.exec(`
    CREATE POLICY service_categories_unrestricted_access
      ON public.service_categories FOR SELECT TO authenticated
      USING (true)
  `);
  await assert.rejects(
    db.exec(migration),
    /Existing provider catalog RLS policies are incompatible and were not changed:.*service_categories_unrestricted_access/,
  );
  await db.exec("ROLLBACK");
  const { rows: categoryPolicyRows } = await db.query(`
    SELECT polname
    FROM pg_policy
    WHERE polrelid = 'public.service_categories'::regclass
      AND polname = 'service_categories_unrestricted_access'
  `);
  assert.deepEqual(categoryPolicyRows, [
    { polname: "service_categories_unrestricted_access" },
  ]);
  await db.exec(`
    DROP POLICY service_categories_unrestricted_access
      ON public.service_categories
  `);

  await db.exec(`
    CREATE POLICY provider_services_unrestricted_access
      ON public.provider_services FOR ALL TO authenticated
      USING (true) WITH CHECK (true)
  `);
  await assert.rejects(
    db.exec(migration),
    /Existing provider catalog RLS policies are incompatible and were not changed:.*provider_services_unrestricted_access/,
  );
  await db.exec("ROLLBACK");

  const { rows: unexpectedPolicyRows } = await db.query(`
    SELECT polname
    FROM pg_policy
    WHERE polrelid = 'public.provider_services'::regclass
      AND polname = 'provider_services_unrestricted_access'
  `);
  assert.deepEqual(unexpectedPolicyRows, [
    { polname: "provider_services_unrestricted_access" },
  ]);

  await db.exec(`
    DROP POLICY provider_services_unrestricted_access
      ON public.provider_services;
    DROP POLICY provider_services_read_owner
      ON public.provider_services;
    CREATE POLICY provider_services_read_owner
      ON public.provider_services FOR SELECT TO authenticated
      USING (
        provider_id <> (SELECT auth.uid())
        AND public.homefix_user_has_role('provider')
      )
  `);
  await assert.rejects(
    db.exec(migration),
    /Existing provider catalog RLS policies are incompatible and were not changed:.*provider_services_read_owner/,
  );
  await db.exec("ROLLBACK");

  const { rows: conflictingPolicyRows } = await db.query(`
    SELECT pg_get_expr(polqual, polrelid) AS using_expr
    FROM pg_policy
    WHERE polrelid = 'public.provider_services'::regclass
      AND polname = 'provider_services_read_owner'
  `);
  assert.match(conflictingPolicyRows[0].using_expr, /provider_id <>/);
});

test("provider catalog migration preserves an incompatible existing schema", async (t) => {
  const db = new PGlite();
  t.after(() => db.close());
  const baseline = await readFile(
    new URL("./fixtures/bookings-baseline.sql", import.meta.url),
    "utf8",
  );
  await db.exec(baseline);
  await db.exec("CREATE TABLE public.service_categories (id integer)");

  const migration = await readFile(
    new URL(
      "../supabase/migrations/20261123120000_provider_catalog_only.sql",
      import.meta.url,
    ),
    "utf8",
  );
  await assert.rejects(
    db.exec(migration),
    /Existing public\.service_categories has an incompatible column layout/,
  );
  await db.exec("ROLLBACK");

  const { rows } = await db.query(`
    SELECT data_type
    FROM information_schema.columns
    WHERE table_schema = 'public'
      AND table_name = 'service_categories'
      AND column_name = 'id'
  `);
  assert.deepEqual(rows, [{ data_type: "integer" }]);
});

test("service bookings snapshot the selected provider price and enforce ownership", async (t) => {
  const db = new PGlite();
  t.after(() => db.close());

  await executeMigrations(db);
  await seedAccounts(db);
  const { rows: serviceRows } = await asRole(
    db,
    "authenticated",
    providerId,
    () =>
      db.query(
        `SELECT public.save_my_provider_service(
          'plumber', 'Emergency fixture repair', 12500, 'NGN'
        ) AS id`,
      ),
  );
  const { rows: otherServiceRows } = await asRole(
    db,
    "authenticated",
    secondProviderId,
    () =>
      db.query(
        `SELECT public.save_my_provider_service(
          'electrician', 'Electrical safety check', 18000, 'NGN'
        ) AS id`,
      ),
  );
  const serviceId = serviceRows[0].id;
  const otherProviderServiceId = otherServiceRows[0].id;

  const createServiceBooking = async (request, selectedService = serviceId) => {
    const { rows } = await db.query(
      `SELECT id, provider_service_id, quoted_price_amount,
              quoted_currency, status
       FROM public.create_customer_booking_with_service(
         $1::uuid, $2::uuid, 'plumber', $3, NULL,
         '1 Main Street, North', CURRENT_DATE + 1, '09:00'::time, $4::uuid
       )`,
      [providerId, selectedService, description, request],
    );
    assert.equal(rows.length, 1);
    return rows[0];
  };

  const booking = await asRole(db, "authenticated", customerId, () =>
    createServiceBooking(requestId),
  );
  assert.equal(booking.provider_service_id, serviceId);
  assert.equal(Number(booking.quoted_price_amount), 12500);
  assert.equal(booking.quoted_currency, "NGN");
  assert.equal(booking.status, "pending");

  await asRole(db, "authenticated", providerId, () =>
    db.query(
      `SELECT public.save_my_provider_service(
        'plumber', 'Emergency fixture repair', 15000, 'NGN'
      )`,
    ),
  );
  const retry = await asRole(db, "authenticated", customerId, () =>
    createServiceBooking(requestId),
  );
  assert.equal(retry.id, booking.id);
  assert.equal(Number(retry.quoted_price_amount), 12500);

  await assert.rejects(
    asRole(db, "authenticated", customerId, () =>
      createServiceBooking(
        "40000000-0000-4000-8000-000000000003",
        otherProviderServiceId,
      ),
    ),
    /selected service is unavailable/,
  );
  await assert.rejects(
    asRole(db, "authenticated", providerId, () =>
      db.query(
        `SELECT * FROM public.create_customer_booking_with_service(
          $1::uuid, $2::uuid, 'plumber', $3, NULL,
          '1 Main Street, North', CURRENT_DATE + 1, '09:00'::time, $4::uuid
        )`,
        [
          providerId,
          serviceId,
          description,
          "40000000-0000-4000-8000-000000000004",
        ],
      ),
    ),
    /authenticated customer account is required/,
  );

  const { rows: providerBookings } = await asRole(
    db,
    "authenticated",
    providerId,
    () => db.query("SELECT * FROM public.get_provider_bookings_with_service()"),
  );
  assert.equal(providerBookings.length, 1);
  assert.equal(providerBookings[0].id, booking.id);
  assert.equal(Number(providerBookings[0].quoted_price_amount), 12500);

  await asRole(db, "authenticated", customerId, () =>
    db.query(
      "SELECT * FROM public.update_booking_status($1::uuid, 'cancelled')",
      [booking.id],
    ),
  );
  const { rows: cancelledProviderBookings } = await asRole(
    db,
    "authenticated",
    providerId,
    () => db.query("SELECT * FROM public.get_provider_bookings_with_service()"),
  );
  assert.equal(cancelledProviderBookings[0].status, "cancelled");

  await db.query(
    "UPDATE public.service_categories SET is_active = false WHERE id = 'plumber'",
  );
  await assert.rejects(
    asRole(db, "authenticated", customerId, () =>
      createServiceBooking("40000000-0000-4000-8000-000000000005"),
    ),
    /selected service is unavailable/,
  );
});

test("public verification status exposes only published providers' latest approval", async (t) => {
  const db = new PGlite();
  t.after(() => db.close());

  await executeMigrations(db);
  await seedAccounts(db);

  const initialStatuses = await asRole(
    db,
    "authenticated",
    customerId,
    () =>
      db.query(
        `SELECT * FROM public.get_published_provider_verification_statuses(
          ARRAY[$1::uuid, $2::uuid]
        )`,
        [providerId, secondProviderId],
      ),
  );
  assert.deepEqual(initialStatuses.rows, [
    { provider_id: providerId, is_verified: true },
  ]);

  await db.query(
    "UPDATE public.provider_profiles SET is_published = true WHERE user_id = $1::uuid",
    [secondProviderId],
  );
  await asRole(db, "authenticated", secondProviderId, () =>
    db.query(
      `INSERT INTO public.provider_verification_requests (
        provider_user_id, document_type, storage_file_path
      ) VALUES ($1::uuid, 'National Identity Card', $2)`,
      [secondProviderId, `${secondProviderId}/pending.pdf`],
    ),
  );
  const latestStatuses = await asRole(
    db,
    "authenticated",
    customerId,
    () =>
      db.query(
        `SELECT * FROM public.get_published_provider_verification_statuses(
          ARRAY[$1::uuid, $2::uuid]
        ) ORDER BY provider_id`,
        [providerId, secondProviderId],
      ),
  );
  assert.deepEqual(latestStatuses.rows, [
    { provider_id: providerId, is_verified: true },
    { provider_id: secondProviderId, is_verified: false },
  ]);

  await assert.rejects(
    asRole(db, "authenticated", providerId, () =>
      db.query(
        `SELECT * FROM public.get_published_provider_verification_statuses(
          ARRAY[$1::uuid]
        )`,
        [providerId],
      ),
    ),
    /authenticated customer account is required/,
  );
  await assert.rejects(
    asRole(db, "anon", null, () =>
      db.query(
        `SELECT * FROM public.get_published_provider_verification_statuses(
          ARRAY[$1::uuid]
        )`,
        [providerId],
      ),
    ),
    /permission denied/,
  );
});

test("booking service migration stops safely on an incompatible existing column", async (t) => {
  const db = new PGlite();
  t.after(() => db.close());

  const baseline = await readFile(
    new URL("./fixtures/bookings-baseline.sql", import.meta.url),
    "utf8",
  );
  await db.exec(baseline);
  for (const migrationName of migrationNames.slice(0, -2)) {
    const migration = await readFile(
      new URL(`../supabase/migrations/${migrationName}`, import.meta.url),
      "utf8",
    );
    await db.exec(migration);
  }
  await db.exec(
    "ALTER TABLE public.bookings ADD COLUMN provider_service_id text",
  );

  const migration = await readFile(
    new URL(
      "../supabase/migrations/20261123200000_booking_service_selection.sql",
      import.meta.url,
    ),
    "utf8",
  );
  await assert.rejects(
    db.exec(migration),
    /Existing booking service or quote columns have incompatible types/,
  );
  await db.exec("ROLLBACK");

  const { rows } = await db.query(`
    SELECT data_type
    FROM information_schema.columns
    WHERE table_schema = 'public'
      AND table_name = 'bookings'
      AND column_name = 'provider_service_id'
  `);
  assert.deepEqual(rows, [{ data_type: "text" }]);
});

test("provider media restrictive fences prevent broad storage policies from bypassing access", async (t) => {
  const db = new PGlite();
  t.after(() => db.close());

  await executeMigrations(db);
  await seedAccounts(db);
  await db.exec(`
    GRANT USAGE ON SCHEMA storage TO anon, authenticated;
    GRANT SELECT, INSERT, UPDATE, DELETE
      ON storage.objects TO anon, authenticated;
    CREATE POLICY test_broad_provider_media_authenticated
      ON storage.objects
      AS PERMISSIVE
      FOR ALL
      TO authenticated
      USING (bucket_id = 'homefix-provider-media')
      WITH CHECK (bucket_id = 'homefix-provider-media');
    CREATE POLICY test_broad_provider_media_anon
      ON storage.objects
      AS PERMISSIVE
      FOR ALL
      TO anon
      USING (bucket_id = 'homefix-provider-media')
      WITH CHECK (bucket_id = 'homefix-provider-media');
  `);

  const publishedMediaPath = `${providerId}/profile/published.jpg`;
  const unpublishedMediaPath = `${secondProviderId}/profile/unpublished.jpg`;
  await asRole(db, "authenticated", providerId, () =>
    db.query(
      `INSERT INTO storage.objects (bucket_id, name)
       VALUES ('homefix-provider-media', $1)`,
      [publishedMediaPath],
    ),
  );
  await asRole(db, "authenticated", secondProviderId, () =>
    db.query(
      `INSERT INTO storage.objects (bucket_id, name)
       VALUES ('homefix-provider-media', $1)`,
      [unpublishedMediaPath],
    ),
  );

  const customerMedia = await asRole(
    db,
    "authenticated",
    customerId,
    () =>
      db.query(
        `SELECT name FROM storage.objects
         WHERE bucket_id = 'homefix-provider-media'
         ORDER BY name`,
      ),
  );
  assert.deepEqual(customerMedia.rows, [{ name: publishedMediaPath }]);

  const providerMedia = await asRole(
    db,
    "authenticated",
    providerId,
    () =>
      db.query(
        `SELECT name FROM storage.objects
         WHERE bucket_id = 'homefix-provider-media'
         ORDER BY name`,
      ),
  );
  assert.deepEqual(providerMedia.rows, [{ name: publishedMediaPath }]);

  const unpublishedOwnerMedia = await asRole(
    db,
    "authenticated",
    secondProviderId,
    () =>
      db.query(
        `SELECT name FROM storage.objects
         WHERE bucket_id = 'homefix-provider-media'
         ORDER BY name`,
      ),
  );
  assert.deepEqual(unpublishedOwnerMedia.rows, [
    { name: unpublishedMediaPath },
  ]);

  const adminMedia = await asRole(db, "authenticated", adminId, () =>
    db.query(
      `SELECT name FROM storage.objects
       WHERE bucket_id = 'homefix-provider-media'
       ORDER BY name`,
    ),
  );
  assert.deepEqual(adminMedia.rows, [
    { name: publishedMediaPath },
    { name: unpublishedMediaPath },
  ]);

  await assert.rejects(
    asRole(db, "authenticated", secondProviderId, () =>
      db.query(
        `INSERT INTO storage.objects (bucket_id, name)
         VALUES ('homefix-provider-media', $1)`,
        [`${providerId}/profile/forged.jpg`],
      ),
    ),
    /row-level security/i,
  );

  const crossProviderUpdate = await asRole(
    db,
    "authenticated",
    secondProviderId,
    () =>
      db.query(
        `UPDATE storage.objects
         SET name = $1
         WHERE bucket_id = 'homefix-provider-media'
           AND name = $2
         RETURNING name`,
        [`${secondProviderId}/profile/renamed.jpg`, publishedMediaPath],
      ),
  );
  assert.deepEqual(crossProviderUpdate.rows, []);

  const crossProviderDelete = await asRole(
    db,
    "authenticated",
    secondProviderId,
    () =>
      db.query(
        `DELETE FROM storage.objects
         WHERE bucket_id = 'homefix-provider-media'
           AND name = $1
         RETURNING name`,
        [publishedMediaPath],
      ),
  );
  assert.deepEqual(crossProviderDelete.rows, []);

  const ownerDelete = await asRole(
    db,
    "authenticated",
    providerId,
    () =>
      db.query(
        `DELETE FROM storage.objects
         WHERE bucket_id = 'homefix-provider-media'
           AND name = $1
         RETURNING name`,
        [publishedMediaPath],
      ),
  );
  assert.deepEqual(ownerDelete.rows, [{ name: publishedMediaPath }]);

  const anonymousMedia = await asRole(db, "anon", null, () =>
    db.query(
      `SELECT name FROM storage.objects
       WHERE bucket_id = 'homefix-provider-media'`,
    ),
  );
  assert.deepEqual(anonymousMedia.rows, []);
  await assert.rejects(
    asRole(db, "anon", null, () =>
      db.query(
        `INSERT INTO storage.objects (bucket_id, name)
         VALUES ('homefix-provider-media', $1)`,
        ["anonymous/profile/forged.jpg"],
      ),
    ),
    /row-level security/i,
  );

  const conversationId = await asRole(
      db,
      "authenticated",
      customerId,
      async () => {
        const { rows } = await db.query(
          "SELECT public.create_customer_conversation($1::uuid, NULL) AS id",
          [providerId],
        );
        return rows[0].id;
      },
  );
  const messageMediaPath =
      `${customerId}/${conversationId}/message-photo.jpg`;
  await asRole(db, "authenticated", customerId, () =>
      db.query(
        `INSERT INTO storage.objects (bucket_id, name)
         VALUES ('homefix-message-media', $1)`,
        [messageMediaPath],
      ),
  );
  const unaffectedMessageMedia = await asRole(
      db,
      "authenticated",
      providerId,
      () =>
        db.query(
          `SELECT name FROM storage.objects
           WHERE bucket_id = 'homefix-message-media'
             AND name = $1`,
          [messageMediaPath],
        ),
  );
  assert.deepEqual(unaffectedMessageMedia.rows, [{ name: messageMediaPath }]);

  const anonymousFences = await db.query(`
      SELECT policyname, permissive, cmd
      FROM pg_catalog.pg_policies
      WHERE schemaname = 'storage'
        AND tablename = 'objects'
        AND policyname LIKE 'provider_media_%_fence_anon'
      ORDER BY policyname
  `);
  assert.deepEqual(anonymousFences.rows, [
      {
        policyname: "provider_media_delete_fence_anon",
        permissive: "RESTRICTIVE",
        cmd: "DELETE",
      },
      {
        policyname: "provider_media_read_fence_anon",
        permissive: "RESTRICTIVE",
        cmd: "SELECT",
      },
      {
        policyname: "provider_media_update_fence_anon",
        permissive: "RESTRICTIVE",
        cmd: "UPDATE",
      },
      {
        policyname: "provider_media_upload_fence_anon",
        permissive: "RESTRICTIVE",
        cmd: "INSERT",
      },
  ]);
});
