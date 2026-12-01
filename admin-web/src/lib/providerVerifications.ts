import { supabase } from "./supabase";

export type VerificationStatus = "pending" | "approved" | "rejected";

export type AdminVerificationRequest = {
  id: string;
  provider_user_id: string;
  document_type: string;
  storage_file_path: string;
  status: VerificationStatus;
  admin_review_notes: string | null;
  submitted_at: string;
  reviewed_at: string | null;
  reviewer_user_id: string | null;
};

export type ProviderProfileSummary = {
  user_id: string;
  full_name: string;
  business_name: string | null;
  phone: string;
  location: string;
};

export type AdminVerificationQueue = {
  requests: AdminVerificationRequest[];
  providers: Map<string, ProviderProfileSummary>;
  providerDetailsError: string | null;
};

const verificationBucket = "homefix-provider-verification-documents";
export const signedDocumentUrlLifetimeSeconds = 60;

async function loadProviderProfiles(
  requests: AdminVerificationRequest[],
): Promise<Pick<AdminVerificationQueue, "providers" | "providerDetailsError">> {
  const providerIds = [...new Set(requests.map((request) => request.provider_user_id))];
  if (!providerIds.length) {
    return { providers: new Map(), providerDetailsError: null };
  }

  const { data, error } = await supabase
    .from("provider_profiles")
    .select("user_id,full_name,business_name,phone,location")
    .in("user_id", providerIds);

  if (error) {
    return {
      providers: new Map(),
      providerDetailsError: `Provider profile details could not be loaded. ${error.message}`,
    };
  }

  const providers = new Map<string, ProviderProfileSummary>();
  for (const profile of data ?? []) {
    providers.set(profile.user_id, profile as ProviderProfileSummary);
  }
  return { providers, providerDetailsError: null };
}

export async function loadAdminVerificationQueue(): Promise<AdminVerificationQueue> {
  const { data, error } = await supabase
    .from("admin_provider_verification_queue")
    .select(
      "id,provider_user_id,document_type,storage_file_path,status,admin_review_notes,submitted_at,reviewed_at,reviewer_user_id",
    )
    .order("submitted_at", { ascending: false });

  if (error) {
    throw new Error(`Verification queue could not be loaded. ${error.message}`);
  }

  const requests = (data ?? []) as AdminVerificationRequest[];
  const profileResult = await loadProviderProfiles(requests);
  return { requests, ...profileResult };
}

export async function loadAdminVerificationRequest(
  requestId: string,
): Promise<{
  request: AdminVerificationRequest | null;
  provider: ProviderProfileSummary | null;
  providerDetailsError: string | null;
}> {
  const { data, error } = await supabase
    .from("admin_provider_verification_queue")
    .select(
      "id,provider_user_id,document_type,storage_file_path,status,admin_review_notes,submitted_at,reviewed_at,reviewer_user_id",
    )
    .eq("id", requestId)
    .maybeSingle();

  if (error) {
    throw new Error(`Verification request could not be loaded. ${error.message}`);
  }
  if (!data) {
    return {
      request: null,
      provider: null,
      providerDetailsError: null,
    };
  }

  const request = data as AdminVerificationRequest;
  const profileResult = await loadProviderProfiles([request]);
  return {
    request,
    provider: profileResult.providers.get(request.provider_user_id) ?? null,
    providerDetailsError: profileResult.providerDetailsError,
  };
}

export async function createVerificationDocumentUrl(
  storageFilePath: string,
): Promise<string> {
  const { data, error } = await supabase.storage
    .from(verificationBucket)
    .createSignedUrl(storageFilePath, signedDocumentUrlLifetimeSeconds);

  if (error) {
    throw new Error(`The verification document could not be opened. ${error.message}`);
  }
  if (!data?.signedUrl) {
    throw new Error("Supabase did not return a signed document URL.");
  }
  return data.signedUrl;
}

export async function decideAdminVerification(
  requestId: string,
  decision: Exclude<VerificationStatus, "pending">,
  notes: string,
): Promise<void> {
  const { error } = await supabase.rpc("admin_decide_provider_verification", {
    p_request_id: requestId,
    p_decision: decision,
    p_decision_notes: notes.trim() || null,
  });

  if (error) {
    throw new Error(`The verification decision could not be saved. ${error.message}`);
  }
}
