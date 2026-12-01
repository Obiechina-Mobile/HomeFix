import { supabase } from "./supabase";
import type { VerificationStatus } from "./providerVerifications";

export type AdminCustomerProfile = {
  id: string;
  full_name: string | null;
  email: string | null;
  phone: string | null;
  created_at: string | null;
  location: string | null;
};

export type AdminProviderProfile = {
  user_id: string;
  full_name: string | null;
  email: string | null;
  business_name: string | null;
  phone: string | null;
  location: string | null;
  account_created_at: string | null;
  years_experience: number | null;
  availability: string | null;
  working_hours: string | null;
  is_published: boolean | null;
};

export type ProviderVerificationSummary = {
  requestId: string;
  status: VerificationStatus;
  submittedAt: string;
};

export type AdminProviderAccount = {
  profile: AdminProviderProfile;
  verification: ProviderVerificationSummary | null;
};

export type AdminProviderAccounts = {
  providers: AdminProviderAccount[];
  verificationError: string | null;
  authDetailsError: string | null;
};

type AdminAuthAccountDetails = {
  id: string;
  email: string | null;
  created_at: string | null;
};

type AccountEmailRequest = {
  id: string;
  role: "customer" | "provider";
};

function queryError(prefix: string, error: { message: string }) {
  return new Error(`${prefix} ${error.message}`);
}

async function loadAdminAuthDetails(
  accounts: AccountEmailRequest[],
): Promise<{
  details: Map<string, AdminAuthAccountDetails>;
  error: string | null;
}> {
  const details = new Map<string, AdminAuthAccountDetails>();
  const batchSize = 50;

  for (let offset = 0; offset < accounts.length; offset += batchSize) {
    const batch = accounts.slice(offset, offset + batchSize);
    const { data, error } = await supabase.functions.invoke(
      "admin-account-emails",
      { body: { accounts: batch } },
    );

    if (error) {
      return {
        details: new Map(),
        error: `Registered email and account creation date could not be loaded. ${error.message}`,
      };
    }

    const response = data as { accounts?: unknown } | null;
    if (!response || !Array.isArray(response.accounts)) {
      return {
        details: new Map(),
        error: "The secure account details endpoint returned an invalid response.",
      };
    }

    for (const account of response.accounts) {
      if (
        typeof account !== "object" ||
        account === null ||
        !("id" in account) ||
        typeof account.id !== "string" ||
        !("email" in account) ||
        (typeof account.email !== "string" && account.email !== null) ||
        !("created_at" in account) ||
        (typeof account.created_at !== "string" &&
          account.created_at !== null)
      ) {
        return {
          details: new Map(),
          error: "The secure account details endpoint returned an invalid response.",
        };
      }

      details.set(account.id, {
        id: account.id,
        email: account.email,
        created_at: account.created_at,
      });
    }

    if (batch.some((account) => !details.has(account.id))) {
      return {
        details: new Map(),
        error: "The secure account details endpoint omitted an account.",
      };
    }
  }

  return { details, error: null };
}

async function loadAccountIdsForRole(role: "customer" | "provider") {
  const { data, error } = await supabase
    .from("user_roles")
    .select("user_id")
    .eq("role", role);

  if (error) {
    throw queryError(`Could not load ${role} account roles.`, error);
  }

  return [...new Set((data ?? []).map((row) => row.user_id))];
}

async function loadDefaultCustomerAddresses(customerIds: string[]) {
  const locations = new Map<string, string>();
  if (!customerIds.length) {
    return locations;
  }

  const { data, error } = await supabase
    .from("customer_addresses")
    .select("customer_id,address")
    .in("customer_id", customerIds)
    .eq("is_default", true);

  if (error) {
    throw queryError("Customer saved addresses could not be loaded.", error);
  }

  for (const row of data ?? []) {
    locations.set(row.customer_id, row.address);
  }
  return locations;
}

export async function loadAdminCustomers(): Promise<{
  customers: AdminCustomerProfile[];
  authDetailsError: string | null;
}> {
  const customerIds = await loadAccountIdsForRole("customer");
  if (!customerIds.length) {
    return { customers: [], authDetailsError: null };
  }

  const { data, error } = await supabase
    .from("profiles")
    .select("id,full_name,phone")
    .in("id", customerIds);

  if (error) {
    throw queryError("Customer profiles could not be loaded.", error);
  }

  const profiles = data ?? [];
  const [authDetails, locations] = await Promise.all([
    loadAdminAuthDetails(
      profiles.map((profile) => ({ id: profile.id, role: "customer" })),
    ),
    loadDefaultCustomerAddresses(profiles.map((profile) => profile.id)),
  ]);
  const customers = profiles
    .map((profile) => ({
      ...profile,
      email: authDetails.details.get(profile.id)?.email ?? null,
      created_at: authDetails.details.get(profile.id)?.created_at ?? null,
      location: locations.get(profile.id) ?? null,
    }))
    .sort((a, b) =>
      (b.created_at ?? "").localeCompare(a.created_at ?? ""),
    );

  return { customers, authDetailsError: authDetails.error };
}

export async function loadAdminCustomer(
  customerId: string,
): Promise<{
  customer: AdminCustomerProfile | null;
  authDetailsError: string | null;
}> {
  const { data: role, error: roleError } = await supabase
    .from("user_roles")
    .select("user_id")
    .eq("user_id", customerId)
    .eq("role", "customer")
    .maybeSingle();

  if (roleError) {
    throw queryError("Customer account role could not be verified.", roleError);
  }
  if (!role) return { customer: null, authDetailsError: null };

  const { data, error } = await supabase
    .from("profiles")
    .select("id,full_name,phone")
    .eq("id", customerId)
    .maybeSingle();

  if (error) {
    throw queryError("Customer profile could not be loaded.", error);
  }

  if (!data) return { customer: null, authDetailsError: null };

  const [authDetails, locations] = await Promise.all([
    loadAdminAuthDetails([{ id: customerId, role: "customer" }]),
    loadDefaultCustomerAddresses([customerId]),
  ]);
  return {
    customer: {
      ...data,
      email: authDetails.details.get(customerId)?.email ?? null,
      created_at: authDetails.details.get(customerId)?.created_at ?? null,
      location: locations.get(customerId) ?? null,
    },
    authDetailsError: authDetails.error,
  };
}

async function loadProviderVerifications(
  providerIds: string[],
): Promise<{
  verifications: Map<string, ProviderVerificationSummary>;
  error: string | null;
}> {
  if (!providerIds.length) {
    return { verifications: new Map(), error: null };
  }

  const { data, error } = await supabase
    .from("admin_provider_verification_queue")
    .select("id,provider_user_id,status,submitted_at")
    .in("provider_user_id", providerIds)
    .order("submitted_at", { ascending: false });

  if (error) {
    return {
      verifications: new Map(),
      error: `Provider verification statuses could not be loaded. ${error.message}`,
    };
  }

  const verifications = new Map<string, ProviderVerificationSummary>();
  for (const row of data ?? []) {
    if (
      row.status !== "pending" &&
      row.status !== "approved" &&
      row.status !== "rejected"
    ) {
      return {
        verifications: new Map(),
        error: "Supabase returned an unsupported provider verification status.",
      };
    }

    if (!verifications.has(row.provider_user_id)) {
      verifications.set(row.provider_user_id, {
        requestId: row.id,
        status: row.status,
        submittedAt: row.submitted_at,
      });
    }
  }

  return { verifications, error: null };
}

async function loadProviderProfiles(providerIds: string[]) {
  if (!providerIds.length) return [];

  const { data, error } = await supabase
    .from("provider_profiles")
    .select(
      "user_id,full_name,business_name,phone,location,years_experience,availability,working_hours,is_published",
    )
    .in("user_id", providerIds);

  if (error) {
    throw queryError("Provider profiles could not be loaded.", error);
  }

  return data ?? [];
}

export async function loadAdminProviders(): Promise<AdminProviderAccounts> {
  const providerIds = await loadAccountIdsForRole("provider");
  const profiles = await loadProviderProfiles(providerIds);
  const ids = profiles.map((profile) => profile.user_id);
  const [verificationResult, authDetails] = await Promise.all([
    loadProviderVerifications(ids),
    loadAdminAuthDetails(ids.map((id) => ({ id, role: "provider" }))),
  ]);

  return {
    providers: profiles.map((profile) => ({
      profile: {
        ...profile,
        email: authDetails.details.get(profile.user_id)?.email ?? null,
        account_created_at:
          authDetails.details.get(profile.user_id)?.created_at ?? null,
      },
      verification:
        verificationResult.verifications.get(profile.user_id) ?? null,
    })),
    verificationError: verificationResult.error,
    authDetailsError: authDetails.error,
  };
}

export async function setAdminProviderPublication(
  providerId: string,
  isPublished: boolean,
) {
  const { data, error } = await supabase.rpc(
    "admin_set_provider_publication",
    {
      p_provider_id: providerId,
      p_is_published: isPublished,
    },
  );
  if (error) {
    throw queryError("Provider publication could not be updated.", error);
  }
  if (data !== isPublished) {
    throw new Error("The server did not confirm the provider publication change.");
  }
}

export async function loadAdminProvider(
  providerId: string,
): Promise<{
  provider: AdminProviderAccount | null;
  verificationError: string | null;
  authDetailsError: string | null;
}> {
  const { data: role, error: roleError } = await supabase
    .from("user_roles")
    .select("user_id")
    .eq("user_id", providerId)
    .eq("role", "provider")
    .maybeSingle();

  if (roleError) {
    throw queryError("Provider account role could not be verified.", roleError);
  }
  if (!role) {
    return {
      provider: null,
      verificationError: null,
      authDetailsError: null,
    };
  }

  const profiles = await loadProviderProfiles([providerId]);
  const profile = profiles[0];
  if (!profile) {
    return {
      provider: null,
      verificationError: null,
      authDetailsError: null,
    };
  }

  const [verificationResult, authDetails] = await Promise.all([
    loadProviderVerifications([providerId]),
    loadAdminAuthDetails([{ id: providerId, role: "provider" }]),
  ]);
  return {
    provider: {
      profile: {
        ...profile,
        email: authDetails.details.get(providerId)?.email ?? null,
        account_created_at:
          authDetails.details.get(providerId)?.created_at ?? null,
      },
      verification:
        verificationResult.verifications.get(providerId) ?? null,
    },
    verificationError: verificationResult.error,
    authDetailsError: authDetails.error,
  };
}
