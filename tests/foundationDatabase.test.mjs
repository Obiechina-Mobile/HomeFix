import assert from "node:assert/strict";
import { readFile, readdir } from "node:fs/promises";
import { test } from "node:test";
import { PGlite } from "@electric-sql/pglite";

const foundationMigration =
  "20261119150000_homefix_account_foundation.sql";
const customerId = "10000000-0000-4000-8000-000000000001";
const secondCustomerId = "10000000-0000-4000-8000-000000000002";
const providerId = "20000000-0000-4000-8000-000000000001";
const secondProviderId = "20000000-0000-4000-8000-000000000002";
const adminId = "30000000-0000-4000-8000-000000000001";
const unknownRoleId = "40000000-0000-4000-8000-000000000001";

async function asRole(db, role, userId, callback) {
  await db.exec(`SET ROLE ${role}`);
  await db.query(
    "SELECT set_config('request.jwt.claim.sub', $1, false)",
    [userId ?? ""],
  );
  try {
    return await callback();
  } finally {
    await db.exec("RESET ROLE");
    await db.query("SELECT set_config('request.jwt.claim.sub', '', false)");
  }
}

async function readMigration(name) {
  return readFile(
    new URL(`../supabase/migrations/${name}`, import.meta.url),
    "utf8",
  );
}

test("fresh HomeFix foundation and migration chain preserve account isolation", async (t) => {
  const db = new PGlite();
  t.after(() => db.close());

  const platformBaseline = await readFile(
    new URL("./fixtures/supabase-platform-baseline.sql", import.meta.url),
    "utf8",
  );
  await db.exec(platformBaseline);

  const migrationsDirectory = new URL("../supabase/migrations/", import.meta.url);
  const migrationNames = (await readdir(migrationsDirectory))
    .filter((name) => name.endsWith(".sql"))
    .sort();
  assert.equal(migrationNames[0], foundationMigration);

  for (const migrationName of migrationNames) {
    await db.exec(await readMigration(migrationName));
    if (migrationName === foundationMigration) {
      const { rows } = await db.query(`
        SELECT
          (SELECT count(*) FROM auth.users) AS auth_users,
          (SELECT count(*) FROM public.user_roles) AS user_roles,
          (SELECT count(*) FROM public.profiles) AS profiles,
          (SELECT count(*) FROM public.provider_profiles) AS provider_profiles
      `);
      assert.deepEqual(rows[0], {
        auth_users: 0,
        user_roles: 0,
        profiles: 0,
        provider_profiles: 0,
      });

      const { rows: profileColumns } = await db.query(`
        SELECT column_name
        FROM information_schema.columns
        WHERE table_schema = 'public'
          AND table_name = 'profiles'
        ORDER BY ordinal_position
      `);
      assert.deepEqual(
        profileColumns.map((row) => row.column_name),
        ["id", "full_name", "phone", "avatar_url"],
      );
    }
  }

  const { rows: profileMediaBucket } = await db.query(`
    SELECT id, public, allowed_mime_types, file_size_limit
    FROM storage.buckets
    WHERE id = 'homefix-customer-profile-media'
  `);
  assert.deepEqual(profileMediaBucket, [
    {
      id: "homefix-customer-profile-media",
      public: false,
      allowed_mime_types: ["image/jpeg", "image/png", "image/webp"],
      file_size_limit: 10485760,
    },
  ]);

  await db.query(
    `INSERT INTO auth.users (id, raw_user_meta_data) VALUES
      ($1::uuid, '{"account_type":"customer","full_name":"Customer One"}'::jsonb),
      ($2::uuid, '{"account_type":"customer","full_name":"Customer Two"}'::jsonb),
      ($3::uuid, '{"account_type":"provider","full_name":"Provider One"}'::jsonb),
      ($4::uuid, '{"account_type":"provider","full_name":"Provider Two"}'::jsonb),
      ($5::uuid, '{"account_type":"admin"}'::jsonb),
      ($6::uuid, '{}'::jsonb)`,
    [
      customerId,
      secondCustomerId,
      providerId,
      secondProviderId,
      adminId,
      unknownRoleId,
    ],
  );
  const { rows: roleRows } = await db.query(
    "SELECT user_id FROM public.user_roles WHERE user_id = $1::uuid",
    [unknownRoleId],
  );
  assert.deepEqual(roleRows, [], "unknown metadata must not grant an app role");

  const { rows: signupRows } = await db.query(
    `SELECT
      (SELECT role FROM public.user_roles WHERE user_id = $1::uuid) AS customer_role,
      (SELECT role FROM public.user_roles WHERE user_id = $2::uuid) AS provider_role,
      (SELECT is_published FROM public.provider_profiles WHERE user_id = $2::uuid) AS provider_published,
      (SELECT count(*) FROM public.user_roles WHERE user_id = $3::uuid) AS automatic_admin_roles`,
    [customerId, providerId, adminId],
  );
  assert.deepEqual(signupRows[0], {
    customer_role: "customer",
    provider_role: "provider",
    provider_published: false,
    automatic_admin_roles: 0,
  });

  await db.query(
    "INSERT INTO public.user_roles (user_id, role) VALUES ($1::uuid, 'admin')",
    [adminId],
  );
  await db.query(
    "UPDATE public.provider_profiles SET is_published = true WHERE user_id = $1::uuid",
    [providerId],
  );

  const { rows: providerPolicyRows } = await db.query(`
    SELECT policyname, cmd
    FROM pg_policies
    WHERE schemaname = 'public'
      AND tablename = 'provider_profiles'
      AND cmd = 'SELECT'
    ORDER BY policyname
  `);
  assert.deepEqual(
    providerPolicyRows,
    [
      { policyname: "provider_profiles_admin_read", cmd: "SELECT" },
      {
        policyname: "provider_profiles_customer_read_published",
        cmd: "SELECT",
      },
      { policyname: "provider_profiles_provider_read_own", cmd: "SELECT" },
    ],
  );

  const customerRoles = await asRole(
    db,
    "authenticated",
    customerId,
    () => db.query("SELECT user_id FROM public.user_roles ORDER BY user_id"),
  );
  assert.deepEqual(customerRoles.rows, [{ user_id: customerId }]);

  const customerProfiles = await asRole(
    db,
    "authenticated",
    customerId,
    () => db.query("SELECT id FROM public.profiles ORDER BY id"),
  );
  assert.deepEqual(customerProfiles.rows, [{ id: customerId }]);

  const customerProviders = await asRole(
    db,
    "authenticated",
    customerId,
    () => db.query("SELECT user_id FROM public.provider_profiles ORDER BY user_id"),
  );
  assert.deepEqual(customerProviders.rows, [{ user_id: providerId }]);

  const providerOwnProfile = await asRole(
    db,
    "authenticated",
    secondProviderId,
    () => db.query("SELECT user_id FROM public.provider_profiles"),
  );
  assert.deepEqual(providerOwnProfile.rows, [{ user_id: secondProviderId }]);

  const adminRoleResult = await asRole(
    db,
    "authenticated",
    adminId,
    async () => {
      const roles = await db.query("SELECT user_id FROM public.user_roles");
      const profiles = await db.query("SELECT id FROM public.profiles");
      const providers = await db.query("SELECT user_id FROM public.provider_profiles");
      return { roles: roles.rows, profiles: profiles.rows, providers: providers.rows };
    },
  );
  assert.equal(adminRoleResult.roles.length, 5);
  assert.equal(adminRoleResult.profiles.length, 2);
  assert.equal(adminRoleResult.providers.length, 2);

  const customerAvatarPath = `${customerId}/profile/customer.jpg`;
  await asRole(db, "authenticated", customerId, async () => {
    await db.query(
      `INSERT INTO storage.objects (bucket_id, name)
       VALUES ('homefix-customer-profile-media', $1)`,
      [customerAvatarPath],
    );
    const ownAvatar = await db.query(
      `SELECT name FROM storage.objects
       WHERE bucket_id = 'homefix-customer-profile-media'`,
    );
    assert.deepEqual(ownAvatar.rows, [{ name: customerAvatarPath }]);
    await db.query(
      `UPDATE public.profiles
       SET avatar_url = $1
       WHERE id = $2::uuid`,
      [customerAvatarPath, customerId],
    );
    await assert.rejects(
      db.query(
        `INSERT INTO storage.objects (bucket_id, name)
         VALUES ('homefix-customer-profile-media', $1)`,
        [`${secondCustomerId}/profile/other.jpg`],
      ),
      /row-level security/i,
    );
  });

  const otherCustomerAvatar = await asRole(
    db,
    "authenticated",
    secondCustomerId,
    () =>
      db.query(
        `SELECT name FROM storage.objects
         WHERE bucket_id = 'homefix-customer-profile-media'`,
      ),
  );
  assert.deepEqual(otherCustomerAvatar.rows, []);

  await db.exec(`
    CREATE POLICY test_extra_permissive_customer_media
      ON storage.objects
      AS PERMISSIVE
      FOR ALL
      TO authenticated
      USING (bucket_id = 'homefix-customer-profile-media')
      WITH CHECK (bucket_id = 'homefix-customer-profile-media')
  `);
  const otherCustomerAvatarAfterExtraPolicy = await asRole(
    db,
    "authenticated",
    secondCustomerId,
    () =>
      db.query(
        `SELECT name FROM storage.objects
         WHERE bucket_id = 'homefix-customer-profile-media'`,
      ),
  );
  assert.deepEqual(otherCustomerAvatarAfterExtraPolicy.rows, []);
  const updatedOwnAvatar = await asRole(
    db,
    "authenticated",
    customerId,
    () =>
      db.query(
        `UPDATE storage.objects
         SET name = $1
         WHERE bucket_id = 'homefix-customer-profile-media'
           AND name = $2
         RETURNING name`,
        [`${customerId}/profile/renamed.jpg`, customerAvatarPath],
      ),
  );
  assert.deepEqual(updatedOwnAvatar.rows, []);
  await assert.rejects(
    asRole(db, "authenticated", secondCustomerId, () =>
      db.query(
        `INSERT INTO storage.objects (bucket_id, name)
         VALUES ('homefix-customer-profile-media', $1)`,
        [`${customerId}/profile/intrusion.jpg`],
      ),
    ),
    /row-level security/i,
  );
  const deletedOtherCustomerAvatar = await asRole(
    db,
    "authenticated",
    secondCustomerId,
    () =>
      db.query(
        `DELETE FROM storage.objects
         WHERE bucket_id = 'homefix-customer-profile-media'
           AND name = $1
         RETURNING name`,
        [customerAvatarPath],
      ),
  );
  assert.deepEqual(deletedOtherCustomerAvatar.rows, []);

  await assert.rejects(
    asRole(db, "authenticated", providerId, () =>
      db.query(
        `INSERT INTO storage.objects (bucket_id, name)
         VALUES ('homefix-customer-profile-media', $1)`,
        [`${providerId}/profile/provider.jpg`],
      ),
    ),
    /row-level security/i,
  );

  const anonymousAvatar = await asRole(db, "anon", null, () =>
    db.query(
      `SELECT name FROM storage.objects
       WHERE bucket_id = 'homefix-customer-profile-media'`,
    ),
  );
  assert.deepEqual(anonymousAvatar.rows, []);

  const { rows: savedAvatar } = await db.query(
    "SELECT avatar_url FROM public.profiles WHERE id = $1::uuid",
    [customerId],
  );
  assert.deepEqual(savedAvatar, [{ avatar_url: customerAvatarPath }]);

  const deletedOwnAvatar = await asRole(
    db,
    "authenticated",
    customerId,
    () =>
      db.query(
        `DELETE FROM storage.objects
         WHERE bucket_id = 'homefix-customer-profile-media'
           AND name = $1
         RETURNING name`,
        [customerAvatarPath],
      ),
  );
  assert.deepEqual(deletedOwnAvatar.rows, [{ name: customerAvatarPath }]);

  await assert.rejects(
    asRole(
      db,
      "authenticated",
      customerId,
      () =>
        db.query(
          "UPDATE public.user_roles SET role = 'admin' WHERE user_id = $1::uuid",
          [customerId],
        ),
    ),
    /permission denied/,
  );
  await assert.rejects(
    asRole(
      db,
      "authenticated",
      secondProviderId,
      () =>
        db.query(
          "UPDATE public.provider_profiles SET is_published = true WHERE user_id = $1::uuid",
          [secondProviderId],
        ),
    ),
    /permission denied/,
  );
  await assert.rejects(
    asRole(db, "anon", null, () =>
      db.query("SELECT user_id FROM public.provider_profiles"),
    ),
    /permission denied/,
  );

  const { rows: helperPrivileges } = await db.query(`
    SELECT
      has_function_privilege(
        'authenticated',
        'public.homefix_user_has_role(text)',
        'EXECUTE'
      ) AS authenticated_can_check_role,
      has_function_privilege(
        'anon',
        'public.homefix_user_has_role(text)',
        'EXECUTE'
      ) AS anonymous_can_check_role
  `);
  assert.deepEqual(helperPrivileges[0], {
    authenticated_can_check_role: true,
    anonymous_can_check_role: false,
  });
});

test("foundation refuses to replace an existing core object", async (t) => {
  const db = new PGlite();
  t.after(() => db.close());

  const platformBaseline = await readFile(
    new URL("./fixtures/supabase-platform-baseline.sql", import.meta.url),
    "utf8",
  );
  await db.exec(platformBaseline);
  await db.exec("CREATE TABLE public.profiles (legacy_marker text)");

  await assert.rejects(
    db.exec(await readMigration(foundationMigration)),
    /A HomeFix account foundation object already exists/,
  );
  await db.exec("ROLLBACK");

  const { rows } = await db.query(`
    SELECT column_name
    FROM information_schema.columns
    WHERE table_schema = 'public'
      AND table_name = 'profiles'
  `);
  assert.deepEqual(rows, [{ column_name: "legacy_marker" }]);
  const { rows: roles } = await db.query(`
    SELECT to_regclass('public.user_roles') AS user_roles
  `);
  assert.deepEqual(roles, [{ user_roles: null }]);
});

test("customer profile media migration preserves an incompatible existing bucket", async (t) => {
  const db = new PGlite();
  t.after(() => db.close());

  const platformBaseline = await readFile(
    new URL("./fixtures/supabase-platform-baseline.sql", import.meta.url),
    "utf8",
  );
  await db.exec(platformBaseline);
  await db.exec(`
    CREATE TABLE public.profiles (
      id uuid PRIMARY KEY,
      avatar_url text
    );
    ALTER TABLE public.profiles ENABLE ROW LEVEL SECURITY;
    CREATE FUNCTION public.homefix_user_has_role(p_role text)
    RETURNS boolean
    LANGUAGE sql
    AS $function$ SELECT true $function$;
    CREATE POLICY profiles_update_own_customer
      ON public.profiles
      FOR UPDATE
      TO authenticated
      USING (
        id = (SELECT auth.uid())
        AND public.homefix_user_has_role('customer')
      )
      WITH CHECK (
        id = (SELECT auth.uid())
        AND public.homefix_user_has_role('customer')
      );
    INSERT INTO storage.buckets (
      id, name, public, allowed_mime_types, file_size_limit
    )
    VALUES (
      'homefix-customer-profile-media',
      'legacy customer media',
      true,
      ARRAY['image/gif'],
      42
    );
  `);

  await assert.rejects(
    db.exec(
      await readMigration("20261123200100_customer_profile_media.sql"),
    ),
    /Bucket homefix-customer-profile-media already exists/,
  );
  await db.exec("ROLLBACK");

  const { rows: bucket } = await db.query(`
    SELECT name, public, allowed_mime_types, file_size_limit
    FROM storage.buckets
    WHERE id = 'homefix-customer-profile-media'
  `);
  assert.deepEqual(bucket, [
    {
      name: "legacy customer media",
      public: true,
      allowed_mime_types: ["image/gif"],
      file_size_limit: 42,
    },
  ]);
  const { rows: grants } = await db.query(`
    SELECT has_column_privilege(
      'authenticated',
      'public.profiles',
      'avatar_url',
      'UPDATE'
    ) AS can_update_avatar
  `);
  assert.deepEqual(grants, [{ can_update_avatar: false }]);
});

test("customer profile media migration rejects unsafe profile update policies", async (t) => {
  const migration = await readMigration(
    "20261123200100_customer_profile_media.sql",
  );
  const safePolicy = `
    CREATE POLICY profiles_update_own_customer
      ON public.profiles
      FOR UPDATE
      TO authenticated
      USING (
        id = (SELECT auth.uid())
        AND public.homefix_user_has_role('customer')
      )
      WITH CHECK (
        id = (SELECT auth.uid())
        AND public.homefix_user_has_role('customer')
      )
  `;
  const cases = [
    {
      name: "rejects a broad policy using the expected name",
      policies: `
        CREATE POLICY profiles_update_own_customer
          ON public.profiles
          FOR UPDATE
          TO authenticated
          USING (true)
          WITH CHECK (true)
      `,
      expectedError: /does not enforce customer ownership/,
    },
    {
      name: "rejects an additional broad permissive policy",
      policies: `
        ${safePolicy};
        CREATE POLICY profiles_update_everyone
          ON public.profiles
          FOR UPDATE
          TO authenticated
          USING (true)
          WITH CHECK (true)
      `,
      expectedError: /additional permissive profiles UPDATE or ALL policy/,
    },
    {
      name: "rejects a broad permissive ALL policy for PUBLIC",
      policies: `
        ${safePolicy};
        CREATE POLICY profiles_update_all
          ON public.profiles
          FOR ALL
          TO public
          USING (true)
          WITH CHECK (true)
      `,
      expectedError: /additional permissive profiles UPDATE or ALL policy/,
    },
  ];

  for (const testCase of cases) {
    await t.test(testCase.name, async (subtest) => {
      const db = new PGlite();
      subtest.after(() => db.close());

      const platformBaseline = await readFile(
        new URL("./fixtures/supabase-platform-baseline.sql", import.meta.url),
        "utf8",
      );
      await db.exec(platformBaseline);
      await db.exec(`
        CREATE TABLE public.profiles (
          id uuid PRIMARY KEY,
          avatar_url text
        );
        ALTER TABLE public.profiles ENABLE ROW LEVEL SECURITY;
        CREATE FUNCTION public.homefix_user_has_role(p_role text)
        RETURNS boolean
        LANGUAGE sql
        AS $function$ SELECT true $function$;
        ${testCase.policies}
      `);

      await assert.rejects(db.exec(migration), testCase.expectedError);
      await db.exec("ROLLBACK");

      const { rows: grants } = await db.query(`
        SELECT has_column_privilege(
          'authenticated',
          'public.profiles',
          'avatar_url',
          'UPDATE'
        ) AS can_update_avatar
      `);
      assert.deepEqual(grants, [{ can_update_avatar: false }]);
      const { rows: buckets } = await db.query(`
        SELECT id
        FROM storage.buckets
        WHERE id = 'homefix-customer-profile-media'
      `);
      assert.deepEqual(buckets, []);
    });
  }
});
