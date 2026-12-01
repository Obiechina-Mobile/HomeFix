import { readFile } from "node:fs/promises";
import { createClient } from "@supabase/supabase-js";

const STAGING_PROJECT_REF = "igcsfnbotuthkklxlqeu";
const PAGE_SIZE = 1000;

function parseCsv(text) {
  const rows = [];
  let row = [];
  let field = "";
  let quoted = false;

  for (let index = 0; index < text.length; index += 1) {
    const character = text[index];

    if (quoted) {
      if (character === '"' && text[index + 1] === '"') {
        field += '"';
        index += 1;
      } else if (character === '"') {
        quoted = false;
      } else {
        field += character;
      }
    } else if (character === '"' && field.length === 0) {
      quoted = true;
    } else if (character === ",") {
      row.push(field);
      field = "";
    } else if (character === "\n") {
      row.push(field.replace(/\r$/, ""));
      if (row.some((value) => value.length > 0)) rows.push(row);
      row = [];
      field = "";
    } else {
      field += character;
    }
  }

  if (quoted) throw new Error("The Auth CSV has an unterminated quoted field.");
  if (field.length > 0 || row.length > 0) {
    row.push(field.replace(/\r$/, ""));
    if (row.some((value) => value.length > 0)) rows.push(row);
  }
  if (rows.length < 2) throw new Error("The Auth CSV contains no user rows.");

  const headers = rows[0].map((value, index) =>
    index === 0 ? value.replace(/^\uFEFF/, "").trim() : value.trim(),
  );

  return rows.slice(1).map((values, rowIndex) => {
    if (values.length !== headers.length) {
      throw new Error(
        `Auth CSV row ${rowIndex + 2} has the wrong column count.`,
      );
    }
    return Object.fromEntries(
      headers.map((header, index) => [header, values[index]]),
    );
  });
}

function parseJsonObject(value, label) {
  if (!value || value === "null") return {};
  let parsed;
  try {
    parsed = JSON.parse(value);
  } catch {
    throw new Error(`The Auth CSV contains invalid ${label} JSON.`);
  }
  if (parsed === null || typeof parsed !== "object" || Array.isArray(parsed)) {
    throw new Error(`The Auth CSV ${label} value must be a JSON object.`);
  }
  return parsed;
}

function confirmed(value) {
  return value === "true" || value === "t" || value === "1";
}

function normalizeOptional(value) {
  return value && value !== "null" ? value : null;
}

async function getAllUsers(client) {
  const users = [];
  for (let page = 1; ; page += 1) {
    const { data, error } = await client.auth.admin.listUsers({
      page,
      perPage: PAGE_SIZE,
    });
    if (error)
      throw new Error(
        `Could not preflight Staging Auth users: ${error.message}`,
      );
    users.push(...data.users);
    if (data.users.length < PAGE_SIZE) return users;
  }
}

function duplicateCounts(sourceUsers, destinationUsers) {
  const destinationIds = new Set(destinationUsers.map((user) => user.id));
  const destinationEmails = new Set(
    destinationUsers.map((user) => user.email?.toLowerCase()).filter(Boolean),
  );
  const destinationPhones = new Set(
    destinationUsers.map((user) => user.phone).filter(Boolean),
  );
  const sourceIds = new Set();
  const sourceEmails = new Set();
  const sourcePhones = new Set();
  let idCollisions = 0;
  let emailCollisions = 0;
  let phoneCollisions = 0;

  for (const user of sourceUsers) {
    const email = normalizeOptional(user.email)?.toLowerCase();
    const phone = normalizeOptional(user.phone);

    if (destinationIds.has(user.id) || sourceIds.has(user.id))
      idCollisions += 1;
    if (email && (destinationEmails.has(email) || sourceEmails.has(email)))
      emailCollisions += 1;
    if (phone && (destinationPhones.has(phone) || sourcePhones.has(phone)))
      phoneCollisions += 1;

    sourceIds.add(user.id);
    if (email) sourceEmails.add(email);
    if (phone) sourcePhones.add(phone);
  }

  return { idCollisions, emailCollisions, phoneCollisions };
}

async function main() {
  const csvPath = process.argv[2];

  if (!csvPath) {
    throw new Error(
      "Usage: node scripts/import-staging-auth-users.mjs <private-auth-export.csv>",
    );
  }

  const projectUrl = process.env.STAGING_SUPABASE_URL;
  const secretKey = process.env.STAGING_SUPABASE_SECRET_KEY;

  if (!projectUrl || !secretKey) {
    throw new Error(
      "Set STAGING_SUPABASE_URL and STAGING_SUPABASE_SECRET_KEY in the trusted local process environment.",
    );
  }

  const parsedUrl = new URL(projectUrl);

  if (
    parsedUrl.protocol !== "https:" ||
    parsedUrl.hostname !== `${STAGING_PROJECT_REF}.supabase.co` ||
    parsedUrl.pathname !== "/"
  ) {
    throw new Error(
      "Refusing to run: STAGING_SUPABASE_URL is not the fixed Staging project URL.",
    );
  }

  const sourceUsers = parseCsv(await readFile(csvPath, "utf8"));

  const requiredHeaders = [
    "id",
    "email",
    "phone",
    "encrypted_password",
    "email_confirmed",
    "phone_confirmed",
    "raw_user_meta_data",
    "raw_app_meta_data",
  ];

  const missingHeaders = requiredHeaders.filter(
    (header) => !Object.prototype.hasOwnProperty.call(sourceUsers[0], header),
  );

  if (missingHeaders.length) {
    throw new Error(
      `Auth CSV is missing required columns: ${missingHeaders.join(", ")}.`,
    );
  }

  if (sourceUsers.length !== 4) {
    throw new Error(
      `Expected exactly 4 source users; received ${sourceUsers.length}.`,
    );
  }

  for (const [index, user] of sourceUsers.entries()) {
    if (
      !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(
        user.id,
      )
    ) {
      throw new Error(`Auth CSV row ${index + 2} has an invalid UUID.`);
    }

    if (!normalizeOptional(user.email) && !normalizeOptional(user.phone)) {
      throw new Error(`Auth CSV row ${index + 2} has neither email nor phone.`);
    }

    if (!normalizeOptional(user.encrypted_password)) {
      throw new Error(
        `Auth CSV row ${index + 2} has no password hash. Refusing import.`,
      );
    }
  }

  const client = createClient(projectUrl, secretKey, {
    auth: { autoRefreshToken: false, persistSession: false },
  });

  const destinationUsers = await getAllUsers(client);
  const collisions = duplicateCounts(sourceUsers, destinationUsers);

  if (
    collisions.idCollisions ||
    collisions.emailCollisions ||
    collisions.phoneCollisions
  ) {
    throw new Error(
      `Preflight refused import: ${collisions.idCollisions} ID, ${collisions.emailCollisions} email, and ${collisions.phoneCollisions} phone collisions. No users were created.`,
    );
  }

  // SAFETY: importing is disabled unless --confirm-import is supplied.
  if (process.argv[3] !== "--confirm-import") {
    console.log("DRY RUN: Preflight passed.");
    console.log(`Source accounts ready: ${sourceUsers.length}`);
    console.log(`Existing Staging accounts: ${destinationUsers.length}`);
    console.log("ID conflicts: 0");
    console.log("Email conflicts: 0");
    console.log("Phone conflicts: 0");
    console.log("Password hashes: present for all 4 accounts.");
    console.log("No accounts have been imported.");
    console.log("Run again with --confirm-import to perform the import.");
    return;
  }

  for (const [index, sourceUser] of sourceUsers.entries()) {
    const attributes = {
      id: sourceUser.id,
      email: normalizeOptional(sourceUser.email) ?? undefined,
      phone: normalizeOptional(sourceUser.phone) ?? undefined,
      email_confirm: confirmed(sourceUser.email_confirmed),
      phone_confirm: confirmed(sourceUser.phone_confirmed),
      user_metadata: parseJsonObject(
        sourceUser.raw_user_meta_data,
        "user metadata",
      ),
      app_metadata: parseJsonObject(
        sourceUser.raw_app_meta_data,
        "app metadata",
      ),
    };

    const passwordHash = normalizeOptional(sourceUser.encrypted_password);

    if (passwordHash) {
      attributes.password_hash = passwordHash;
    }

    const { error } = await client.auth.admin.createUser(attributes);

    if (error) {
      throw new Error(
        `Auth import failed on source row ${index + 1}: ${error.message}`,
      );
    }

    console.log(`Imported Auth account ${index + 1} of ${sourceUsers.length}.`);
  }

  console.log(
    `Auth import complete: ${sourceUsers.length} accounts created in Staging.`,
  );
}

main().catch((error) => {
  console.error(error.message);
  process.exitCode = 1;
});
