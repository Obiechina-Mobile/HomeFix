import {
  createContext,
  useContext,
  useMemo,
  useState,
  type ReactNode,
} from "react";
import {
  demoProviders,
  demoVerificationRequests,
  demoCustomers,
  demoBookings,
  demoServiceCategories,
  demoReviews,
  demoComplaints,
  bookingStatusTransitions,
  type AccountStatus,
  type BookingStatus,
  type DemoBooking,
  type DemoComplaint,
  type DemoCustomer,
  type DemoProvider,
  type DemoReview,
  type DemoServiceCategory,
  type DemoVerificationRequest,
  type ComplaintStatus,
} from "../data/demoMarketplace";

type MarketplaceState = {
  providers: DemoProvider[];
  requests: DemoVerificationRequest[];
  customers: DemoCustomer[];
  bookings: DemoBooking[];
  categories: DemoServiceCategory[];
  reviews: DemoReview[];
  complaints: DemoComplaint[];
};

type DecisionResult = { ok: true } | { ok: false; error: string };
type CustomerProfileUpdate = Pick<
  DemoCustomer,
  "name" | "email" | "phone" | "location"
>;
type SavedDecision = {
  requestId: string;
  status: DemoVerificationRequest["status"];
  rejectionReason?: string;
};
type StoredMarketplaceDataV1 = {
  version: 1;
  decisions: SavedDecision[];
};
type StoredMarketplaceDataV2 = {
  version: 2;
  decisions: SavedDecision[];
  customers: DemoCustomer[];
};
type StoredMarketplaceDataV3 = {
  version: 3;
  decisions: SavedDecision[];
  customers: DemoCustomer[];
  bookings: DemoBooking[];
};
type StoredProviderCategoryRef = {
  providerId: string;
  categoryId: string;
};
type StoredMarketplaceDataV4 = {
  version: 4;
  decisions: SavedDecision[];
  customers: DemoCustomer[];
  bookings: DemoBooking[];
  categories: DemoServiceCategory[];
  providerCategoryRefs: StoredProviderCategoryRef[];
};
type StoredMarketplaceData = Omit<StoredMarketplaceDataV4, "version"> & {
  version: 5;
  reviews: DemoReview[];
  complaints: DemoComplaint[];
};
type ServiceCategoryInput = Pick<DemoServiceCategory, "name" | "description">;
type MarketplaceLoadResult = {
  state: MarketplaceState;
  storageAvailable: boolean;
  storageNotice: string;
};

type DemoMarketplaceContextValue = MarketplaceState & {
  storageAvailable: boolean;
  storageNotice: string;
  decideVerification: (
    requestId: string,
    status: "approved" | "rejected",
    reason?: string,
  ) => DecisionResult;
  updateCustomer: (
    customerId: string,
    updates: CustomerProfileUpdate,
  ) => DecisionResult;
  setCustomerStatus: (
    customerId: string,
    status: AccountStatus,
  ) => DecisionResult;
  setBookingStatus: (
    bookingId: string,
    status: BookingStatus,
  ) => DecisionResult;
  addServiceCategory: (input: ServiceCategoryInput) => DecisionResult;
  updateServiceCategory: (
    categoryId: string,
    input: ServiceCategoryInput,
  ) => DecisionResult;
  setServiceCategoryActive: (
    categoryId: string,
    isActive: boolean,
  ) => DecisionResult;
  setReviewVisibility: (
    reviewId: string,
    isVisible: boolean,
  ) => DecisionResult;
  setComplaintStatus: (
    complaintId: string,
    status: ComplaintStatus,
  ) => DecisionResult;
  setComplaintNotes: (
    complaintId: string,
    adminNotes: string,
  ) => DecisionResult;
  resetDemoData: () => DecisionResult;
};

const DemoMarketplaceContext =
  createContext<DemoMarketplaceContextValue | null>(null);

const STORAGE_KEY = "homefix-admin-demo-marketplace";
const STORAGE_VERSION = 5;

function createInitialState(): MarketplaceState {
  return {
    providers: demoProviders.map((provider) => ({
      ...provider,
      services: [...provider.services],
      portfolio: provider.portfolio.map((item) => ({ ...item })),
    })),
    requests: demoVerificationRequests.map((request) => ({ ...request })),
    customers: demoCustomers.map((customer) => ({ ...customer })),
    bookings: demoBookings.map((booking) => ({ ...booking })),
    categories: demoServiceCategories.map((category) => ({ ...category })),
    reviews: demoReviews.map((review) => ({ ...review })),
    complaints: demoComplaints.map((complaint) => ({ ...complaint })),
  };
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null;
}

function isSavedDecision(value: unknown): value is SavedDecision {
  if (!isRecord(value)) return false;
  if (typeof value.requestId !== "string") return false;
  if (
    value.status !== "pending" &&
    value.status !== "approved" &&
    value.status !== "rejected"
  ) {
    return false;
  }
  if (
    value.rejectionReason !== undefined &&
    typeof value.rejectionReason !== "string"
  ) {
    return false;
  }
  if (value.status === "rejected" && !value.rejectionReason?.trim()) {
    return false;
  }
  return value.status === "rejected" || value.rejectionReason === undefined;
}

function isValidSavedDecisions(value: unknown): value is SavedDecision[] {
  if (
    !Array.isArray(value) ||
    value.length !== demoVerificationRequests.length
  ) {
    return false;
  }

  const knownIds = new Set(demoVerificationRequests.map((request) => request.id));
  const seenIds = new Set<string>();
  for (const decision of value) {
    if (!isSavedDecision(decision)) return false;
    if (!knownIds.has(decision.requestId) || seenIds.has(decision.requestId)) {
      return false;
    }
    seenIds.add(decision.requestId);
  }
  return seenIds.size === knownIds.size;
}

function isStoredMarketplaceDataV1(
  value: unknown,
): value is StoredMarketplaceDataV1 {
  return (
    isRecord(value) &&
    value.version === 1 &&
    isValidSavedDecisions(value.decisions)
  );
}

function isDemoCustomer(value: unknown): value is DemoCustomer {
  if (!isRecord(value)) return false;
  return (
    typeof value.id === "string" &&
    typeof value.name === "string" &&
    Boolean(value.name.trim()) &&
    typeof value.email === "string" &&
    /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value.email) &&
    typeof value.phone === "string" &&
    /^[+]?[\d\s().-]{7,20}$/.test(value.phone) &&
    typeof value.location === "string" &&
    Boolean(value.location.trim()) &&
    (value.accountStatus === "active" ||
      value.accountStatus === "suspended") &&
    typeof value.joinedAt === "string" &&
    !Number.isNaN(Date.parse(value.joinedAt))
  );
}

function isValidDemoCustomers(value: unknown): value is DemoCustomer[] {
  if (!Array.isArray(value) || value.length !== demoCustomers.length) {
    return false;
  }

  const knownCustomerIds = new Set(
    demoCustomers.map((customer) => customer.id),
  );
  const seenCustomerIds = new Set<string>();
  for (const customer of value) {
    if (!isDemoCustomer(customer)) return false;
    if (
      !knownCustomerIds.has(customer.id) ||
      seenCustomerIds.has(customer.id)
    ) {
      return false;
    }
    seenCustomerIds.add(customer.id);
  }
  return seenCustomerIds.size === knownCustomerIds.size;
}

function isDemoBooking(value: unknown): value is DemoBooking {
  if (!isRecord(value)) return false;
  return (
    typeof value.id === "string" &&
    typeof value.customerId === "string" &&
    typeof value.providerId === "string" &&
    typeof value.service === "string" &&
    Boolean(value.service.trim()) &&
    typeof value.bookingDate === "string" &&
    /^\d{4}-\d{2}-\d{2}$/.test(value.bookingDate) &&
    !Number.isNaN(Date.parse(`${value.bookingDate}T00:00:00Z`)) &&
    typeof value.amount === "number" &&
    Number.isFinite(value.amount) &&
    value.amount > 0 &&
    (value.status === "pending" ||
      value.status === "confirmed" ||
      value.status === "in_progress" ||
      value.status === "completed" ||
      value.status === "cancelled")
  );
}

function isValidDemoBookings(value: unknown): value is DemoBooking[] {
  if (!Array.isArray(value) || value.length !== demoBookings.length) {
    return false;
  }

  const knownBookingIds = new Set(demoBookings.map((booking) => booking.id));
  const knownCustomerIds = new Set(
    demoCustomers.map((customer) => customer.id),
  );
  const knownProviderIds = new Set(
    demoProviders.map((provider) => provider.id),
  );
  const seenBookingIds = new Set<string>();
  for (const booking of value) {
    if (!isDemoBooking(booking)) return false;
    if (
      !knownBookingIds.has(booking.id) ||
      seenBookingIds.has(booking.id) ||
      !knownCustomerIds.has(booking.customerId) ||
      !knownProviderIds.has(booking.providerId)
    ) {
      return false;
    }
    seenBookingIds.add(booking.id);
  }
  return seenBookingIds.size === knownBookingIds.size;
}

function isDemoServiceCategory(
  value: unknown,
): value is DemoServiceCategory {
  if (!isRecord(value)) return false;
  return (
    typeof value.id === "string" &&
    Boolean(value.id.trim()) &&
    typeof value.name === "string" &&
    Boolean(value.name.trim()) &&
    value.name.trim().length <= 50 &&
    typeof value.description === "string" &&
    Boolean(value.description.trim()) &&
    value.description.trim().length <= 250 &&
    typeof value.isActive === "boolean"
  );
}

function isValidDemoServiceCategories(
  value: unknown,
): value is DemoServiceCategory[] {
  if (!Array.isArray(value) || value.length < demoServiceCategories.length) {
    return false;
  }

  const knownSeedIds = new Set(
    demoServiceCategories.map((category) => category.id),
  );
  const seenIds = new Set<string>();
  const seenNames = new Set<string>();
  for (const category of value) {
    if (!isDemoServiceCategory(category)) return false;
    const normalizedName = category.name.trim().toLocaleLowerCase();
    if (seenIds.has(category.id) || seenNames.has(normalizedName)) return false;
    seenIds.add(category.id);
    seenNames.add(normalizedName);
  }
  return [...knownSeedIds].every((id) => seenIds.has(id));
}

function isComplaintStatus(value: unknown): value is ComplaintStatus {
  return (
    value === "pending" ||
    value === "under_review" ||
    value === "resolved"
  );
}

function isValidLinkedRecord(
  value: Record<string, unknown>,
): value is Record<string, unknown> & {
  customerId: string;
  providerId: string;
  bookingId: string;
} {
  return (
    typeof value.customerId === "string" &&
    typeof value.providerId === "string" &&
    typeof value.bookingId === "string"
  );
}

function isValidDemoReviews(value: unknown): value is DemoReview[] {
  if (!Array.isArray(value) || value.length !== demoReviews.length) {
    return false;
  }

  const knownReviewIds = new Set(demoReviews.map((review) => review.id));
  const knownCustomerIds = new Set(demoCustomers.map((customer) => customer.id));
  const knownProviderIds = new Set(demoProviders.map((provider) => provider.id));
  const bookingsById = new Map(demoBookings.map((booking) => [booking.id, booking]));
  const seenIds = new Set<string>();
  for (const review of value) {
    if (
      !isRecord(review) ||
      typeof review.id !== "string" ||
      !knownReviewIds.has(review.id) ||
      seenIds.has(review.id) ||
      !isValidLinkedRecord(review) ||
      !knownCustomerIds.has(review.customerId) ||
      !knownProviderIds.has(review.providerId) ||
      typeof review.rating !== "number" ||
      !Number.isInteger(review.rating) ||
      review.rating < 1 ||
      review.rating > 5 ||
      typeof review.comment !== "string" ||
      !review.comment.trim() ||
      review.comment.length > 2000 ||
      typeof review.submittedAt !== "string" ||
      !/^\d{4}-\d{2}-\d{2}$/.test(review.submittedAt) ||
      Number.isNaN(Date.parse(`${review.submittedAt}T00:00:00Z`)) ||
      typeof review.isVisible !== "boolean"
    ) {
      return false;
    }
    const booking = bookingsById.get(review.bookingId);
    if (
      !booking ||
      booking.customerId !== review.customerId ||
      booking.providerId !== review.providerId
    ) {
      return false;
    }
    seenIds.add(review.id);
  }
  return seenIds.size === knownReviewIds.size;
}

function isValidDemoComplaints(value: unknown): value is DemoComplaint[] {
  if (!Array.isArray(value) || value.length !== demoComplaints.length) {
    return false;
  }

  const knownComplaintIds = new Set(
    demoComplaints.map((complaint) => complaint.id),
  );
  const knownCustomerIds = new Set(demoCustomers.map((customer) => customer.id));
  const knownProviderIds = new Set(demoProviders.map((provider) => provider.id));
  const bookingsById = new Map(demoBookings.map((booking) => [booking.id, booking]));
  const seenIds = new Set<string>();
  for (const complaint of value) {
    if (
      !isRecord(complaint) ||
      typeof complaint.id !== "string" ||
      !knownComplaintIds.has(complaint.id) ||
      seenIds.has(complaint.id) ||
      !isValidLinkedRecord(complaint) ||
      !knownCustomerIds.has(complaint.customerId) ||
      !knownProviderIds.has(complaint.providerId) ||
      typeof complaint.reason !== "string" ||
      !complaint.reason.trim() ||
      complaint.reason.length > 2000 ||
      typeof complaint.submittedAt !== "string" ||
      !/^\d{4}-\d{2}-\d{2}$/.test(complaint.submittedAt) ||
      Number.isNaN(Date.parse(`${complaint.submittedAt}T00:00:00Z`)) ||
      !isComplaintStatus(complaint.status) ||
      typeof complaint.adminNotes !== "string" ||
      complaint.adminNotes.length > 1000
    ) {
      return false;
    }
    const booking = bookingsById.get(complaint.bookingId);
    if (
      !booking ||
      booking.customerId !== complaint.customerId ||
      booking.providerId !== complaint.providerId
    ) {
      return false;
    }
    seenIds.add(complaint.id);
  }
  return seenIds.size === knownComplaintIds.size;
}

function isValidProviderCategoryRefs(
  value: unknown,
  categories: DemoServiceCategory[],
): value is StoredProviderCategoryRef[] {
  if (!Array.isArray(value) || value.length !== demoProviders.length) {
    return false;
  }

  const knownProviderIds = new Set(demoProviders.map((provider) => provider.id));
  const knownCategoryIds = new Set(categories.map((category) => category.id));
  const seenProviderIds = new Set<string>();
  for (const ref of value) {
    if (
      !isRecord(ref) ||
      typeof ref.providerId !== "string" ||
      typeof ref.categoryId !== "string" ||
      !knownProviderIds.has(ref.providerId) ||
      !knownCategoryIds.has(ref.categoryId) ||
      seenProviderIds.has(ref.providerId)
    ) {
      return false;
    }
    seenProviderIds.add(ref.providerId);
  }
  return seenProviderIds.size === knownProviderIds.size;
}

function isStoredMarketplaceDataV2(
  value: unknown,
): value is StoredMarketplaceDataV2 {
  return (
    isRecord(value) &&
    value.version === 2 &&
    isValidSavedDecisions(value.decisions) &&
    isValidDemoCustomers(value.customers)
  );
}

function isStoredMarketplaceDataV3(
  value: unknown,
): value is StoredMarketplaceDataV3 {
  return (
    isRecord(value) &&
    value.version === 3 &&
    isValidSavedDecisions(value.decisions) &&
    isValidDemoCustomers(value.customers) &&
    isValidDemoBookings(value.bookings)
  );
}

function isStoredMarketplaceDataV4(
  value: unknown,
): value is StoredMarketplaceDataV4 {
  if (
    !isRecord(value) ||
    value.version !== 4 ||
    !isValidSavedDecisions(value.decisions) ||
    !isValidDemoCustomers(value.customers) ||
    !isValidDemoBookings(value.bookings) ||
    !isValidDemoServiceCategories(value.categories) ||
    !isValidProviderCategoryRefs(value.providerCategoryRefs, value.categories)
  ) {
    return false;
  }
  return true;
}

function isStoredMarketplaceData(value: unknown): value is StoredMarketplaceData {
  if (
    !isRecord(value) ||
    value.version !== STORAGE_VERSION ||
    !isValidSavedDecisions(value.decisions) ||
    !isValidDemoCustomers(value.customers) ||
    !isValidDemoBookings(value.bookings) ||
    !isValidDemoServiceCategories(value.categories) ||
    !isValidProviderCategoryRefs(value.providerCategoryRefs, value.categories) ||
    !isValidDemoReviews(value.reviews) ||
    !isValidDemoComplaints(value.complaints)
  ) {
    return false;
  }
  return true;
}

function applySavedDecisions(
  initialState: MarketplaceState,
  decisions: SavedDecision[],
): MarketplaceState {
  const decisionsById = new Map(
    decisions.map((decision) => [decision.requestId, decision]),
  );
  const requests = initialState.requests.map((request) => {
    const decision = decisionsById.get(request.id)!;
    return {
      ...request,
      status: decision.status,
      rejectionReason: decision.rejectionReason,
    };
  });
  const requestByProviderId = new Map(
    requests.map((request) => [request.providerId, request]),
  );
  const providers = initialState.providers.map((provider) => {
    const request = requestByProviderId.get(provider.id);
    return request
      ? { ...provider, verificationStatus: request.status }
      : provider;
  });
  return { ...initialState, providers, requests };
}

function applySavedCategoryReferences(
  initialState: MarketplaceState,
  categories: DemoServiceCategory[],
  refs: StoredProviderCategoryRef[],
): MarketplaceState {
  const categoriesById = new Map(
    categories.map((category) => [category.id, category]),
  );
  const categoryIdByProviderId = new Map(
    refs.map((ref) => [ref.providerId, ref.categoryId]),
  );
  return {
    ...initialState,
    categories: categories.map((category) => ({ ...category })),
    providers: initialState.providers.map((provider) => {
      const categoryId = categoryIdByProviderId.get(provider.id)!;
      const category = categoriesById.get(categoryId)!;
      return { ...provider, category: category.name };
    }),
  };
}

function loadMarketplaceData(): MarketplaceLoadResult {
  if (typeof window === "undefined") {
    return {
      state: createInitialState(),
      storageAvailable: false,
      storageNotice:
        "Browser-local storage is unavailable. Showing original sample data; changes may not persist.",
    };
  }

  let serialized: string | null;
  try {
    serialized = window.localStorage.getItem(STORAGE_KEY);
  } catch {
    return {
      state: createInitialState(),
      storageAvailable: false,
      storageNotice:
        "Browser-local storage could not be read. Showing original sample data; changes may not persist.",
    };
  }

  if (serialized === null) {
    return {
      state: createInitialState(),
      storageAvailable: true,
      storageNotice:
        "Browser-local demo storage is ready. Decisions are saved in this browser only, not to a backend or database.",
    };
  }

  let parsed: unknown;
  try {
    parsed = JSON.parse(serialized);
  } catch {
    return invalidStoredData();
  }

  if (isStoredMarketplaceData(parsed)) {
    const restoredState = applySavedDecisions(
      createInitialState(),
      parsed.decisions,
    );
    return {
      state: {
        ...applySavedCategoryReferences(
          restoredState,
          parsed.categories,
          parsed.providerCategoryRefs,
        ),
        customers: parsed.customers.map((customer) => ({ ...customer })),
        bookings: parsed.bookings.map((booking) => ({ ...booking })),
        reviews: parsed.reviews.map((review) => ({ ...review })),
        complaints: parsed.complaints.map((complaint) => ({ ...complaint })),
      },
      storageAvailable: true,
      storageNotice:
        "Restored demo marketplace data from this browser's localStorage. This is browser-local demo storage, not a backend or database.",
    };
  }

  if (isStoredMarketplaceDataV4(parsed)) {
    const restoredState = applySavedDecisions(
      createInitialState(),
      parsed.decisions,
    );
    return {
      state: {
        ...applySavedCategoryReferences(
          restoredState,
          parsed.categories,
          parsed.providerCategoryRefs,
        ),
        customers: parsed.customers.map((customer) => ({ ...customer })),
        bookings: parsed.bookings.map((booking) => ({ ...booking })),
      },
      storageAvailable: true,
      storageNotice:
        "Restored customer, booking, category, and verification data from the previous demo format. Reviews and complaints use the original sample data until changed; future changes are saved in this browser only.",
    };
  }

  if (isStoredMarketplaceDataV3(parsed)) {
    return {
      state: {
        ...applySavedDecisions(createInitialState(), parsed.decisions),
        customers: parsed.customers.map((customer) => ({ ...customer })),
        bookings: parsed.bookings.map((booking) => ({ ...booking })),
      },
      storageAvailable: true,
      storageNotice:
        "Restored customer, booking, and verification data from the previous demo format. Service categories use the original sample data until changed; future changes are saved in this browser only.",
    };
  }

  if (isStoredMarketplaceDataV2(parsed)) {
    return {
      state: {
        ...applySavedDecisions(createInitialState(), parsed.decisions),
        customers: parsed.customers.map((customer) => ({ ...customer })),
      },
      storageAvailable: true,
      storageNotice:
        "Restored customer profiles and verification decisions from an older demo format. Bookings and service categories use original sample data until changed; future changes are saved in this browser only.",
    };
  }

  if (isStoredMarketplaceDataV1(parsed)) {
    return {
      state: applySavedDecisions(createInitialState(), parsed.decisions),
      storageAvailable: true,
      storageNotice:
        "Restored verification decisions from an older demo format. Customer profiles, bookings, and service categories use original sample data until changed; future changes are saved in this browser only.",
    };
  }

  return invalidStoredData();
}

function invalidStoredData(): MarketplaceLoadResult {
  return {
    state: createInitialState(),
    storageAvailable: true,
    storageNotice:
      "Saved demo data was invalid or from an older format. Original sample data is shown and has not been overwritten.",
  };
}

function validateServiceCategoryInput(
  categories: DemoServiceCategory[],
  input: ServiceCategoryInput,
  exceptCategoryId?: string,
): string | null {
  const name = input.name.trim();
  const description = input.description.trim();
  if (name.length < 2 || name.length > 50) {
    return "Category name must be between 2 and 50 characters.";
  }
  if (!description || description.length > 250) {
    return "Enter a description of no more than 250 characters.";
  }
  if (
    categories.some(
      (category) =>
        category.id !== exceptCategoryId &&
        category.name.trim().toLocaleLowerCase() ===
          name.toLocaleLowerCase(),
    )
  ) {
    return "A service category with that name already exists.";
  }
  return null;
}

function saveMarketplaceData(state: MarketplaceState): string | null {
  try {
    if (typeof window === "undefined") {
      return "Browser-local storage is unavailable. The demo marketplace change was not saved.";
    }
    const providerCategoryRefs: StoredProviderCategoryRef[] = [];
    for (const provider of state.providers) {
      const category = state.categories.find(
      (item) => item.name === provider.category,
      );
      if (!category) {
      return "A provider references an unknown demo category. The marketplace change was not saved.";
      }
      providerCategoryRefs.push({
      providerId: provider.id,
      categoryId: category.id,
      });
    }

    const stored: StoredMarketplaceData = {
      version: STORAGE_VERSION,
      decisions: state.requests.map((request) => ({
        requestId: request.id,
        status: request.status,
        rejectionReason: request.rejectionReason,
      })),
      customers: state.customers,
      bookings: state.bookings,
      categories: state.categories,
      providerCategoryRefs,
      reviews: state.reviews,
      complaints: state.complaints,
    };
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(stored));
    return null;
  } catch {
    return "Could not save the demo marketplace data to browser-local storage. No change was applied.";
  }
}

export function DemoMarketplaceProvider({
  children,
}: {
  children: ReactNode;
}) {
  const [loadResult] = useState(loadMarketplaceData);
  const [state, setState] = useState(loadResult.state);
  const [storageAvailable, setStorageAvailable] = useState(
    loadResult.storageAvailable,
  );
  const [storageNotice, setStorageNotice] = useState(loadResult.storageNotice);

  const value = useMemo<DemoMarketplaceContextValue>(
    () => {
      const persistNextState = (nextState: MarketplaceState): DecisionResult => {
        const saveError = saveMarketplaceData(nextState);
        if (saveError) {
          setStorageNotice(saveError);
          setStorageAvailable(false);
          return { ok: false, error: saveError };
        }

        setState(nextState);
        setStorageAvailable(true);
        setStorageNotice(
          "Demo marketplace changes are saved in this browser's localStorage only. No backend or database is connected.",
        );
        return { ok: true };
      };

      return {
        ...state,
        storageAvailable,
        storageNotice,
        decideVerification: (requestId, status, reason) => {
          const request = state.requests.find((item) => item.id === requestId);
          if (!request) {
            return {
              ok: false,
              error: "That demo verification request was not found.",
            };
          }
          if (request.status !== "pending") {
            return {
              ok: false,
              error: "Only pending demo requests can be reviewed.",
            };
          }
          if (status === "rejected" && !reason?.trim()) {
            return {
              ok: false,
              error: "Enter a rejection reason before rejecting this request.",
            };
          }
          if (
            !state.providers.some(
              (provider) => provider.id === request.providerId,
            )
          ) {
            return {
              ok: false,
              error: "The provider linked to this demo request was not found.",
            };
          }

          const nextState: MarketplaceState = {
            ...state,
            requests: state.requests.map((item) =>
              item.id === requestId
                ? {
                    ...item,
                    status,
                    rejectionReason:
                      status === "rejected" ? reason?.trim() : undefined,
                  }
                : item,
            ),
            providers: state.providers.map((provider) =>
              provider.id === request.providerId
                ? { ...provider, verificationStatus: status }
                : provider,
            ),
          };
          return persistNextState(nextState);
        },
        updateCustomer: (customerId, updates) => {
          const currentCustomer = state.customers.find(
            (customer) => customer.id === customerId,
          );
          if (!currentCustomer) {
            return { ok: false, error: "That demo customer was not found." };
          }

          const profile: CustomerProfileUpdate = {
            name: updates.name.trim(),
            email: updates.email.trim(),
            phone: updates.phone.trim(),
            location: updates.location.trim(),
          };
          if (!profile.name) {
            return { ok: false, error: "Enter the customer's name." };
          }
          if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(profile.email)) {
            return { ok: false, error: "Enter a valid email address." };
          }
          if (!/^[+]?[\d\s().-]{7,20}$/.test(profile.phone)) {
            return { ok: false, error: "Enter a valid phone number." };
          }
          if (!profile.location) {
            return { ok: false, error: "Enter the customer's location." };
          }
          if (
            state.customers.some(
              (customer) =>
                customer.id !== customerId &&
                customer.email.toLowerCase() === profile.email.toLowerCase(),
            )
          ) {
            return {
              ok: false,
              error: "Another demo customer already uses that email address.",
            };
          }

          const nextState: MarketplaceState = {
            ...state,
            customers: state.customers.map((customer) =>
              customer.id === customerId
                ? { ...customer, ...profile }
                : customer,
            ),
          };
          return persistNextState(nextState);
        },
        setCustomerStatus: (customerId, status) => {
          if (status !== "active" && status !== "suspended") {
            return {
              ok: false,
              error: "Choose a valid demo customer account status.",
            };
          }
          if (!state.customers.some((customer) => customer.id === customerId)) {
            return { ok: false, error: "That demo customer was not found." };
          }
          return persistNextState({
            ...state,
            customers: state.customers.map((customer) =>
              customer.id === customerId
                ? { ...customer, accountStatus: status }
                : customer,
            ),
          });
        },
        setBookingStatus: (bookingId, status) => {
          const booking = state.bookings.find((item) => item.id === bookingId);
          if (!booking) {
            return { ok: false, error: "That demo booking was not found." };
          }
          if (!bookingStatusTransitions[booking.status].includes(status)) {
            return {
              ok: false,
              error: `A ${booking.status.replace("_", " ")} demo booking cannot be changed to ${status.replace("_", " ")}.`,
            };
          }
          return persistNextState({
            ...state,
            bookings: state.bookings.map((item) =>
              item.id === bookingId ? { ...item, status } : item,
            ),
          });
        },
        addServiceCategory: (input) => {
          const validationError = validateServiceCategoryInput(
            state.categories,
            input,
          );
          if (validationError) {
            return { ok: false, error: validationError };
          }

          let sequence = state.categories.length + 1;
          let id = `category-${Date.now()}-${sequence}`;
          while (state.categories.some((category) => category.id === id)) {
            sequence += 1;
            id = `category-${Date.now()}-${sequence}`;
          }
          const category: DemoServiceCategory = {
            id,
            name: input.name.trim(),
            description: input.description.trim(),
            isActive: true,
          };
          return persistNextState({
            ...state,
            categories: [...state.categories, category],
          });
        },
        updateServiceCategory: (categoryId, input) => {
          const category = state.categories.find(
            (item) => item.id === categoryId,
          );
          if (!category) {
            return { ok: false, error: "That demo category was not found." };
          }
          const validationError = validateServiceCategoryInput(
            state.categories,
            input,
            categoryId,
          );
          if (validationError) {
            return { ok: false, error: validationError };
          }

          const name = input.name.trim();
          const description = input.description.trim();
          return persistNextState({
            ...state,
            categories: state.categories.map((item) =>
              item.id === categoryId ? { ...item, name, description } : item,
            ),
            providers: state.providers.map((provider) =>
              provider.category === category.name
                ? { ...provider, category: name }
                : provider,
            ),
          });
        },
        setServiceCategoryActive: (categoryId, isActive) => {
          if (typeof isActive !== "boolean") {
            return {
              ok: false,
              error: "Choose an active or inactive demo category status.",
            };
          }
          if (!state.categories.some((category) => category.id === categoryId)) {
            return { ok: false, error: "That demo category was not found." };
          }
          return persistNextState({
            ...state,
            categories: state.categories.map((category) =>
              category.id === categoryId
                ? { ...category, isActive }
                : category,
            ),
          });
        },
        setReviewVisibility: (reviewId, isVisible) => {
          if (typeof isVisible !== "boolean") {
            return {
              ok: false,
              error: "Choose whether the demo review should be visible.",
            };
          }
          if (!state.reviews.some((review) => review.id === reviewId)) {
            return { ok: false, error: "That demo review was not found." };
          }
          return persistNextState({
            ...state,
            reviews: state.reviews.map((review) =>
              review.id === reviewId ? { ...review, isVisible } : review,
            ),
          });
        },
        setComplaintStatus: (complaintId, status) => {
          if (!isComplaintStatus(status)) {
            return {
              ok: false,
              error: "Choose a valid demo complaint status.",
            };
          }
          if (!state.complaints.some((complaint) => complaint.id === complaintId)) {
            return { ok: false, error: "That demo complaint was not found." };
          }
          return persistNextState({
            ...state,
            complaints: state.complaints.map((complaint) =>
              complaint.id === complaintId
                ? { ...complaint, status }
                : complaint,
            ),
          });
        },
        setComplaintNotes: (complaintId, adminNotes) => {
          if (typeof adminNotes !== "string" || adminNotes.length > 1000) {
            return {
              ok: false,
              error: "Internal notes must be 1,000 characters or fewer.",
            };
          }
          if (!state.complaints.some((complaint) => complaint.id === complaintId)) {
            return { ok: false, error: "That demo complaint was not found." };
          }
          return persistNextState({
            ...state,
            complaints: state.complaints.map((complaint) =>
              complaint.id === complaintId
                ? { ...complaint, adminNotes: adminNotes.trim() }
                : complaint,
            ),
          });
        },
        resetDemoData: () => {
          try {
            if (typeof window === "undefined") {
              return {
                ok: false,
                error:
                  "Browser-local storage is unavailable. Demo data was not reset.",
              };
            }
            window.localStorage.removeItem(STORAGE_KEY);
          } catch {
            return {
              ok: false,
              error:
                "Could not clear browser-local demo storage. Demo data was not reset.",
            };
          }

          setState(createInitialState());
          setStorageAvailable(true);
          setStorageNotice(
            "Demo data is reset to its original sample state. Future changes are saved in this browser only.",
          );
          return { ok: true };
        },
      };
    },
    [state, storageAvailable, storageNotice],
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
