import {
  createContext,
  useContext,
  useCallback,
  useEffect,
  useMemo,
  useState,
  useRef,
  type ReactNode,
} from "react";
import AsyncStorage from "@react-native-async-storage/async-storage";
import type {
  Booking,
  BookingStatus,
  ChatMessage,
  ServiceProvider,
} from "../../types/customer";
import {
  demoBookings,
  demoCustomer,
  demoProviders,
} from "../../data/customer-demo";
import {
  demoProviderProfile,
  providerDemoConversations,
  providerDemoJobs,
  providerDemoPortfolio,
} from "../../data/provider-demo";
import { supabase } from "../../lib/supabase";
import { getFriendlyBackendError } from "../../utils/backend-error";
import { useDemoSession } from "../demo-session/DemoSessionProvider";
import type {
  ProviderPortfolioProject,
  ProviderProfile,
} from "../../types/provider";
import {
  listProviderPortfolio,
  signedProviderMediaUrl,
} from "../provider/providerMediaService";
import {
  applyProviderRatings,
  selectPublicProviders,
  type ProviderRatingRecord,
} from "./marketplaceDomain";

export interface SharedDemoBooking extends Booking {
  customerId: string;
  customerName: string;
  customerAvatarUrl: string;
  customerPhone: string;
  customerEmail: string;
}

export interface SharedDemoConversation {
  id: string;
  providerId: string;
  customerId: string;
  customerName: string;
  customerAvatarUrl: string;
  bookingId?: string;
  messages: ChatMessage[];
  unreadCustomerCount: number;
  unreadProviderCount: number;
}

type NewSharedDemoBooking = Omit<
  Booking,
  "id" | "reference" | "status" | "createdAt"
> & {
  customerId: string;
  customerName: string;
  customerAvatarUrl: string;
  customerPhone: string;
  customerEmail: string;
};

type NewSharedDemoConversation = Omit<
  SharedDemoConversation,
  "id" | "messages" | "unreadCustomerCount" | "unreadProviderCount"
> & {
  id?: string;
  messages?: ChatMessage[];
  unreadCustomerCount?: number;
  unreadProviderCount?: number;
};

type NewProviderProject = Omit<ProviderPortfolioProject, "id">;

type MarketplaceDataStatus = "loading" | "ready" | "error";

type PersistedMarketplaceData = {
  version: 2;
  bookings: SharedDemoBooking[];
  conversations: SharedDemoConversation[];
  providerProfiles: Record<string, ProviderProfile>;
  providerPortfolios: Record<string, ProviderPortfolioProject[]>;
};

type LegacyProviderData = {
  version: 1;
  providerProfiles: Record<string, ProviderProfile>;
  providerPortfolios: Record<string, ProviderPortfolioProject[]>;
};

type DemoMarketplaceContextValue = {
  bookings: SharedDemoBooking[];
  conversations: SharedDemoConversation[];
  publicProviders: ServiceProvider[];
  publishedProviderLoadError: string | null;
  publishedVerificationLoadError: string | null;
  publishedPortfolioLoadError: string | null;
  providerProfiles: Record<string, ProviderProfile>;
  providerPortfolios: Record<string, ProviderPortfolioProject[]>;
  marketplaceDataStatus: MarketplaceDataStatus;
  marketplaceDataLoadError: string | null;
  marketplaceDataSaveError: string | null;
  retryMarketplaceDataLoad: () => void;
  createBooking: (booking: NewSharedDemoBooking) => Promise<SharedDemoBooking>;
  updateBookingStatus: (
    bookingId: string,
    status: BookingStatus,
  ) => Promise<boolean>;
  createConversation: (
    conversation: NewSharedDemoConversation,
  ) => Promise<string>;
  sendMessage: (
    conversationId: string,
    sender: ChatMessage["sender"],
    text: string,
    imageUrl?: string,
  ) => Promise<boolean>;
  markConversationRead: (
    conversationId: string,
    reader: ChatMessage["sender"],
  ) => Promise<boolean>;
  updateProviderProfile: (
    providerId: string,
    profile: ProviderProfile,
  ) => Promise<boolean>;
  saveProviderProject: (
    providerId: string,
    project: NewProviderProject,
    projectId?: string,
  ) => Promise<boolean>;
  deleteProviderProject: (
    providerId: string,
    projectId: string,
  ) => Promise<boolean>;
};

const DemoMarketplaceContext =
  createContext<DemoMarketplaceContextValue | null>(null);

const marketplaceStorageKey = "homefix.local-demo.marketplace-data.v2";
const legacyProviderDataStorageKey = "homefix.local-demo.provider-data.v1";
const publishedProviderColumns =
  "user_id,full_name,business_name,phone,location,category_ids,years_experience,biography,service_areas,availability,profile_image_url";

type PublishedProviderRecord = {
  user_id: string;
  full_name: string;
  business_name: string | null;
  phone: string | null;
  location: string;
  category_ids: string[];
  years_experience: number;
  biography: string;
  service_areas: string[];
  availability: string | null;
  profile_image_url: string | null;
};

async function mapPublishedProvider(
  record: PublishedProviderRecord,
): Promise<ServiceProvider> {
  const imagePath = record.profile_image_url ?? "";
  const profileImageUrl =
    imagePath && !/^https?:\/\//i.test(imagePath)
      ? await signedProviderMediaUrl(imagePath)
      : imagePath;
  return {
    id: record.user_id,
    fullName: record.full_name,
    businessName: record.business_name ?? undefined,
    categoryIds: record.category_ids ?? [],
    rating: 0,
    reviewCount: 0,
    isVerified: false,
    location: record.location,
    yearsExperience: record.years_experience ?? 0,
    isDemoVerified: false,
    availability: record.availability ?? "Availability not set",
    biography: record.biography ?? "",
    serviceAreas: record.service_areas ?? [],
    profileImageUrl,
    phone: record.phone ?? "",
  };
}

let demoIdSequence = 0;

function createDemoId(prefix: string) {
  demoIdSequence += 1;
  return `${prefix}-${Date.now()}-${demoIdSequence}`;
}

function createInitialProviderProfiles(): Record<string, ProviderProfile> {
  return {
    "david-paints": {
      ...demoProviderProfile,
      categoryIds: [...demoProviderProfile.categoryIds],
      serviceAreas: [...demoProviderProfile.serviceAreas],
    },
  };
}

function createInitialProviderPortfolios(): Record<
  string,
  ProviderPortfolioProject[]
> {
  return {
    "david-paints": providerDemoPortfolio.map((project) => ({ ...project })),
  };
}

type ProviderJobStatusForSeed =
  | "New request"
  | "Accepted"
  | "Rejected"
  | "In Progress"
  | "Completed"
  | "Cancelled";

function getProviderJobStatus(status: ProviderJobStatusForSeed): BookingStatus {
  return status === "New request" ? "Pending" : status;
}

function createInitialBookings() {
  const bookings: SharedDemoBooking[] = demoBookings.map((booking) => ({
    ...booking,
    customerId: demoCustomer.email,
    customerName: demoCustomer.fullName,
    customerAvatarUrl: demoCustomer.avatarUrl,
    customerPhone: demoCustomer.phone,
    customerEmail: demoCustomer.email,
  }));
  const bookingIdByProviderJobId = new Map<string, string>();

  for (const job of providerDemoJobs) {
    const existing = bookings.find(
      (booking) =>
        booking.providerId === "david-paints" &&
        booking.categoryId === job.categoryId &&
        booking.description === job.description,
    );
    if (existing) {
      bookingIdByProviderJobId.set(job.id, existing.id);
      continue;
    }

    bookingIdByProviderJobId.set(job.id, job.id);
    bookings.push({
      id: job.id,
      reference: job.reference,
      providerId: "david-paints",
      categoryId: job.categoryId,
      description: job.description,
      serviceAddress: job.serviceAddress,
      preferredDate: job.preferredDate,
      preferredTime: job.preferredTime,
      instructions: job.instructions,
      status: getProviderJobStatus(job.status),
      createdAt: job.createdAt,
      customerId: job.customerEmail,
      customerName: job.customerName,
      customerAvatarUrl:
        job.customerEmail === demoCustomer.email
          ? demoCustomer.avatarUrl
          : "",
      customerPhone: job.customerPhone,
      customerEmail: job.customerEmail,
    });
  }

  return { bookings, bookingIdByProviderJobId };
}

function mergeSeedConversation(
  conversations: SharedDemoConversation[],
  conversation: SharedDemoConversation,
) {
  const existing = conversations.find(
    (item) =>
      item.providerId === conversation.providerId &&
      item.customerId === conversation.customerId &&
      item.bookingId === conversation.bookingId,
  );
  if (!existing) {
    conversations.push(conversation);
    return;
  }

  const messages = [...existing.messages];
  for (const message of conversation.messages) {
    if (!messages.some((item) => item.id === message.id)) {
      messages.push(message);
    }
  }
  existing.messages = messages;
  existing.unreadCustomerCount = Math.max(
    existing.unreadCustomerCount,
    conversation.unreadCustomerCount,
  );
  existing.unreadProviderCount = Math.max(
    existing.unreadProviderCount,
    conversation.unreadProviderCount,
  );
}

function createInitialConversations(
  bookingIdByProviderJobId: Map<string, string>,
): SharedDemoConversation[] {
  const conversations: SharedDemoConversation[] = [
    {
      id: "conversation-adaeze",
      providerId: "ada-plumbing",
      customerId: demoCustomer.email,
      customerName: demoCustomer.fullName,
      customerAvatarUrl: demoCustomer.avatarUrl,
      bookingId: "booking-demo-accepted",
      unreadCustomerCount: 1,
      unreadProviderCount: 0,
      messages: [
        {
          id: "message-ada-1",
          sender: "provider",
          text: "Hello Chioma, I can inspect the tap on Sunday morning.",
          sentAt: "9:14 AM",
        },
        {
          id: "message-ada-2",
          sender: "customer",
          text: "Thank you. Please call when you arrive.",
          sentAt: "9:22 AM",
        },
        {
          id: "message-ada-3",
          sender: "provider",
          text: "Of course, I will.",
          sentAt: "9:25 AM",
        },
      ],
    },
    {
      id: "conversation-david",
      providerId: "david-paints",
      customerId: demoCustomer.email,
      customerName: demoCustomer.fullName,
      customerAvatarUrl: demoCustomer.avatarUrl,
      unreadCustomerCount: 0,
      unreadProviderCount: 0,
      messages: [
        {
          id: "message-david-1",
          sender: "provider",
          text: "I can bring colour samples when I visit.",
          sentAt: "Yesterday",
        },
      ],
    },
  ];

  const providerJobsById = new Map(providerDemoJobs.map((job) => [job.id, job]));
  for (const seeded of providerDemoConversations) {
    const job = seeded.jobId ? providerJobsById.get(seeded.jobId) : undefined;
    const customerId = job?.customerEmail ?? `${seeded.id}@local-demo`;
    const bookingId = seeded.jobId
      ? bookingIdByProviderJobId.get(seeded.jobId)
      : undefined;
    mergeSeedConversation(conversations, {
      id: seeded.id,
      providerId: "david-paints",
      customerId,
      customerName: seeded.customerName,
      customerAvatarUrl: seeded.customerAvatarUrl,
      bookingId,
      messages: seeded.messages,
      unreadCustomerCount: 0,
      unreadProviderCount: seeded.unreadCount,
    });
  }
  return conversations;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function isStringArray(value: unknown): value is string[] {
  return Array.isArray(value) && value.every((item) => typeof item === "string");
}

function isProviderProfile(value: unknown): value is ProviderProfile {
  return (
    isRecord(value) &&
    typeof value.fullName === "string" &&
    typeof value.businessName === "string" &&
    typeof value.email === "string" &&
    typeof value.phone === "string" &&
    typeof value.location === "string" &&
    isStringArray(value.categoryIds) &&
    typeof value.yearsExperience === "number" &&
    typeof value.biography === "string" &&
    isStringArray(value.serviceAreas) &&
    (value.availability === "Available" ||
      value.availability === "Unavailable") &&
    typeof value.workingHours === "string" &&
    typeof value.profileImageUrl === "string"
  );
}

function isProviderProfileMap(
  value: unknown,
): value is Record<string, ProviderProfile> {
  return isRecord(value) && Object.values(value).every(isProviderProfile);
}

function isProviderProject(value: unknown): value is ProviderPortfolioProject {
  return (
    isRecord(value) &&
    typeof value.id === "string" &&
    typeof value.title === "string" &&
    typeof value.categoryId === "string" &&
    typeof value.description === "string" &&
    typeof value.imageUrl === "string" &&
    (value.mediaItems === undefined ||
      (Array.isArray(value.mediaItems) &&
        value.mediaItems.every(
          (item) =>
            isRecord(item) &&
            typeof item.id === "string" &&
            typeof item.uri === "string" &&
            (item.mediaType === "image" || item.mediaType === "video") &&
            (item.source === "sample" || item.source === "gallery") &&
            (item.fileName === undefined || typeof item.fileName === "string") &&
            (item.fileSizeBytes === undefined ||
              (typeof item.fileSizeBytes === "number" &&
                Number.isFinite(item.fileSizeBytes) &&
                item.fileSizeBytes >= 0)) &&
            (item.durationMs === undefined ||
              (typeof item.durationMs === "number" &&
                Number.isFinite(item.durationMs) &&
                item.durationMs >= 0)) &&
            (item.isPersistedLocally === undefined ||
              typeof item.isPersistedLocally === "boolean"),
        )))
  );
}

function isProviderPortfolioMap(
  value: unknown,
): value is Record<string, ProviderPortfolioProject[]> {
  return (
    isRecord(value) &&
    Object.values(value).every(
      (projects) => Array.isArray(projects) && projects.every(isProviderProject),
    )
  );
}

function isSharedDemoBooking(value: unknown): value is SharedDemoBooking {
  return (
    isRecord(value) &&
    typeof value.id === "string" &&
    typeof value.reference === "string" &&
    typeof value.providerId === "string" &&
    typeof value.categoryId === "string" &&
    typeof value.description === "string" &&
    typeof value.serviceAddress === "string" &&
    typeof value.preferredDate === "string" &&
    typeof value.preferredTime === "string" &&
    typeof value.instructions === "string" &&
    typeof value.createdAt === "string" &&
    (value.status === "Pending" ||
      value.status === "Accepted" ||
      value.status === "Rejected" ||
      value.status === "In Progress" ||
      value.status === "Completed" ||
      value.status === "Cancelled") &&
    typeof value.customerId === "string" &&
    typeof value.customerName === "string" &&
    typeof value.customerAvatarUrl === "string" &&
    typeof value.customerPhone === "string" &&
    typeof value.customerEmail === "string"
  );
}

function isChatMessage(value: unknown): value is ChatMessage {
  return (
    isRecord(value) &&
    typeof value.id === "string" &&
    (value.sender === "customer" || value.sender === "provider") &&
    typeof value.text === "string" &&
    typeof value.sentAt === "string" &&
    (value.imageUrl === undefined || typeof value.imageUrl === "string")
  );
}

function isSharedDemoConversation(
  value: unknown,
): value is SharedDemoConversation {
  return (
    isRecord(value) &&
    typeof value.id === "string" &&
    typeof value.providerId === "string" &&
    typeof value.customerId === "string" &&
    typeof value.customerName === "string" &&
    typeof value.customerAvatarUrl === "string" &&
    (value.bookingId === undefined || typeof value.bookingId === "string") &&
    Array.isArray(value.messages) &&
    value.messages.every(isChatMessage) &&
    typeof value.unreadCustomerCount === "number" &&
    typeof value.unreadProviderCount === "number"
  );
}

function parseLegacyProviderData(serialized: string): LegacyProviderData {
  const parsed: unknown = JSON.parse(serialized);
  if (
    !isRecord(parsed) ||
    parsed.version !== 1 ||
    !isProviderProfileMap(parsed.providerProfiles) ||
    !isProviderPortfolioMap(parsed.providerPortfolios)
  ) {
    throw new Error("Saved local provider demo data has an invalid format.");
  }
  return {
    version: 1,
    providerProfiles: parsed.providerProfiles,
    providerPortfolios: parsed.providerPortfolios,
  };
}

function parsePersistedMarketplaceData(
  serialized: string,
): PersistedMarketplaceData {
  const parsed: unknown = JSON.parse(serialized);
  if (
    !isRecord(parsed) ||
    parsed.version !== 2 ||
    !Array.isArray(parsed.bookings) ||
    !parsed.bookings.every(isSharedDemoBooking) ||
    !Array.isArray(parsed.conversations) ||
    !parsed.conversations.every(isSharedDemoConversation) ||
    !isProviderProfileMap(parsed.providerProfiles) ||
    !isProviderPortfolioMap(parsed.providerPortfolios)
  ) {
    throw new Error("Saved local marketplace data has an invalid format.");
  }
  return {
    version: 2,
    bookings: parsed.bookings,
    conversations: parsed.conversations,
    providerProfiles: parsed.providerProfiles,
    providerPortfolios: parsed.providerPortfolios,
  };
}

export function DemoMarketplaceProvider({
  children,
}: {
  children: ReactNode;
}) {
  const {
    authenticatedRole,
    isAuthReady,
    isSupabaseAuthenticated,
  } = useDemoSession();
  const [seedData] = useState(() => {
    const { bookings: initialBookings, bookingIdByProviderJobId } =
      createInitialBookings();
    return {
      bookings: initialBookings,
      conversations: createInitialConversations(bookingIdByProviderJobId),
    };
  });
  const [bookings, setBookings] = useState<SharedDemoBooking[]>(
    seedData.bookings,
  );
  const [conversations, setConversations] = useState<
    SharedDemoConversation[]
  >(seedData.conversations);
  const [providerProfiles, setProviderProfiles] = useState<
    Record<string, ProviderProfile>
  >(createInitialProviderProfiles);
  const [providerPortfolios, setProviderPortfolios] = useState<
    Record<string, ProviderPortfolioProject[]>
  >(createInitialProviderPortfolios);
  const bookingsRef = useRef(bookings);
  const conversationsRef = useRef(conversations);
  const providerProfilesRef = useRef(providerProfiles);
  const providerPortfoliosRef = useRef(providerPortfolios);
  const [marketplaceDataStatus, setMarketplaceDataStatus] =
    useState<MarketplaceDataStatus>("loading");
  const [marketplaceDataLoadError, setMarketplaceDataLoadError] =
    useState<string | null>(null);
  const [marketplaceDataSaveError, setMarketplaceDataSaveError] =
    useState<string | null>(null);
  const [publishedProviders, setPublishedProviders] = useState<ServiceProvider[]>(
    [],
  );
  const [publishedProviderPortfolios, setPublishedProviderPortfolios] = useState<
    Record<string, ProviderPortfolioProject[]>
  >({});
  const [publishedProviderLoadError, setPublishedProviderLoadError] =
    useState<string | null>(null);
  const [publishedVerificationLoadError, setPublishedVerificationLoadError] =
    useState<string | null>(null);
  const [publishedPortfolioLoadError, setPublishedPortfolioLoadError] =
    useState<string | null>(null);
  const marketplaceDataWriteQueue = useRef<Promise<void>>(Promise.resolve());
  const hasVerifiedCustomerSession =
    isAuthReady &&
    isSupabaseAuthenticated &&
    authenticatedRole === "customer";

  useEffect(() => {
    let active = true;
    let channel: ReturnType<typeof supabase.channel> | undefined;
    if (!isAuthReady) {
      return () => {
        active = false;
      };
    }
    if (!isSupabaseAuthenticated || authenticatedRole !== "customer") {
      return () => {
        active = false;
      };
    }

    const reloadPublishedProviders = async () => {
      const { data, error } = await supabase
        .from("provider_profiles")
        .select(publishedProviderColumns)
        .eq("is_published", true);
      if (error) throw error;
      const providers = await Promise.all(
        (data ?? []).map((record) =>
          mapPublishedProvider(record as PublishedProviderRecord),
        ),
      );
      if (!active) return;

      let verifiedProviders = providers.map((provider) => ({
        ...provider,
        isVerified: false,
      }));
      if (providers.length) {
        try {
          const { data: verificationData, error: verificationError } =
            await supabase.rpc("get_published_provider_verification_statuses", {
              p_provider_ids: providers.map((provider) => provider.id),
            });
          if (verificationError) throw verificationError;
          if (!Array.isArray(verificationData)) {
            throw new Error("Supabase returned an invalid provider verification list.");
          }

          const verificationByProviderId = new Map<string, boolean>();
          for (const row of verificationData) {
            if (
              typeof row !== "object" ||
              row === null ||
              !("provider_id" in row) ||
              typeof row.provider_id !== "string" ||
              !("is_verified" in row) ||
              typeof row.is_verified !== "boolean"
            ) {
              throw new Error("Supabase returned an invalid provider verification record.");
            }
            verificationByProviderId.set(row.provider_id, row.is_verified);
          }
          verifiedProviders = providers.map((provider) => ({
            ...provider,
            isVerified: verificationByProviderId.get(provider.id) === true,
          }));
          setPublishedVerificationLoadError(null);
        } catch (error: unknown) {
          if (!active) return;
          setPublishedVerificationLoadError(
            getFriendlyBackendError(
              error,
              "Provider verification status could not be confirmed.",
            ),
          );
        }
      } else {
        setPublishedVerificationLoadError(null);
      }

      if (!active) return;
      setPublishedProviders(verifiedProviders);
      setPublishedProviderLoadError(null);
      if (!providers.length) return;

      try {
        const { data: reviewData, error: reviewError } = await supabase
          .from("provider_reviews")
          .select("provider_id,rating")
          .in("provider_id", providers.map((provider) => provider.id))
          .eq("is_visible", true);
        if (reviewError) throw reviewError;
        if (!active) return;

        const reviews = (reviewData ?? []) as ProviderRatingRecord[];
        setPublishedProviders(applyProviderRatings(verifiedProviders, reviews));
      } catch (error: unknown) {
        if (!active) return;
        setPublishedProviderLoadError(
          getFriendlyBackendError(
            error,
            "Published provider ratings could not be loaded.",
          ),
        );
      }
    };

    void (async () => {
      const {
        data: { user },
        error: userError,
      } = await supabase.auth.getUser();
      if (userError) {
        throw userError;
      }
      if (!user) {
        throw new Error("No active Supabase customer session was found.");
      }
      if (!active) {
        return;
      }
      channel = supabase
        .channel(`published-providers:${user.id}`)
        .on(
          "postgres_changes",
          {
            event: "*",
            schema: "public",
            table: "provider_profiles",
          },
          () => {
            void reloadPublishedProviders().catch((error: unknown) => {
              if (!active) return;
              setPublishedProviderLoadError(
                getFriendlyBackendError(
                  error,
                  "Published provider profiles could not be refreshed.",
                ),
              );
            });
          },
        )
        .on(
          "postgres_changes",
          {
            event: "*",
            schema: "public",
            table: "provider_portfolio_projects",
          },
          () => {
            void reloadPublishedProviders().catch((error: unknown) => {
              if (!active) return;
              setPublishedProviderLoadError(
                getFriendlyBackendError(
                  error,
                  "Published provider portfolios could not be refreshed.",
                ),
              );
            });
          },
        )
        .subscribe();
      await reloadPublishedProviders();
    })().catch((error: unknown) => {
      if (!active) {
        return;
      }
      setPublishedProviderLoadError(
        getFriendlyBackendError(
          error,
          "Published provider profiles could not be loaded.",
        ),
      );
    });

    return () => {
      active = false;
      if (channel) void supabase.removeChannel(channel);
    };
  }, [authenticatedRole, isAuthReady, isSupabaseAuthenticated]);

  useEffect(() => {
    let active = true;
    if (!hasVerifiedCustomerSession || !publishedProviders.length) {
      return () => {
        active = false;
      };
    }

    void Promise.all(
      publishedProviders.map(async (provider) => {
        try {
          return {
            providerId: provider.id,
            projects: await listProviderPortfolio(provider.id),
            error: null as Error | null,
          };
        } catch (error) {
          return {
            providerId: provider.id,
            projects: [],
            error:
              error instanceof Error
                ? error
                : new Error("Unknown portfolio loading error."),
          };
        }
      }),
    ).then((results) => {
      if (!active) return;

      setPublishedProviderPortfolios(
        Object.fromEntries(
          results.map(({ providerId, projects }) => [providerId, projects]),
        ),
      );
      const failedResult = results.find((result) => result.error !== null);
      if (failedResult) {
        console.error(
          "Could not load a published provider portfolio.",
          failedResult.error,
        );
        setPublishedPortfolioLoadError(
          `A published provider portfolio could not be loaded. ${failedResult.error?.message}`,
        );
      } else {
        setPublishedPortfolioLoadError(null);
      }
    });

    return () => {
      active = false;
    };
  }, [hasVerifiedCustomerSession, publishedProviders]);

  const loadMarketplaceData =
    useCallback(async (): Promise<PersistedMarketplaceData> => {
    const [serialized, legacySerialized] = await Promise.all([
      AsyncStorage.getItem(marketplaceStorageKey),
      AsyncStorage.getItem(legacyProviderDataStorageKey),
    ]);
    const profiles = createInitialProviderProfiles();
    const portfolios = createInitialProviderPortfolios();
    if (serialized !== null) {
      const saved = parsePersistedMarketplaceData(serialized);
      Object.assign(profiles, saved.providerProfiles);
      Object.assign(portfolios, saved.providerPortfolios);
      return {
        ...saved,
        providerProfiles: profiles,
        providerPortfolios: portfolios,
      };
    }

    const { bookings: initialBookings, bookingIdByProviderJobId } =
      createInitialBookings();
    const migrated: PersistedMarketplaceData = {
      version: 2,
      bookings: initialBookings,
      conversations: createInitialConversations(bookingIdByProviderJobId),
      providerProfiles: profiles,
      providerPortfolios: portfolios,
    };
    if (legacySerialized !== null) {
      const legacy = parseLegacyProviderData(legacySerialized);
      Object.assign(migrated.providerProfiles, legacy.providerProfiles);
      Object.assign(migrated.providerPortfolios, legacy.providerPortfolios);
      await AsyncStorage.setItem(
        marketplaceStorageKey,
        JSON.stringify(migrated),
      );
    }
    return migrated;
  }, []);

  const applyMarketplaceData = useCallback((data: PersistedMarketplaceData) => {
    bookingsRef.current = data.bookings;
    conversationsRef.current = data.conversations;
    providerProfilesRef.current = data.providerProfiles;
    providerPortfoliosRef.current = data.providerPortfolios;
    setBookings(data.bookings);
    setConversations(data.conversations);
    setProviderProfiles(data.providerProfiles);
    setProviderPortfolios(data.providerPortfolios);
    setMarketplaceDataStatus("ready");
  }, []);

  const reportMarketplaceDataLoadError = useCallback((error: unknown) => {
    console.error("Failed to load local marketplace demo data.", error);
    setMarketplaceDataLoadError(
      "Local marketplace demo data could not be loaded. Saved profiles, bookings, and conversations are unavailable until loading succeeds.",
    );
    setMarketplaceDataStatus("error");
  }, []);

  const persistMarketplaceData = useCallback(
    async (data: PersistedMarketplaceData): Promise<boolean> => {
      const serialized = JSON.stringify(data);
      const write = marketplaceDataWriteQueue.current.then(
        () => AsyncStorage.setItem(marketplaceStorageKey, serialized),
        () => AsyncStorage.setItem(marketplaceStorageKey, serialized),
      );
      marketplaceDataWriteQueue.current = write;
      try {
        await write;
        setMarketplaceDataSaveError(null);
        return true;
      } catch (error) {
        console.error("Failed to save local marketplace demo data.", error);
        setMarketplaceDataSaveError(
          "Local marketplace demo changes could not be saved to this device.",
        );
        return false;
      }
    },
    [],
  );

  const commitMarketplaceData = useCallback(
    (data: PersistedMarketplaceData) => {
      bookingsRef.current = data.bookings;
      conversationsRef.current = data.conversations;
      providerProfilesRef.current = data.providerProfiles;
      providerPortfoliosRef.current = data.providerPortfolios;
      setBookings(data.bookings);
      setConversations(data.conversations);
      setProviderProfiles(data.providerProfiles);
      setProviderPortfolios(data.providerPortfolios);
      return persistMarketplaceData(data);
    },
    [persistMarketplaceData],
  );

  useEffect(() => {
    let active = true;
    void loadMarketplaceData()
      .then((data) => {
        if (active) {
          applyMarketplaceData(data);
        }
      })
      .catch((error: unknown) => {
        if (active) {
          reportMarketplaceDataLoadError(error);
        }
      });
    return () => {
      active = false;
    };
  }, [
    applyMarketplaceData,
    loadMarketplaceData,
    reportMarketplaceDataLoadError,
  ]);

  const publicProviders = useMemo(
    () => {
      if (hasVerifiedCustomerSession) {
        return selectPublicProviders(true, [], publishedProviders);
      }
      if (marketplaceDataStatus !== "ready") {
        return [];
      }

      const demoList = demoProviders.map((provider) => {
        const profile = providerProfiles[provider.id];
        if (!profile) {
          return provider;
        }
        return {
          ...provider,
          fullName: profile.fullName,
          businessName: profile.businessName || undefined,
          categoryIds: profile.categoryIds,
          location: profile.location,
          yearsExperience: profile.yearsExperience,
          availability: profile.availability,
          biography: profile.biography,
          serviceAreas: profile.serviceAreas,
          profileImageUrl: profile.profileImageUrl,
          phone: profile.phone,
        };
      });
      return selectPublicProviders(false, demoList, publishedProviders);
    },
    [
      hasVerifiedCustomerSession,
      marketplaceDataStatus,
      providerProfiles,
      publishedProviders,
    ],
  );

  const value = useMemo<DemoMarketplaceContextValue>(
    () => ({
      bookings,
      conversations,
      publicProviders,
      publishedProviderLoadError: hasVerifiedCustomerSession
        ? publishedProviderLoadError
        : null,
      publishedVerificationLoadError: hasVerifiedCustomerSession
        ? publishedVerificationLoadError
        : null,
      publishedPortfolioLoadError: hasVerifiedCustomerSession
        ? publishedPortfolioLoadError
        : null,
      providerProfiles,
      providerPortfolios: {
        ...providerPortfolios,
        ...(hasVerifiedCustomerSession ? publishedProviderPortfolios : {}),
      },
      marketplaceDataStatus,
      marketplaceDataLoadError,
      marketplaceDataSaveError,
      retryMarketplaceDataLoad: () => {
        setMarketplaceDataStatus("loading");
        setMarketplaceDataLoadError(null);
        void loadMarketplaceData()
          .then(applyMarketplaceData)
          .catch(reportMarketplaceDataLoadError);
      },
      createBooking: async (booking) => {
        if (marketplaceDataStatus !== "ready") {
          throw new Error("Local marketplace data is not ready.");
        }
        const time = Date.now();
        const sequence = ++demoIdSequence;
        const created: SharedDemoBooking = {
          ...booking,
          id: `booking-${time}-${sequence}`,
          reference: `HF-DEMO-${String(time).slice(-6)}${sequence}`,
          status: "Pending",
          createdAt: new Date(time).toISOString(),
        };
        const saved = await commitMarketplaceData({
          version: 2,
          bookings: [created, ...bookingsRef.current],
          conversations: conversationsRef.current,
          providerProfiles: providerProfilesRef.current,
          providerPortfolios: providerPortfoliosRef.current,
        });
        if (!saved) {
          throw new Error("Local booking changes could not be saved.");
        }
        return created;
      },
      updateBookingStatus: async (bookingId, status) => {
        const current = bookingsRef.current;
        if (!current.some((booking) => booking.id === bookingId)) {
          return false;
        }
        return commitMarketplaceData({
          version: 2,
          bookings: current.map((booking) =>
            booking.id === bookingId ? { ...booking, status } : booking,
          ),
          conversations: conversationsRef.current,
          providerProfiles: providerProfilesRef.current,
          providerPortfolios: providerPortfoliosRef.current,
        });
      },
      createConversation: async (conversation) => {
        if (marketplaceDataStatus !== "ready") {
          throw new Error("Local marketplace data is not ready.");
        }
        const existing = conversationsRef.current.find(
          (item) =>
            item.providerId === conversation.providerId &&
            item.customerId === conversation.customerId &&
            (conversation.bookingId
              ? item.bookingId === conversation.bookingId
              : !item.bookingId),
        );
        if (existing) {
          return existing.id;
        }

        const id =
          conversation.id ??
          (conversation.bookingId
            ? `conversation-${conversation.bookingId}`
            : createDemoId("conversation"));
        const created: SharedDemoConversation = {
          ...conversation,
          id,
          messages: conversation.messages ?? [],
          unreadCustomerCount: conversation.unreadCustomerCount ?? 0,
          unreadProviderCount: conversation.unreadProviderCount ?? 0,
        };
        const saved = await commitMarketplaceData({
          version: 2,
          bookings: bookingsRef.current,
          conversations: [created, ...conversationsRef.current],
          providerProfiles: providerProfilesRef.current,
          providerPortfolios: providerPortfoliosRef.current,
        });
        if (!saved) {
          throw new Error("Local conversation changes could not be saved.");
        }
        return id;
      },
      sendMessage: async (conversationId, sender, text, imageUrl) => {
        if (!conversationsRef.current.some((item) => item.id === conversationId)) {
          return false;
        }
        const message: ChatMessage = {
          id: createDemoId("message"),
          sender,
          text,
          imageUrl,
          sentAt: new Date().toLocaleTimeString([], {
            hour: "numeric",
            minute: "2-digit",
          }),
        };
        const updated = conversationsRef.current.map((conversation) =>
            conversation.id === conversationId
              ? {
                  ...conversation,
                  messages: [...conversation.messages, message],
                  unreadCustomerCount:
                    sender === "provider"
                      ? conversation.unreadCustomerCount + 1
                      : conversation.unreadCustomerCount,
                  unreadProviderCount:
                    sender === "customer"
                      ? conversation.unreadProviderCount + 1
                      : conversation.unreadProviderCount,
                }
              : conversation,
          );
        return commitMarketplaceData({
          version: 2,
          bookings: bookingsRef.current,
          conversations: updated,
          providerProfiles: providerProfilesRef.current,
          providerPortfolios: providerPortfoliosRef.current,
        });
      },
      markConversationRead: async (conversationId, reader) => {
        const current = conversationsRef.current;
        const hasUnread = current.some(
          (conversation) =>
            conversation.id === conversationId &&
            (reader === "customer"
              ? conversation.unreadCustomerCount > 0
              : conversation.unreadProviderCount > 0),
        );
        if (!hasUnread) {
          return true;
        }
        const updated = current.map((conversation) =>
            conversation.id === conversationId
              ? {
                  ...conversation,
                  unreadCustomerCount:
                    reader === "customer" ? 0 : conversation.unreadCustomerCount,
                  unreadProviderCount:
                    reader === "provider" ? 0 : conversation.unreadProviderCount,
                }
              : conversation,
          );
        return commitMarketplaceData({
          version: 2,
          bookings: bookingsRef.current,
          conversations: updated,
          providerProfiles: providerProfilesRef.current,
          providerPortfolios: providerPortfoliosRef.current,
        });
      },
      updateProviderProfile: async (providerId, profile) => {
        if (marketplaceDataStatus !== "ready") {
          return false;
        }
        const profiles: Record<string, ProviderProfile> = {
          ...providerProfilesRef.current,
          [providerId]: profile,
        };
        return commitMarketplaceData({
          version: 2,
          bookings: bookingsRef.current,
          conversations: conversationsRef.current,
          providerProfiles: profiles,
          providerPortfolios: providerPortfoliosRef.current,
        });
      },
      saveProviderProject: async (providerId, project, projectId) => {
        if (marketplaceDataStatus !== "ready") {
          return false;
        }
        const projects = providerPortfoliosRef.current[providerId] ?? [];
        const updatedProjects = projectId
          ? projects.map((item) =>
              item.id === projectId ? { ...item, ...project } : item,
            )
          : [{ ...project, id: createDemoId("provider-project") }, ...projects];
        const portfolios: Record<string, ProviderPortfolioProject[]> = {
          ...providerPortfoliosRef.current,
          [providerId]: updatedProjects,
        };
        return commitMarketplaceData({
          version: 2,
          bookings: bookingsRef.current,
          conversations: conversationsRef.current,
          providerProfiles: providerProfilesRef.current,
          providerPortfolios: portfolios,
        });
      },
      deleteProviderProject: async (providerId, projectId) => {
        if (marketplaceDataStatus !== "ready") {
          return false;
        }
        const portfolios: Record<string, ProviderPortfolioProject[]> = {
          ...providerPortfoliosRef.current,
          [providerId]: (
            providerPortfoliosRef.current[providerId] ?? []
          ).filter((project) => project.id !== projectId),
        };
        return commitMarketplaceData({
          version: 2,
          bookings: bookingsRef.current,
          conversations: conversationsRef.current,
          providerProfiles: providerProfilesRef.current,
          providerPortfolios: portfolios,
        });
      },
    }),
    [
      bookings,
      conversations,
      publicProviders,
      hasVerifiedCustomerSession,
      loadMarketplaceData,
      applyMarketplaceData,
      commitMarketplaceData,
      marketplaceDataLoadError,
      marketplaceDataSaveError,
      marketplaceDataStatus,
      publishedProviderLoadError,
      publishedVerificationLoadError,
      publishedPortfolioLoadError,
      publishedProviderPortfolios,
      reportMarketplaceDataLoadError,
      providerPortfolios,
      providerProfiles,
    ],
  );

  return (
    <DemoMarketplaceContext.Provider value={value}>
      {children}
    </DemoMarketplaceContext.Provider>
  );
}

export function useDemoMarketplace() {
  const context = useContext(DemoMarketplaceContext);
  if (!context) {
    throw new Error(
      "useDemoMarketplace must be used within DemoMarketplaceProvider.",
    );
  }
  return context;
}
