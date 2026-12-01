import {
  createContext,
  useContext,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { ActivityIndicator, Pressable, Text, View } from "react-native";
import type { DocumentPickerAsset } from "expo-document-picker";
import { File } from "expo-file-system";
import { demoProviderProfile } from "../../data/provider-demo";
import { useDemoSession } from "../demo-session/DemoSessionProvider";
import { useDemoMarketplace } from "../demo-marketplace/DemoMarketplaceProvider";
import { colors } from "../../constants/design-system";
import { supabase } from "../../lib/supabase";
import { getFriendlyBackendError } from "../../utils/backend-error";
import type {
  IdentityDocumentType,
  ProviderConversation,
  ProviderJob,
  ProviderJobStatus,
  ProviderPortfolioProject,
  ProviderProfile,
  ProviderVerificationRecord,
  ProviderVerificationStatus,
} from "../../types/provider";
import type { BookingStatus } from "../../types/customer";
import {
  bookingStatusToDatabase,
  toProviderJobStatus,
} from "../bookings/bookingDomain";
import {
  loadProviderBookings,
  updateBookingStatus as updateRemoteBookingStatus,
} from "../bookings/bookingService";
import {
  deleteProviderProfileImage,
  deleteRemoteProviderProject,
  listProviderPortfolio,
  saveRemoteProviderProject,
  signedProviderMediaUrl,
  uploadProviderProfileImage,
} from "./providerMediaService";
import {
  markRemoteConversationRead,
  sendRemoteMessage,
  type MessageAttachmentAsset,
} from "../messaging/messagingService";

type NewProject = Omit<ProviderPortfolioProject, "id">;

type ProviderDemoContextValue = {
  profile: ProviderProfile;
  updateProfile: (changes: Partial<ProviderProfile>) => Promise<boolean>;
  profileSaveError: string | null;
  marketplaceDataSaveError: string | null;
  verificationStatus: ProviderVerificationStatus;
  verificationRecord: ProviderVerificationRecord | null;
  verificationLoadState: "loading" | "ready" | "error";
  verificationLoadError: string | null;
  verificationSubmitSuccess: string | null;
  refreshVerificationStatus: () => void;
  submitVerification: (
    documentType: IdentityDocumentType,
    legalName: string,
    asset: DocumentPickerAsset,
  ) => Promise<{ ok: true } | { ok: false; message: string }>;
  jobs: ProviderJob[];
  jobsStatus: "loading" | "ready" | "error";
  jobsError: string | null;
  jobsRealtimeError: string | null;
  reloadJobs: () => Promise<void>;
  isRemoteProviderAccount: boolean;
  updateJobStatus: (
    jobId: string,
    status: ProviderJobStatus,
  ) => Promise<{ ok: true } | { ok: false; message: string }>;
  portfolio: ProviderPortfolioProject[];
  portfolioError: string | null;
  portfolioStatus: "loading" | "ready" | "error";
  reloadPortfolio: () => Promise<void>;
  uploadProfileImage: (asset: {
    uri: string;
    mimeType?: string | null;
    fileName?: string | null;
    fileSize?: number | null;
  }) => Promise<{ url: string; storagePath: string }>;
  saveProject: (project: NewProject, projectId?: string) => Promise<boolean>;
  deleteProject: (projectId: string) => Promise<boolean>;
  conversations: ProviderConversation[];
  sendMessage: (
    conversationId: string,
    text: string,
    attachment?: MessageAttachmentAsset | string,
  ) => Promise<boolean>;
  markConversationRead: (conversationId: string) => Promise<boolean>;
  toggleAvailability: () => Promise<boolean>;
};

const ProviderDemoContext = createContext<ProviderDemoContextValue | null>(null);

type ProviderProfileRecord = {
  full_name: string;
  business_name: string | null;
  phone: string;
  location: string;
  category_ids: string[];
  years_experience: number;
  biography: string;
  service_areas: string[];
  availability: string;
  working_hours: string;
  profile_image_url: string | null;
};

const providerProfileColumns =
  "full_name,business_name,phone,location,category_ids,years_experience,biography,service_areas,availability,working_hours,profile_image_url";
const verificationBucket = "homefix-provider-verification-documents";
const maxVerificationFileSizeBytes = 10 * 1024 * 1024;
const verificationRequestTimeoutMs = 15_000;
const allowedVerificationMimeTypes = new Set([
  "image/jpeg",
  "image/png",
  "application/pdf",
]);

type VerificationDatabaseRecord = {
  document_type: string;
  status: string;
  submitted_at: string;
};

function withVerificationRequestTimeout<T>(
  request: () => Promise<T>,
  requestName: string,
): Promise<T> {
  let timeoutId: ReturnType<typeof setTimeout>;
  const timeout = new Promise<never>((_, reject) => {
    timeoutId = setTimeout(() => {
      reject(
        new Error(
          `${requestName} timed out. Check your connection and retry.`,
        ),
      );
    }, verificationRequestTimeoutMs);
  });

  return Promise.race([
    Promise.resolve().then(request),
    timeout,
  ])
    .finally(() => clearTimeout(timeoutId));
}

function isIdentityDocumentType(value: string): value is IdentityDocumentType {
  return (
    value === "National Identity Card" ||
    value === "Driver's Licence" ||
    value === "International Passport"
  );
}

function mapVerificationStatus(
  status: string,
): ProviderVerificationStatus {
  switch (status) {
    case "pending":
      return "pending_review";
    case "approved":
    case "rejected":
      return status;
    default:
      throw new Error(`Unsupported provider verification status: ${status}`);
  }
}

function getVerificationMimeType(asset: DocumentPickerAsset): string | null {
  const extension = asset.name.split(".").pop()?.toLowerCase();
  const mimeTypeByExtension: Record<string, string> = {
    jpg: "image/jpeg",
    jpeg: "image/jpeg",
    png: "image/png",
    pdf: "application/pdf",
  };
  const inferredMimeType = extension
    ? mimeTypeByExtension[extension]
    : undefined;

  if (
    asset.mimeType &&
    !allowedVerificationMimeTypes.has(asset.mimeType)
  ) {
    return null;
  }
  if (
    asset.mimeType &&
    inferredMimeType &&
    asset.mimeType !== inferredMimeType
  ) {
    return null;
  }

  const mimeType = asset.mimeType ?? inferredMimeType;
  return mimeType && allowedVerificationMimeTypes.has(mimeType)
    ? mimeType
    : null;
}

function getSafeVerificationDiagnosticMessage(message: string): string {
  return redactSensitiveErrorText(message)
    .replace(
      /\b[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}\b/gi,
      "[redacted]",
    )
    .replace(
      /\b[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\b/gi,
      "[redacted]",
    )
    .replace(
      /homefix-provider-verification-documents\/[^\s"'?]+/gi,
      "[document path redacted]",
    );
}

function logVerificationLookupError(stage: string, error: unknown) {
  const errorRecord =
    typeof error === "object" && error !== null
      ? (error as { code?: unknown; message?: unknown })
      : null;
  const code =
    typeof errorRecord?.code === "string" ? errorRecord.code : "unavailable";
  const message =
    typeof errorRecord?.message === "string"
      ? getSafeVerificationDiagnosticMessage(errorRecord.message)
      : error instanceof Error
        ? getSafeVerificationDiagnosticMessage(error.message)
        : "Unknown error";
  console.log(
    `[verification-status-diagnostic] ${stage}-error`,
    `code=${code}`,
    `message=${message}`,
  );
}

async function getProviderUserId(
  expectedEmail?: string,
  diagnostic = false,
): Promise<string> {
  let authResult;
  try {
    if (diagnostic) {
      console.log(
        "[verification-status-diagnostic] await:active-user-lookup:before",
      );
    }
    authResult = await withVerificationRequestTimeout(
      () => supabase.auth.getUser(),
      "Session verification",
    );
    if (diagnostic) {
      console.log(
        "[verification-status-diagnostic] await:active-user-lookup:after",
      );
    }
  } catch (error) {
    if (diagnostic) {
      console.log("[verification-status-diagnostic] active-user-exists:unknown");
      console.log(
        "[verification-status-diagnostic] await:active-user-lookup:failed",
      );
      logVerificationLookupError("active-user-lookup", error);
    }
    throw error;
  }
  const {
    data: { user },
    error: userError,
  } = authResult;
  if (diagnostic) {
    console.log(
      `[verification-status-diagnostic] active-user-exists:${Boolean(user)}`,
    );
  }
  if (userError) {
    if (diagnostic) {
      logVerificationLookupError("active-user-lookup", userError);
    }
    throw new Error(
      `Unable to verify your active Supabase session: ${userError.message}`,
    );
  }
  if (!user) {
    throw new Error("Sign in to your provider account before continuing.");
  }
  if (
    expectedEmail &&
    user.email?.toLowerCase() !== expectedEmail.toLowerCase()
  ) {
    throw new Error("The active account does not match this provider session.");
  }

  let roleResult;
  try {
    if (diagnostic) {
      console.log(
        "[verification-status-diagnostic] await:provider-role-query:before",
      );
    }
    roleResult = await withVerificationRequestTimeout(
      async () => {
        if (diagnostic) {
          console.log(
            "[verification-status-diagnostic] await:provider-role-request:before",
          );
        }
        const result = await supabase
          .from("user_roles")
          .select("role")
          .eq("user_id", user.id)
          .maybeSingle();
        if (diagnostic) {
          console.log(
            "[verification-status-diagnostic] await:provider-role-request:after",
          );
        }
        return result;
      },
      "Provider role lookup",
    );
    if (diagnostic) {
      console.log(
        "[verification-status-diagnostic] await:provider-role-query:after",
      );
    }
  } catch (error) {
    if (diagnostic) {
      console.log(
        "[verification-status-diagnostic] provider-role-is-provider:unknown",
      );
      console.log(
        "[verification-status-diagnostic] await:provider-role-query:failed",
      );
      logVerificationLookupError("provider-role-lookup", error);
    }
    throw error;
  }
  const { data: roleRecord, error: roleError } = roleResult;
  if (roleError) {
    if (diagnostic) {
      console.log(
        "[verification-status-diagnostic] provider-role-is-provider:unknown",
      );
      logVerificationLookupError("provider-role-lookup", roleError);
    }
    throw new Error(`Unable to verify your provider role: ${roleError.message}`);
  }
  if (diagnostic) {
    console.log(
      `[verification-status-diagnostic] active-user-role-is-provider:${roleRecord?.role === "provider"}`,
    );
  }
  if (roleRecord?.role !== "provider") {
    throw new Error("Your active account is not authorized as a provider.");
  }

  return user.id;
}

type ProfileSaveErrorDetails = {
  name?: string;
  message?: string;
  code?: string;
  details?: string;
  hint?: string;
};

function redactSensitiveErrorText(value: string): string {
  return value
    .replace(/\bBearer\s+\S+/gi, "Bearer [REDACTED]")
    .replace(
      /\b(authorization|[\w-]*(?:api[_ -]?key|key|token|password|secret))\s*[:=]\s*("[^"]*"|'[^']*'|[^\s,;]+)/gi,
      "$1=[REDACTED]",
    )
    .replace(
      /\b(?:sb_(?:publishable|secret)_[A-Za-z0-9_-]+|eyJ[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+)\b/g,
      "[REDACTED]",
    );
}

function getProfileSaveErrorDetails(error: unknown): ProfileSaveErrorDetails {
  const readString = (key: keyof ProfileSaveErrorDetails) => {
    if (typeof error === "string") {
      return key === "message" ? redactSensitiveErrorText(error) : undefined;
    }
    if (typeof error !== "object" || error === null) {
      return undefined;
    }
    const value = (error as Record<string, unknown>)[key];
    return typeof value === "string" && value.trim()
      ? redactSensitiveErrorText(value)
      : undefined;
  };

  return {
    name: readString("name"),
    message: readString("message"),
    code: readString("code"),
    details: readString("details"),
    hint: readString("hint"),
  };
}

async function mapProviderProfile(
  record: ProviderProfileRecord,
  email: string,
): Promise<ProviderProfile> {
  const imagePath = record.profile_image_url ?? "";
  const profileImageStoragePath =
    imagePath && !/^https?:\/\//i.test(imagePath) ? imagePath : undefined;
  return {
    fullName: record.full_name,
    businessName: record.business_name ?? "",
    email,
    phone: record.phone,
    location: record.location,
    categoryIds: record.category_ids ?? [],
    yearsExperience: record.years_experience ?? 0,
    biography: record.biography ?? "",
    serviceAreas: record.service_areas ?? [],
    availability:
      record.availability === "Unavailable" ? "Unavailable" : "Available",
    workingHours: record.working_hours ?? "",
    profileImageUrl: profileImageStoragePath
      ? await signedProviderMediaUrl(profileImageStoragePath)
      : imagePath,
    profileImageStoragePath,
  };
}

function getProviderJobStatus(status: BookingStatus): ProviderJobStatus | null {
  switch (status) {
    case "Pending":
      return "New request";
    case "Accepted":
    case "Rejected":
    case "In Progress":
    case "Completed":
      return status;
    case "Cancelled":
      return null;
  }
}

export function ProviderDemoProvider({ children }: { children: ReactNode }) {
  const {
    account,
    authenticatedRole,
    isAuthReady,
    isSupabaseAuthenticated,
  } = useDemoSession();
  const {
    bookings: sharedBookings,
    conversations: sharedConversations,
    providerProfiles: sharedProviderProfiles,
    providerPortfolios: sharedProviderPortfolios,
    marketplaceDataSaveError,
    updateBookingStatus,
    sendMessage: sendSharedMessage,
    markConversationRead: markSharedConversationRead,
    updateProviderProfile: updateSharedProviderProfile,
    saveProviderProject: saveSharedProviderProject,
    deleteProviderProject: deleteSharedProviderProject,
  } = useDemoMarketplace();
  const currentProviderId =
    account?.role === "worker"
      ? account.email === "david@example.com"
        ? "david-paints"
        : `provider-${account.email.toLowerCase()}`
      : "";
  const isRemoteProviderAccount =
    account?.role === "worker" && !account.isSampleAccount;
  const [remoteJobs, setRemoteJobs] = useState<ProviderJob[]>([]);
  const [remotePortfolio, setRemotePortfolio] = useState<
    ProviderPortfolioProject[]
  >([]);
  const [portfolioError, setPortfolioError] = useState<string | null>(null);
  const [portfolioStatus, setPortfolioStatus] = useState<
    "loading" | "ready" | "error"
  >(isRemoteProviderAccount ? "loading" : "ready");
  const [jobsStatus, setJobsStatus] = useState<"loading" | "ready" | "error">(
    isRemoteProviderAccount ? "loading" : "ready",
  );
  const [jobsError, setJobsError] = useState<string | null>(null);
  const [jobsRealtimeError, setJobsRealtimeError] = useState<string | null>(
    null,
  );
  const jobsLoadAttempt = useRef(0);
  const [localProfile, setLocalProfile] = useState<ProviderProfile>(() => ({
    ...demoProviderProfile,
    fullName: account?.role === "worker" ? account.fullName : demoProviderProfile.fullName,
    email: account?.role === "worker" ? account.email : demoProviderProfile.email,
    phone: account?.role === "worker" ? account.phone : demoProviderProfile.phone,
    businessName: account?.isSampleAccount ? demoProviderProfile.businessName : "",
    location: account?.isSampleAccount ? demoProviderProfile.location : "",
    categoryIds: account?.isSampleAccount ? demoProviderProfile.categoryIds : [],
    yearsExperience: account?.isSampleAccount ? demoProviderProfile.yearsExperience : 0,
    biography: account?.isSampleAccount ? demoProviderProfile.biography : "",
    serviceAreas: account?.isSampleAccount ? demoProviderProfile.serviceAreas : [],
    workingHours: account?.isSampleAccount ? demoProviderProfile.workingHours : "",
  }));
  const [supabaseProfile, setSupabaseProfile] =
    useState<ProviderProfile | null>(null);
  const [profileEmail, setProfileEmail] = useState(account?.email ?? "");
  const [profileLoadStatus, setProfileLoadStatus] = useState<
    "loading" | "ready" | "error"
  >(isRemoteProviderAccount ? "loading" : "ready");
  const [profileLoadError, setProfileLoadError] = useState<string | null>(null);
  const [profileSaveError, setProfileSaveError] = useState<string | null>(null);
  const [profileLoadAttempt, setProfileLoadAttempt] = useState(0);

  const reloadJobs = useCallback(async () => {
    const attempt = ++jobsLoadAttempt.current;
    setJobsError(null);
    if (!isRemoteProviderAccount) setJobsRealtimeError(null);
    if (!isRemoteProviderAccount) {
      setRemoteJobs([]);
      setJobsStatus("ready");
      return;
    }
    if (!isAuthReady || !isSupabaseAuthenticated || authenticatedRole !== "worker") {
      setRemoteJobs([]);
      setJobsStatus(isAuthReady ? "error" : "loading");
      if (isAuthReady) {
        setJobsError("Sign in with a provider account to load booking requests.");
      }
      return;
    }

    setJobsStatus("loading");
    setRemoteJobs([]);
    try {
      const {
        data: { user },
        error,
      } = await supabase.auth.getUser();
      if (error) throw error;
      if (!user) throw new Error("No active provider session was found.");
      const nextJobs = await loadProviderBookings();
      if (attempt !== jobsLoadAttempt.current) return;
      setRemoteJobs(nextJobs);
      setJobsStatus("ready");
    } catch (error) {
      if (attempt !== jobsLoadAttempt.current) return;
      setRemoteJobs([]);
      setJobsStatus("error");
      setJobsError(
        getFriendlyBackendError(
          error,
          "Provider booking requests could not be loaded.",
        ),
      );
    }
  }, [
    authenticatedRole,
    isAuthReady,
    isRemoteProviderAccount,
    isSupabaseAuthenticated,
  ]);

  useEffect(() => {
    void Promise.resolve().then(reloadJobs);
  }, [reloadJobs]);

  useEffect(() => {
    if (
      !isRemoteProviderAccount ||
      !isAuthReady ||
      !isSupabaseAuthenticated ||
      authenticatedRole !== "worker"
    ) {
      return;
    }
    let active = true;
    let channel: ReturnType<typeof supabase.channel> | null = null;
    void supabase.auth
      .getUser()
      .then(({ data, error }) => {
        if (!active) return;
        if (error || !data.user) {
          setJobsStatus("error");
          setJobsError(
            error?.message ?? "No active provider session was found.",
          );
          return;
        }
        channel = supabase
          .channel(`provider-bookings-${data.user.id}`)
          .on(
            "postgres_changes",
            {
              event: "*",
              schema: "public",
              table: "bookings",
              filter: `provider_id=eq.${data.user.id}`,
            },
            () => {
              void reloadJobs();
            },
          )
          .subscribe((state) => {
            if (state === "CHANNEL_ERROR" || state === "TIMED_OUT") {
              setJobsRealtimeError(
                "Live booking updates are unavailable. Reopen Jobs to refresh.",
              );
            } else if (state === "SUBSCRIBED") {
              setJobsRealtimeError(null);
            }
          });
      })
      .catch((error: unknown) => {
        if (!active) return;
        setJobsStatus("error");
        setJobsError(
          error instanceof Error
            ? error.message
            : "Live booking updates could not be connected.",
        );
      });
    return () => {
      active = false;
      if (channel) void supabase.removeChannel(channel);
    };
  }, [
    authenticatedRole,
    isAuthReady,
    isRemoteProviderAccount,
    isSupabaseAuthenticated,
    reloadJobs,
  ]);

  useEffect(() => {
    let active = true;
    if (!isRemoteProviderAccount) {
      return () => {
        active = false;
      };
    }

    if (!isAuthReady || !isSupabaseAuthenticated || authenticatedRole !== "worker") {
      return () => {
        active = false;
      };
    }

    void (async () => {
      await Promise.resolve();
      if (!active) {
        return;
      }
      setProfileLoadStatus("loading");
      setProfileLoadError(null);
      setSupabaseProfile(null);
      setPortfolioStatus("loading");
      setPortfolioError(null);
      const {
        data: { user },
        error: userError,
      } = await supabase.auth.getUser();
      if (userError) {
        throw userError;
      }
      if (!user) {
        throw new Error("No active Supabase session was found.");
      }
      if (!active) {
        return;
      }
      if (
        account?.email &&
        user.email?.toLowerCase() !== account.email.toLowerCase()
      ) {
        throw new Error("The active account does not match this provider session.");
      }

      const { data, error } = await supabase
        .from("provider_profiles")
        .select(providerProfileColumns)
        .eq("user_id", user.id)
        .maybeSingle();
      if (error) {
        throw error;
      }
      if (!active) {
        return;
      }
      const email = user.email ?? account?.email ?? "";
      setProfileEmail(email);
      setSupabaseProfile(
        data ? await mapProviderProfile(data as ProviderProfileRecord, email) : null,
      );
      setProfileLoadStatus("ready");
      try {
        setRemotePortfolio(await listProviderPortfolio(user.id));
        setPortfolioStatus("ready");
      } catch (portfolioLoadError) {
        setPortfolioStatus("error");
        setPortfolioError(
          portfolioLoadError instanceof Error
            ? portfolioLoadError.message
            : "Provider portfolio could not be loaded.",
        );
      }
    })().catch((error: unknown) => {
      if (!active) {
        return;
      }
      console.error("Failed to load the provider profile from Supabase.", error);
      const message =
        error instanceof Error ? error.message : "Please check your connection.";
      setProfileLoadError(
        `Your saved provider profile could not be loaded. ${message}`,
      );
      setProfileLoadStatus("error");
      setPortfolioStatus("error");
      setPortfolioError(
        error instanceof Error
          ? error.message
          : "Provider portfolio could not be loaded.",
      );
    });

    return () => {
      active = false;
    };
  }, [
    account,
    authenticatedRole,
    isAuthReady,
    isRemoteProviderAccount,
    isSupabaseAuthenticated,
    profileLoadAttempt,
  ]);

  const reloadPortfolio = useCallback(async () => {
    if (!isRemoteProviderAccount) {
      setRemotePortfolio([]);
      setPortfolioError(null);
      setPortfolioStatus("ready");
      return;
    }

    if (!isAuthReady || !isSupabaseAuthenticated || authenticatedRole !== "worker") {
      setPortfolioStatus(isAuthReady ? "error" : "loading");
      if (isAuthReady) {
        setPortfolioError("Sign in with a provider account to load your portfolio.");
      }
      return;
    }

    setPortfolioStatus("loading");
    setPortfolioError(null);
    try {
      const providerId = await getProviderUserId(account?.email);
      setRemotePortfolio(await listProviderPortfolio(providerId));
      setPortfolioStatus("ready");
    } catch (error) {
      setPortfolioStatus("error");
      setPortfolioError(
        error instanceof Error
          ? error.message
          : "Provider portfolio could not be loaded.",
      );
    }
  }, [
    account,
    authenticatedRole,
    isAuthReady,
    isRemoteProviderAccount,
    isSupabaseAuthenticated,
  ]);

  const fallbackProfile = currentProviderId
    ? sharedProviderProfiles[currentProviderId] ?? localProfile
    : localProfile;
  const profile = useMemo(
    () =>
      isRemoteProviderAccount
        ? {
            ...fallbackProfile,
            ...(supabaseProfile ?? {}),
            email: profileEmail || fallbackProfile.email,
          }
        : fallbackProfile,
    [fallbackProfile, isRemoteProviderAccount, profileEmail, supabaseProfile],
  );
  const [verificationStatus, setVerificationStatus] =
    useState<ProviderVerificationStatus>(
      account?.isSampleAccount ? "pending_review" : "not_submitted",
    );
  const [verificationRecord, setVerificationRecord] =
    useState<ProviderVerificationRecord | null>(null);
  const [verificationLoadState, setVerificationLoadState] = useState<
    "loading" | "ready" | "error"
  >(isRemoteProviderAccount ? "loading" : "ready");
  const [verificationLoadError, setVerificationLoadError] = useState<
    string | null
  >(null);
  const [verificationSubmitSuccess, setVerificationSubmitSuccess] = useState<
    string | null
  >(null);
  const [verificationLoadAttempt, setVerificationLoadAttempt] = useState(0);
  const verificationSubmissionInProgress = useRef(false);

  useEffect(() => {
    let active = true;
    let activeAwaitStage = "none";
    console.log("[verification-status-diagnostic] loader-effect-start");
    console.log(
      `[verification-status-diagnostic] loader-account-is-real-provider:${isRemoteProviderAccount}`,
    );
    console.log(
      `[verification-status-diagnostic] loader-auth-is-ready:${isAuthReady}`,
    );
    if (!isRemoteProviderAccount) {
      console.log(
        "[verification-status-diagnostic] loader-skip:non-remote-account",
      );
      return () => {
        active = false;
      };
    }
    if (!isAuthReady) {
      console.log(
        "[verification-status-diagnostic] loader-wait:auth-not-ready",
      );
      const readinessTimeout = setTimeout(() => {
        if (!active) {
          return;
        }
        console.log(
          "[verification-status-diagnostic] loader-final-state:error-auth-timeout",
        );
        setVerificationLoadState("error");
        setVerificationLoadError(
          "Authentication is taking longer than expected. Retry the status check.",
        );
      }, verificationRequestTimeoutMs);
      return () => {
        active = false;
        clearTimeout(readinessTimeout);
      };
    }

    console.log("[verification-status-diagnostic] loader-invocation-start");
    void (async () => {
      try {
        console.log("[verification-status-diagnostic] loader-run-start");
        if (!active) {
          console.log(
            "[verification-status-diagnostic] loader-aborted:inactive",
          );
          return;
        }
        console.log(
          "[verification-status-diagnostic] loader-active-check-passed",
        );
        setVerificationLoadState("loading");
        console.log(
          "[verification-status-diagnostic] loader-state-set:loading",
        );
        setVerificationLoadError(null);
        console.log("[verification-status-diagnostic] loader-error-cleared");
        setVerificationSubmitSuccess(null);
        console.log(
          "[verification-status-diagnostic] loader-submit-success-cleared",
        );
        const sessionIsAuthenticated = isSupabaseAuthenticated;
        console.log(
          `[verification-status-diagnostic] loader-session-ready:${sessionIsAuthenticated}`,
        );
        const appRoleIsProvider = authenticatedRole === "worker";
        console.log(
          `[verification-status-diagnostic] loader-app-role-is-provider:${appRoleIsProvider}`,
        );
        if (!sessionIsAuthenticated || !appRoleIsProvider) {
          console.log(
            "[verification-status-diagnostic] loader-final-state:error-auth-check",
          );
          setVerificationLoadState("error");
          console.log(
            "[verification-status-diagnostic] loader-state-set:error",
          );
          setVerificationLoadError(
            "Unable to verify your provider session. Sign in again and retry.",
          );
          console.log(
            "[verification-status-diagnostic] loader-error-message-set",
          );
          return;
        }
        console.log(
          "[verification-status-diagnostic] loader-auth-check-passed",
        );
      } catch (error: unknown) {
        if (!active) {
          return;
        }
        activeAwaitStage = "synchronous-loader-startup";
        console.log(
          "[verification-status-diagnostic] loader-startup-error",
        );
        logVerificationLookupError("loader-startup", error);
        setVerificationLoadState("error");
        setVerificationLoadError(
          error instanceof Error
            ? `Could not load your verification status. ${error.message}`
            : "Could not load your verification status. Please try again.",
        );
        return;
      }

      try {
        try {
          activeAwaitStage = "get-provider-user-id";
          console.log(
            "[verification-status-diagnostic] get-provider-user-id:start",
          );
          console.log(
            "[verification-status-diagnostic] await:get-provider-user-id:before",
          );
          await getProviderUserId(account?.email, true);
          console.log(
            "[verification-status-diagnostic] await:get-provider-user-id:after",
          );
          activeAwaitStage = "none";
          console.log(
            "[verification-status-diagnostic] get-provider-user-id:succeeded",
          );
        } catch (error) {
          console.log(
            "[verification-status-diagnostic] get-provider-user-id:failed",
          );
          throw error;
        }

        console.log(
          "[verification-status-diagnostic] provider-verification-status-query:started",
        );
        let statusResult;
        activeAwaitStage = "provider-verification-status-query";
        try {
          console.log(
            "[verification-status-diagnostic] await:status-view-query:before",
          );
          statusResult = await withVerificationRequestTimeout(
            async () => {
              console.log(
                "[verification-status-diagnostic] await:status-view-request:before",
              );
              const result = await supabase
                .from("provider_verification_status")
                .select("document_type,status,submitted_at")
                .order("submitted_at", { ascending: false })
                .limit(1)
                .maybeSingle();
              console.log(
                "[verification-status-diagnostic] await:status-view-request:after",
              );
              return result;
            },
            "Verification status request",
          );
          console.log(
            "[verification-status-diagnostic] await:status-view-query:after",
          );
          activeAwaitStage = "none";
        } catch (error) {
          console.log(
            "[verification-status-diagnostic] await:status-view-query:failed",
          );
          logVerificationLookupError("status-view-query", error);
          throw error;
        }
        const { data, error } = statusResult;
        if (error) {
          activeAwaitStage = "none";
          logVerificationLookupError("status-view-query", error);
          throw error;
        }
        if (!active) {
          return;
        }

        const record = data as VerificationDatabaseRecord | null;
        if (record) {
          console.log(
            "[verification-status-diagnostic] view-result:row",
          );
          console.log(
            "[verification-status-diagnostic] active-user-matches-request-owner:true",
          );
          if (!isIdentityDocumentType(record.document_type)) {
            throw new Error(
              "The verification request contains an unknown document type.",
            );
          }
          const mappedStatus = mapVerificationStatus(record.status);
          setVerificationStatus(mappedStatus);
          setVerificationRecord({
            documentType: record.document_type,
            legalName: "",
            demoAttachmentLabel:
              "Document securely stored in private verification storage.",
            submittedAt: record.submitted_at,
          });
          console.log(
            `[verification-status-diagnostic] final-state:${mappedStatus}`,
          );
        } else {
          console.log(
            "[verification-status-diagnostic] view-result:zero-rows",
          );
          console.log(
            "[verification-status-diagnostic] active-user-matches-request-owner:false",
          );
          setVerificationStatus("not_submitted");
          setVerificationRecord(null);
          console.log(
            "[verification-status-diagnostic] final-state:not_submitted",
          );
        }
        setVerificationLoadState("ready");
      } catch (error: unknown) {
        if (!active) {
          console.log("[verification-status-diagnostic] loader-aborted:inactive");
          return;
        }
        console.log(
          "[verification-status-diagnostic] final-state:error",
        );
        console.log(
          `[verification-status-diagnostic] loader-error-stage:${activeAwaitStage}`,
        );
        logVerificationLookupError("status-loader", error);
        setVerificationLoadState("error");
        setVerificationLoadError(
          error instanceof Error
            ? `Could not load your verification status. ${error.message}`
            : "Could not load your verification status. Please try again.",
        );
      }
    })();
    console.log("[verification-status-diagnostic] loader-invocation-returned");

    return () => {
      active = false;
      console.log("[verification-status-diagnostic] loader-effect-cleanup");
    };
  }, [
    account?.isSampleAccount,
    account?.email,
    authenticatedRole,
    isAuthReady,
    isRemoteProviderAccount,
    isSupabaseAuthenticated,
    verificationLoadAttempt,
  ]);
  const currentVerificationStatus =
    isRemoteProviderAccount
      ? verificationStatus
      : account?.isSampleAccount
        ? "pending_review"
        : verificationStatus;
  const currentVerificationLoadState = isRemoteProviderAccount
    ? verificationLoadState
    : "ready";
  const currentVerificationLoadError = isRemoteProviderAccount
    ? verificationLoadError
    : null;
  const refreshVerificationStatus = useCallback(() => {
    console.log("[verification-status-diagnostic] refresh-requested");
    setVerificationLoadAttempt((attempt) => attempt + 1);
  }, []);
  const portfolio = useMemo(
    () => {
      if (isRemoteProviderAccount) return remotePortfolio;
      return currentProviderId
        ? sharedProviderPortfolios[currentProviderId] ?? []
        : [];
    },
    [currentProviderId, isRemoteProviderAccount, remotePortfolio, sharedProviderPortfolios],
  );
  const sharedProviderJobs = useMemo<ProviderJob[]>(
    () =>
      sharedBookings.flatMap((booking) => {
        if (booking.providerId !== currentProviderId) {
          return [];
        }
        const status = getProviderJobStatus(booking.status);
        if (!status) {
          return [];
        }
        return [
          {
            id: booking.id,
            reference: booking.reference,
            customerName: booking.customerName,
            customerPhone: booking.customerPhone,
            customerEmail: booking.customerEmail,
            categoryId: booking.categoryId,
            description: booking.description,
            serviceAddress: booking.serviceAddress,
            preferredDate: booking.preferredDate,
            preferredTime: booking.preferredTime,
            instructions: booking.instructions,
            status,
            createdAt: booking.createdAt,
          },
        ];
      }),
    [currentProviderId, sharedBookings],
  );
  const jobs = isRemoteProviderAccount ? remoteJobs : sharedProviderJobs;
  const conversations = useMemo(
    () =>
      sharedConversations
        .filter((conversation) => conversation.providerId === currentProviderId)
        .map((conversation) => ({
          id: conversation.id,
          customerName: conversation.customerName,
          customerAvatarUrl: conversation.customerAvatarUrl,
          jobId: conversation.bookingId,
          unreadCount: conversation.unreadProviderCount,
          messages: conversation.messages,
        })),
    [currentProviderId, sharedConversations],
  );

  const saveProfile = useCallback(
    async (updatedProfile: ProviderProfile): Promise<boolean> => {
      setProfileSaveError(null);
      if (!isRemoteProviderAccount) {
        if (currentProviderId) {
          return updateSharedProviderProfile(currentProviderId, updatedProfile);
        }
        setLocalProfile(updatedProfile);
        return true;
      }

      try {
        if (!isSupabaseAuthenticated || authenticatedRole !== "worker") {
          throw new Error("Your provider session is no longer active.");
        }
        const {
          data: { user },
          error: userError,
        } = await supabase.auth.getUser();
        if (userError) {
          throw userError;
        }
        if (!user) {
          throw new Error("No active Supabase session was found.");
        }
        if (
          account?.email &&
          user.email?.toLowerCase() !== account.email.toLowerCase()
        ) {
          throw new Error("The active account does not match this provider session.");
        }

        const profileValues = {
          full_name: updatedProfile.fullName,
          business_name: updatedProfile.businessName,
          phone: updatedProfile.phone,
          location: updatedProfile.location,
          category_ids: updatedProfile.categoryIds,
          years_experience: updatedProfile.yearsExperience,
          biography: updatedProfile.biography,
          service_areas: updatedProfile.serviceAreas,
          availability: updatedProfile.availability,
          working_hours: updatedProfile.workingHours,
          profile_image_url:
            updatedProfile.profileImageStoragePath ?? updatedProfile.profileImageUrl,
        };
        const { data: updatedRow, error: updateError } = await supabase
          .from("provider_profiles")
          .update(profileValues)
          .eq("user_id", user.id)
          .select("user_id")
          .maybeSingle();
        if (updateError) {
          throw updateError;
        }

        if (!updatedRow) {
          const { data: existingRow, error: lookupError } = await supabase
            .from("provider_profiles")
            .select("user_id")
            .eq("user_id", user.id)
            .maybeSingle();
          if (lookupError) {
            throw lookupError;
          }
          if (existingRow) {
            throw new Error(
              "The provider profile exists but was not updated. Check its UPDATE permissions and row-level security policy.",
            );
          }

          const { error: insertError } = await supabase
            .from("provider_profiles")
            .insert({ user_id: user.id, ...profileValues });
          if (insertError) {
            throw insertError;
          }
        }
        const email = user.email ?? profileEmail;
        const previousImagePath = supabaseProfile?.profileImageStoragePath;
        if (
          previousImagePath &&
          previousImagePath !== updatedProfile.profileImageStoragePath
        ) {
          try {
            await deleteProviderProfileImage(previousImagePath);
          } catch (cleanupError) {
            console.error(
              "Provider profile was saved but previous image cleanup failed.",
              cleanupError,
            );
          }
        }
        setProfileEmail(email);
        setSupabaseProfile({ ...updatedProfile, email });
        setProfileLoadError(null);
        setProfileLoadStatus("ready");
        return true;
      } catch (error) {
        const errorDetails = getProfileSaveErrorDetails(error);
        console.error("Failed to save the provider profile to Supabase.", {
          error: errorDetails,
        });
        const errorMessage = [
          errorDetails.message,
          errorDetails.code ? `Code: ${errorDetails.code}` : undefined,
          errorDetails.details,
          errorDetails.hint,
        ]
          .filter((part): part is string => Boolean(part))
          .join(" ");
        const message =
          errorMessage || "An unexpected error occurred. Please try again.";
        setProfileSaveError(`Provider profile could not be saved. ${message}`);
        return false;
      }
    },
    [
      account,
      authenticatedRole,
      currentProviderId,
      isRemoteProviderAccount,
      isSupabaseAuthenticated,
      profileEmail,
      supabaseProfile,
      updateSharedProviderProfile,
    ],
  );

  const value = useMemo<ProviderDemoContextValue>(
    () => ({
      profile,
      updateProfile: async (changes) => {
        const updatedProfile = {
          ...profile,
          ...changes,
          ...(isRemoteProviderAccount
            ? { email: profileEmail || profile.email }
            : {}),
        };
        return saveProfile(updatedProfile);
      },
      profileSaveError,
      marketplaceDataSaveError,
      verificationStatus: currentVerificationStatus,
      verificationRecord,
      verificationLoadState: currentVerificationLoadState,
      verificationLoadError: currentVerificationLoadError,
      verificationSubmitSuccess,
      refreshVerificationStatus,
      submitVerification: async (documentType, legalName, asset) => {
        setVerificationSubmitSuccess(null);
        if (!isRemoteProviderAccount) {
          setVerificationRecord({
            documentType,
            legalName,
            demoAttachmentLabel:
              "Sample document placeholder (not an uploaded identity file)",
            submittedAt: new Date().toISOString(),
          });
          setVerificationStatus("pending_review");
          setVerificationSubmitSuccess(
            "Demo application submitted. No identity document was uploaded.",
          );
          return { ok: true };
        }

        if (verificationSubmissionInProgress.current) {
          return {
            ok: false,
            message: "Your verification document is already being submitted.",
          };
        }
        if (
          verificationRecord !== null ||
          (verificationLoadState === "ready" &&
            verificationStatus !== "not_submitted")
        ) {
          return {
            ok: false,
            message: "A verification request has already been submitted.",
          };
        }

        verificationSubmissionInProgress.current = true;
        let documentUploaded = false;
        try {
          const providerUserId = await getProviderUserId(account?.email);
          const mimeType = getVerificationMimeType(asset);
          if (!mimeType) {
            throw new Error("Choose a JPG, JPEG, PNG, or PDF document.");
          }

          const file = new File(asset.uri);
          const fileSize = asset.size ?? file.size;
          if (typeof fileSize !== "number" || !Number.isFinite(fileSize)) {
            throw new Error("The selected document's size could not be verified.");
          }
          if (fileSize <= 0) {
            throw new Error("The selected document is empty.");
          }
          if (fileSize > maxVerificationFileSizeBytes) {
            throw new Error("The selected document exceeds the 10 MB limit.");
          }

          const fileContents = await file.arrayBuffer();
          if (fileContents.byteLength > maxVerificationFileSizeBytes) {
            throw new Error("The selected document exceeds the 10 MB limit.");
          }
          if (fileContents.byteLength === 0) {
            throw new Error("The selected document is empty.");
          }

          const extensionByMimeType: Record<string, string> = {
            "image/jpeg": "jpg",
            "image/png": "png",
            "application/pdf": "pdf",
          };
          const storageFilePath = `${providerUserId}/${Date.now()}-${Math.random()
            .toString(36)
            .slice(2, 10)}.${extensionByMimeType[mimeType]}`;
          const { error: uploadError } = await supabase.storage
            .from(verificationBucket)
            .upload(storageFilePath, fileContents, {
              contentType: mimeType,
              upsert: false,
            });
          if (uploadError) {
            throw new Error(`Could not upload the selected document: ${uploadError.message}`);
          }
          documentUploaded = true;

          const { error: insertError } = await supabase
            .from("provider_verification_requests")
            .insert({
              provider_user_id: providerUserId,
              document_type: documentType,
              storage_file_path: storageFilePath,
            });
          if (insertError) {
            throw new Error(
              `Could not save your verification request: ${insertError.message}`,
            );
          }

          setVerificationRecord({
            documentType,
            legalName,
            demoAttachmentLabel:
              "Your identity document is stored in private verification storage.",
            submittedAt: new Date().toISOString(),
          });
          setVerificationStatus("pending_review");
          setVerificationLoadState("ready");
          setVerificationLoadError(null);
          setVerificationSubmitSuccess(
            "Your verification request was submitted successfully. Your document is stored in private verification storage.",
          );
          return { ok: true };
        } catch (error) {
          const message =
            error instanceof Error
              ? error.message
              : "An unexpected error occurred. Please try again.";
          return {
            ok: false,
            message: documentUploaded
              ? `${message} The document upload succeeded, but the request was not saved. The uploaded file remains in private storage and was not deleted; contact support before retrying.`
              : message,
          };
        } finally {
          verificationSubmissionInProgress.current = false;
        }
      },
      jobs,
      jobsStatus,
      jobsError,
      jobsRealtimeError,
      reloadJobs,
      isRemoteProviderAccount,
      updateJobStatus: async (jobId, status) => {
        if (isRemoteProviderAccount) {
          setJobsError(null);
          try {
            const {
              data: { user },
              error,
            } = await supabase.auth.getUser();
            if (error) throw error;
            if (!user) throw new Error("No active provider session was found.");
            await updateRemoteBookingStatus(
              jobId,
              status === "New request" ? "Pending" : status,
            );
            const databaseStatus = bookingStatusToDatabase(status);
            const nextStatus = toProviderJobStatus(databaseStatus);
            if (!nextStatus) {
              throw new Error("The requested provider booking status is invalid.");
            }
            jobsLoadAttempt.current += 1;
            setRemoteJobs((current) =>
              current.map((job) =>
                job.id === jobId ? { ...job, status: nextStatus } : job,
              ),
            );
            setJobsStatus("ready");
            return { ok: true };
          } catch (error) {
            const message =
              error instanceof Error
                ? error.message
                : "The booking status could not be updated.";
            setJobsError(
              message,
            );
            return { ok: false, message };
          }
        }
        const bookingStatus: BookingStatus =
          status === "New request" ? "Pending" : status;
        const saved = await updateBookingStatus(jobId, bookingStatus);
        return saved
          ? { ok: true }
          : {
              ok: false,
              message: "The demo booking status could not be saved to this device.",
            };
      },
      portfolio,
      portfolioError: isRemoteProviderAccount ? portfolioError : null,
      portfolioStatus: isRemoteProviderAccount ? portfolioStatus : "ready",
      reloadPortfolio,
      uploadProfileImage: async (asset) => {
        if (!isRemoteProviderAccount) {
          throw new Error("Profile image uploads require a real provider account.");
        }
        const providerId = await getProviderUserId(account?.email);
        return uploadProviderProfileImage(providerId, asset);
      },
      saveProject: async (project, projectId) => {
        if (isRemoteProviderAccount) {
          setPortfolioError(null);
          try {
            const providerId = await getProviderUserId(account?.email);
            await saveRemoteProviderProject(providerId, project, projectId);
            await reloadPortfolio();
            return true;
          } catch (error) {
            const message =
              error instanceof Error
                ? error.message
                : "Portfolio project could not be saved.";
            setPortfolioError(message);
            throw error instanceof Error ? error : new Error(message);
          }
        }
        if (currentProviderId) {
          return saveSharedProviderProject(
            currentProviderId,
            project,
            projectId,
          );
        }
        return false;
      },
      deleteProject: async (projectId) => {
        if (isRemoteProviderAccount) {
          setPortfolioError(null);
          try {
            await deleteRemoteProviderProject(projectId);
            await reloadPortfolio();
            return true;
          } catch (error) {
            setPortfolioError(
              error instanceof Error
                ? error.message
                : "Portfolio project could not be deleted.",
            );
            return false;
          }
        }
        if (currentProviderId) {
          return deleteSharedProviderProject(currentProviderId, projectId);
        }
        return false;
      },
      conversations,
      sendMessage: async (conversationId, text, attachment) => {
        if (isRemoteProviderAccount) {
          if (typeof attachment === "string") {
            throw new Error("Sample images cannot be sent to a real conversation.");
          }
          await sendRemoteMessage(conversationId, text, attachment);
          return true;
        }
        return sendSharedMessage(
          conversationId,
          "provider",
          text,
          typeof attachment === "string" ? attachment : undefined,
        );
      },
      markConversationRead: async (conversationId) => {
        if (isRemoteProviderAccount) {
          try {
            await markRemoteConversationRead(conversationId);
            return true;
          } catch (error) {
            console.error("Could not mark provider conversation read.", error);
            return false;
          }
        }
        return markSharedConversationRead(conversationId, "provider");
      },
      toggleAvailability: async () => {
        const availability: ProviderProfile["availability"] =
          profile.availability === "Available" ? "Unavailable" : "Available";
        const updatedProfile = {
          ...profile,
          availability,
        };
        return saveProfile(updatedProfile);
      },
    }),
    [
      conversations,
      currentProviderId,
      isRemoteProviderAccount,
      jobsError,
      jobsRealtimeError,
      jobsStatus,
      jobs,
      reloadJobs,
      deleteSharedProviderProject,
      markSharedConversationRead,
      portfolio,
      portfolioError,
      portfolioStatus,
      reloadPortfolio,
      profile,
      profileEmail,
      profileSaveError,
      marketplaceDataSaveError,
      refreshVerificationStatus,
      saveSharedProviderProject,
      saveProfile,
      sendSharedMessage,
      updateBookingStatus,
      verificationRecord,
      verificationStatus,
      verificationLoadState,
      verificationSubmitSuccess,
      currentVerificationStatus,
      currentVerificationLoadState,
      currentVerificationLoadError,
      account,
    ],
  );

  return (
    <ProviderDemoContext.Provider value={value}>
      {isRemoteProviderAccount && profileLoadStatus === "loading" ? (
        <View className="flex-1 items-center justify-center bg-homefix-background px-6">
          <ActivityIndicator color={colors.primary} />
          <Text className="mt-3 text-center text-sm text-homefix-muted">
            Loading your saved provider profile...
          </Text>
        </View>
      ) : (
        <View className="flex-1">
          {profileLoadError ? (
            <View className="border-b border-homefix-error bg-homefix-surface px-4 py-3">
              <Text className="text-sm text-homefix-error">
                {profileLoadError}
              </Text>
              <Pressable
                accessibilityRole="button"
                onPress={() => setProfileLoadAttempt((attempt) => attempt + 1)}
                className="mt-2 min-h-11 justify-center"
              >
                <Text className="text-sm font-bold text-homefix-primary">
                  Retry profile load
                </Text>
              </Pressable>
            </View>
          ) : null}
          {children}
        </View>
      )}
    </ProviderDemoContext.Provider>
  );
}

export function useProviderDemo() {
  const context = useContext(ProviderDemoContext);
  if (!context) {
    throw new Error("useProviderDemo must be used within ProviderDemoProvider.");
  }
  return context;
}
