/// <reference lib="deno.ns" />

// deno-lint-ignore no-import-prefix
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

type AccountRole = "customer" | "provider";
type AccountRequest = { id: string; role: AccountRole };

const localDashboardOrigin = "http://localhost:5173";

function isAllowedOrigin(origin: string) {
  const dashboardOrigin = Deno.env.get("ADMIN_DASHBOARD_ORIGIN")?.trim();
  return origin === localDashboardOrigin || origin === dashboardOrigin;
}

function getCorsHeaders(origin: string | null) {
  return {
    ...(origin && isAllowedOrigin(origin)
      ? { "Access-Control-Allow-Origin": origin }
      : {}),
    Vary: "Origin",
    "Cache-Control": "no-store",
    "Access-Control-Allow-Headers":
      "authorization, x-client-info, apikey, content-type",
    "Access-Control-Allow-Methods": "POST, OPTIONS",
  };
}

function jsonResponse(
  body: unknown,
  status = 200,
  origin: string | null = null,
) {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      ...getCorsHeaders(origin),
      "Content-Type": "application/json",
    },
  });
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null;
}

function parseAccounts(value: unknown): AccountRequest[] | null {
  if (!Array.isArray(value) || value.length > 50) return null;

  const accounts: AccountRequest[] = [];
  for (const item of value) {
    if (
      !isRecord(item) ||
      typeof item.id !== "string" ||
      !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(
        item.id,
      ) ||
      (item.role !== "customer" && item.role !== "provider")
    ) {
      return null;
    }

    accounts.push({ id: item.id, role: item.role });
  }

  return accounts;
}

Deno.serve(async (request) => {
  const origin = request.headers.get("Origin");
  if (origin && !isAllowedOrigin(origin)) {
    return jsonResponse({ error: "Origin not allowed." }, 403);
  }

  if (request.method === "OPTIONS") {
    return new Response("ok", {
      headers: getCorsHeaders(origin),
    });
  }
  if (request.method !== "POST") {
    return jsonResponse({ error: "Method not allowed." }, 405, origin);
  }

  const authorization = request.headers.get("Authorization");
  const accessToken = authorization?.match(/^Bearer\s+(.+)$/i)?.[1];
  if (!accessToken) {
    return jsonResponse({ error: "Authentication is required." }, 401, origin);
  }

  const supabaseUrl = Deno.env.get("SUPABASE_URL");
  const anonKey = Deno.env.get("SUPABASE_ANON_KEY");
  const serviceRoleKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
  if (!supabaseUrl || !anonKey || !serviceRoleKey) {
    return jsonResponse(
      { error: "The account details service is not configured." },
      500,
      origin,
    );
  }

  try {
    const callerClient = createClient(supabaseUrl, anonKey, {
      auth: { persistSession: false, autoRefreshToken: false },
      global: { headers: { Authorization: authorization } },
    });
    const { data: userResult, error: userError } = await callerClient.auth
      .getUser(accessToken);

    if (userError || !userResult.user) {
      return jsonResponse(
        { error: "Authentication could not be verified." },
        401,
        origin,
      );
    }

    const serviceClient = createClient(supabaseUrl, serviceRoleKey, {
      auth: { persistSession: false, autoRefreshToken: false },
    });
    const { data: adminRole, error: adminRoleError } = await serviceClient
      .from("user_roles")
      .select("role")
      .eq("user_id", userResult.user.id)
      .eq("role", "admin")
      .maybeSingle();

    if (adminRoleError) {
      return jsonResponse(
        { error: "Admin access could not be verified." },
        500,
        origin,
      );
    }
    if (adminRole?.role !== "admin") {
      return jsonResponse({ error: "Admin access is required." }, 403, origin);
    }

    const rawBody = await request.text();
    if (rawBody.length > 32_000) {
      return jsonResponse(
        { error: "The account request is too large." },
        413,
        origin,
      );
    }

    let body: unknown;
    try {
      body = JSON.parse(rawBody);
    } catch {
      return jsonResponse(
        { error: "The account request is invalid." },
        400,
        origin,
      );
    }

    const accounts = isRecord(body) ? parseAccounts(body.accounts) : null;
    if (!accounts) {
      return jsonResponse(
        { error: "The requested accounts are invalid." },
        400,
        origin,
      );
    }
    if (!accounts.length) {
      return jsonResponse({ accounts: [] }, 200, origin);
    }

    const uniqueAccounts = [
      ...new Map<string, AccountRequest>(
        accounts.map(
          (account) => [`${account.role}:${account.id}`, account] as const,
        ),
      ).values(),
    ];
    const accountIds = [
      ...new Set(uniqueAccounts.map((account) => account.id)),
    ];
    const { data: roleRows, error: roleRowsError } = await serviceClient
      .from("user_roles")
      .select("user_id,role")
      .in("user_id", accountIds);

    if (roleRowsError) {
      return jsonResponse(
        { error: "Account roles could not be verified." },
        500,
        origin,
      );
    }

    const roleById = new Map(
      (roleRows ?? []).map((row) => [row.user_id, row.role]),
    );
    if (
      uniqueAccounts.some((account) =>
        roleById.get(account.id) !== account.role
      )
    ) {
      return jsonResponse(
        { error: "One or more accounts could not be authorized." },
        403,
        origin,
      );
    }

    const authResults = await Promise.all(
      uniqueAccounts.map(async (account) => {
        const { data, error } = await serviceClient.auth.admin.getUserById(
          account.id,
        );
        if (error || !data.user) {
          return { error: true as const };
        }
        return {
          error: false as const,
          account: {
            id: account.id,
            email: data.user.email ?? null,
            created_at: data.user.created_at ?? null,
          },
        };
      }),
    );

    if (authResults.some((result) => result.error)) {
      return jsonResponse(
        { error: "Registered account details could not be retrieved." },
        502,
        origin,
      );
    }

    return jsonResponse(
      {
        accounts: authResults.flatMap((result) =>
          result.error ? [] : [result.account]
        ),
      },
      200,
      origin,
    );
  } catch {
    return jsonResponse(
      { error: "The account details request failed." },
      500,
      origin,
    );
  }
});
