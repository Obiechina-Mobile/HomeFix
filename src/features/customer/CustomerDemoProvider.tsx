import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { Alert } from "react-native";
import {
  demoAddresses,
  demoCustomer,
} from "../../data/customer-demo";
import type {
  Booking,
  BookingStatus,
  Conversation,
  CustomerProfile,
  Favorite,
  SavedAddress,
} from "../../types/customer";
import { useDemoSession } from "../demo-session/DemoSessionProvider";
import { useDemoMarketplace } from "../demo-marketplace/DemoMarketplaceProvider";
import { supabase } from "../../lib/supabase";
import { getFriendlyBackendError } from "../../utils/backend-error";
import {
  createBookingRequestId,
  toDatabaseTime,
} from "../bookings/bookingDomain";
import {
  createRemoteConversation,
  markRemoteConversationRead,
  sendRemoteMessage,
  type MessageAttachmentAsset,
} from "../messaging/messagingService";
import {
  createCustomerBooking,
  loadCustomerBookings,
  updateBookingStatus as updateRemoteBookingStatus,
} from "../bookings/bookingService";
import {
  deleteCustomerProfileImage,
  signedCustomerProfileImageUrl,
  uploadCustomerProfileImage,
  type CustomerProfileImageAsset,
} from "./customerProfileMediaService";

type NewBooking = Omit<Booking, "id" | "reference" | "status" | "createdAt">;
type CustomerProfileStatus = "loading" | "ready" | "error";
type CustomerAddressStatus = "loading" | "ready" | "error";
type CustomerBookingStatus = "loading" | "ready" | "error";
type CustomerFavoriteStatus = "loading" | "ready" | "error";
type CustomerProfileRow = {
  full_name: string | null;
  phone: string | null;
  avatar_url: string | null;
};
type EditableCustomerProfile = Pick<CustomerProfile, "fullName" | "phone">;

type CustomerDemoContextValue = {
  profile: CustomerProfile;
  profileStatus: CustomerProfileStatus;
  profileError: string | null;
  profileImageError: string | null;
  reloadProfile: () => Promise<void>;
  updateProfile: (changes: EditableCustomerProfile) => Promise<void>;
  updateProfileImage: (
    asset: CustomerProfileImageAsset,
  ) => Promise<{ cleanupWarning: boolean }>;
  favorites: Favorite[];
  favoritesStatus: CustomerFavoriteStatus;
  favoritesError: string | null;
  reloadFavorites: () => Promise<void>;
  toggleFavorite: (providerId: string) => void;
  bookings: Booking[];
  bookingsStatus: CustomerBookingStatus;
  bookingsError: string | null;
  bookingsRealtimeError: string | null;
  reloadBookings: () => Promise<void>;
  addBooking: (booking: NewBooking, requestId?: string) => Promise<Booking>;
  updateBookingStatus: (
    bookingId: string,
    status: BookingStatus,
  ) => Promise<{ ok: true } | { ok: false; message: string }>;
  conversations: Conversation[];
  getOrCreateConversation: (
    providerId: string,
    bookingId?: string,
  ) => Promise<string>;
  sendMessage: (
    conversationId: string,
    text: string,
    attachment?: MessageAttachmentAsset | string,
  ) => Promise<boolean>;
  markConversationRead: (conversationId: string) => Promise<boolean>;
  addresses: SavedAddress[];
  addressStatus: CustomerAddressStatus;
  addressError: string | null;
  isDemoCustomer: boolean;
  isRealCustomer: boolean;
  reloadAddresses: () => Promise<void>;
  addAddress: (label: string, address: string) => Promise<void>;
  updateAddress: (
    addressId: string,
    label: string,
    address: string,
  ) => Promise<void>;
  deleteAddress: (addressId: string) => Promise<void>;
  setDefaultAddress: (addressId: string) => Promise<void>;
  recentSearches: string[];
  addRecentSearch: (search: string) => void;
  recentlyViewedProviderIds: string[];
  recordProviderView: (providerId: string) => void;
};

const CustomerDemoContext = createContext<CustomerDemoContextValue | null>(null);

const customerProfileColumns = "full_name, phone, avatar_url";
const customerAddressColumns = "id,label,address,is_default";

function getErrorMessage(error: unknown, fallback: string) {
  if (
    typeof error === "object" &&
    error !== null &&
    "message" in error &&
    typeof error.message === "string"
  ) {
    return error.message;
  }
  return fallback;
}

function mapCustomerProfile(
  row: CustomerProfileRow,
  email: string,
  avatarUrl = row.avatar_url ?? "",
): CustomerProfile {
  return {
    fullName: row.full_name ?? "",
    email,
    phone: row.phone ?? "",
    avatarUrl,
  };
}

function getCustomerProfileStoragePath(avatarUrl: string | null) {
  return avatarUrl && !/^https?:\/\//i.test(avatarUrl) ? avatarUrl : null;
}

export function CustomerDemoProvider({ children }: { children: ReactNode }) {
  const {
    account,
    authenticatedAccount,
    isAuthReady,
    isSupabaseAuthenticated,
  } = useDemoSession();
  const customerId =
    account?.role === "customer" ? account.email : demoCustomer.email;
  const {
    bookings: sharedBookings,
    conversations: sharedConversations,
    createBooking,
    updateBookingStatus: updateSharedBookingStatus,
    createConversation,
    sendMessage: sendSharedMessage,
    markConversationRead: markSharedConversationRead,
  } = useDemoMarketplace();
  const [profile, setProfile] = useState(() => ({
    fullName: account?.role === "customer" ? account.fullName : "",
    email: account?.role === "customer" ? account.email : "",
    phone: account?.role === "customer" ? account.phone : "",
    avatarUrl:
      account?.role === "customer" && account.email === demoCustomer.email
        ? demoCustomer.avatarUrl
        : "",
  }));
  const profileAccountEmail = useRef<string | null>(
    account?.role === "customer" ? account.email : null,
  );
  const [profileStatus, setProfileStatus] =
    useState<CustomerProfileStatus>("loading");
  const [profileError, setProfileError] = useState<string | null>(null);
  const [profileImageError, setProfileImageError] = useState<string | null>(null);
  const profileAvatarStoragePath = useRef<string | null>(null);
  const [favorites, setFavorites] = useState<Favorite[]>([]);
  const [favoritesStatus, setFavoritesStatus] =
    useState<CustomerFavoriteStatus>("loading");
  const [favoritesError, setFavoritesError] = useState<string | null>(null);
  const [addresses, setAddresses] = useState<SavedAddress[]>([]);
  const [addressStatus, setAddressStatus] =
    useState<CustomerAddressStatus>("loading");
  const [addressError, setAddressError] = useState<string | null>(null);
  const [remoteBookings, setRemoteBookings] = useState<Booking[]>([]);
  const [bookingsStatus, setBookingsStatus] =
    useState<CustomerBookingStatus>("loading");
  const [bookingsError, setBookingsError] = useState<string | null>(null);
  const [bookingsRealtimeError, setBookingsRealtimeError] = useState<
    string | null
  >(null);
  const bookingsLoadAttempt = useRef(0);
  const [recentSearches, setRecentSearches] = useState<string[]>([
    "Plumber",
    "AC Technician",
  ]);
  const [recentlyViewedProviderIds, setRecentlyViewedProviderIds] = useState<string[]>([
    "david-paints",
    "cool-breeze",
  ]);
  const customerConversations = useMemo<Conversation[]>(
    () =>
      sharedConversations
        .filter((conversation) => conversation.customerId === customerId)
        .map((conversation) => ({
          id: conversation.id,
          providerId: conversation.providerId,
          bookingId: conversation.bookingId,
          messages: conversation.messages,
          unreadCount: conversation.unreadCustomerCount,
        })),
    [customerId, sharedConversations],
  );

  const activeCustomerEmail =
    account?.role === "customer" ? account.email : null;
  const authenticatedCustomerEmail =
    authenticatedAccount?.role === "customer" ? authenticatedAccount.email : null;
  const isDemoCustomer =
    account?.role === "customer" &&
    account.email === demoCustomer.email &&
    !isSupabaseAuthenticated;
  const isRealCustomer =
    account?.role === "customer" &&
    authenticatedAccount?.role === "customer" &&
    account.email === authenticatedAccount.email &&
    isSupabaseAuthenticated;
  const bookings = useMemo(
    () =>
      isRealCustomer
        ? remoteBookings
        : sharedBookings.filter((booking) => booking.customerId === customerId),
    [customerId, isRealCustomer, remoteBookings, sharedBookings],
  );
  const getAuthenticatedCustomerUser = useCallback(async () => {
    if (
      activeCustomerEmail === null ||
      authenticatedCustomerEmail === null ||
      activeCustomerEmail !== authenticatedCustomerEmail
    ) {
      throw new Error("A signed-in customer account is required to load this profile.");
    }

    const {
      data: { user },
      error,
    } = await supabase.auth.getUser();
    if (error) {
      throw new Error(
        getErrorMessage(error, "Unable to verify your HomeFix account."),
      );
    }
    if (!user || user.email !== authenticatedCustomerEmail) {
      throw new Error("Your signed-in customer session could not be verified.");
    }

    return user;
  }, [activeCustomerEmail, authenticatedCustomerEmail]);

  const reloadBookings = useCallback(async () => {
    const attempt = ++bookingsLoadAttempt.current;
    setBookingsError(null);
    if (!isRealCustomer) setBookingsRealtimeError(null);
    if (isDemoCustomer) {
      setRemoteBookings([]);
      setBookingsStatus("ready");
      return;
    }
    if (!isRealCustomer) {
      setRemoteBookings([]);
      setBookingsStatus(
        isSupabaseAuthenticated && !isAuthReady ? "loading" : "ready",
      );
      return;
    }

    setBookingsStatus("loading");
    setRemoteBookings([]);
    try {
      const user = await getAuthenticatedCustomerUser();
      const nextBookings = await loadCustomerBookings(user.id);
      if (attempt !== bookingsLoadAttempt.current) return;
      setRemoteBookings(nextBookings);
      setBookingsStatus("ready");
    } catch (error) {
      if (attempt !== bookingsLoadAttempt.current) return;
      setRemoteBookings([]);
      setBookingsStatus("error");
      setBookingsError(
        error instanceof Error
          ? error.message
          : getFriendlyBackendError(
              error,
              "Unable to load your bookings. Please retry.",
            ),
      );
    }
  }, [
    getAuthenticatedCustomerUser,
    isAuthReady,
    isDemoCustomer,
    isRealCustomer,
    isSupabaseAuthenticated,
  ]);

  useEffect(() => {
    void Promise.resolve().then(reloadBookings);
  }, [reloadBookings]);

  useEffect(() => {
    if (!isRealCustomer) return;
    let active = true;
    let channel: ReturnType<typeof supabase.channel> | null = null;
    void getAuthenticatedCustomerUser()
      .then((user) => {
        if (!active) return;
        channel = supabase
          .channel(`customer-bookings-${user.id}`)
          .on(
            "postgres_changes",
            {
              event: "*",
              schema: "public",
              table: "bookings",
              filter: `customer_id=eq.${user.id}`,
            },
            () => {
              void reloadBookings();
            },
          )
          .subscribe((state) => {
            if (state === "CHANNEL_ERROR" || state === "TIMED_OUT") {
              setBookingsRealtimeError(
                "Live status updates are unavailable. Reopen this page to refresh your bookings.",
              );
            } else if (state === "SUBSCRIBED") {
              setBookingsRealtimeError(null);
            }
          });
      })
      .catch((error: unknown) => {
        if (active) {
          setBookingsError(
            getErrorMessage(
              error,
              "Live booking updates could not be connected. Refresh to check status.",
            ),
          );
        }
      });

    return () => {
      active = false;
      if (channel) void supabase.removeChannel(channel);
    };
  }, [getAuthenticatedCustomerUser, isRealCustomer, reloadBookings]);

  const reloadAddresses = useCallback(async () => {
    setAddressError(null);
    if (isDemoCustomer) {
      setAddresses(demoAddresses);
      setAddressStatus("ready");
      return;
    }

    if (!isRealCustomer) {
      setAddresses([]);
      setAddressStatus(
        isSupabaseAuthenticated && !isAuthReady ? "loading" : "ready",
      );
      return;
    }

    setAddressStatus("loading");
    try {
      const user = await getAuthenticatedCustomerUser();
      const { data, error } = await supabase
        .from("customer_addresses")
        .select(customerAddressColumns)
        .eq("customer_id", user.id)
        .order("created_at", { ascending: true });
      if (error) {
        throw error;
      }

      setAddresses(
        (data ?? []).map((row) => ({
          id: row.id,
          label: row.label,
          address: row.address,
          isDefault: row.is_default,
        })),
      );
      setAddressStatus("ready");
    } catch (error) {
      console.error("Failed to load customer saved addresses.", error);
      setAddresses([]);
      setAddressError(
        getErrorMessage(error, "Unable to load saved addresses. Please try again."),
      );
      setAddressStatus("error");
    }
  }, [
    getAuthenticatedCustomerUser,
    isAuthReady,
    isDemoCustomer,
    isRealCustomer,
    isSupabaseAuthenticated,
  ]);

  const reloadFavorites = useCallback(async () => {
    setFavoritesError(null);
    if (!isRealCustomer) {
      setFavorites([]);
      setFavoritesStatus("ready");
      return;
    }

    setFavoritesStatus("loading");
    try {
      const user = await getAuthenticatedCustomerUser();
      const { data, error } = await supabase
        .from("customer_provider_favorites")
        .select("provider_id,created_at")
        .eq("customer_id", user.id)
        .order("created_at", { ascending: false });
      if (error) throw error;
      setFavorites(
        (data ?? []).map((favorite) => ({
          providerId: favorite.provider_id,
          savedAt: favorite.created_at,
        })),
      );
      setFavoritesStatus("ready");
    } catch (error) {
      setFavorites([]);
      setFavoritesStatus("error");
      setFavoritesError(
        getFriendlyBackendError(
          error,
          "Unable to load saved providers.",
          "customer favorites query",
        ),
      );
    }
  }, [getAuthenticatedCustomerUser, isRealCustomer]);

  useEffect(() => {
    void Promise.resolve().then(reloadFavorites);
  }, [reloadFavorites]);

  const toggleRemoteFavorite = useCallback(
    async (providerId: string) => {
      try {
        await getAuthenticatedCustomerUser();
        const isFavorite = favorites.some(
          (favorite) => favorite.providerId === providerId,
        );
        const { error } = await supabase.rpc("set_my_provider_favorite", {
          p_provider_id: providerId,
          p_is_favorite: !isFavorite,
        });
        if (error) throw error;
        await reloadFavorites();
      } catch (error) {
        Alert.alert(
          "Could not update saved providers",
          getFriendlyBackendError(error, "Please try again."),
        );
      }
    },
    [favorites, getAuthenticatedCustomerUser, reloadFavorites],
  );

  useEffect(() => {
    void Promise.resolve().then(reloadAddresses);
  }, [reloadAddresses]);

  const reloadProfile = useCallback(async () => {
    setProfileStatus("loading");
    setProfileError(null);
    setProfileImageError(null);
    if (isDemoCustomer) {
      profileAvatarStoragePath.current = null;
      const demoProfileEmail =
        account?.role === "customer" ? account.email : demoCustomer.email;
      const isSameProfile = profileAccountEmail.current === demoProfileEmail;
      profileAccountEmail.current = demoProfileEmail;
      setProfile((current) => ({
        fullName: isSameProfile
          ? current.fullName
          : (account?.role === "customer" ? account.fullName : "") ||
            demoCustomer.fullName,
        email: demoProfileEmail,
        phone: isSameProfile
          ? current.phone
          : (account?.role === "customer" ? account.phone : "") ||
            demoCustomer.phone,
        avatarUrl: isSameProfile
          ? current.avatarUrl || demoCustomer.avatarUrl
          : demoCustomer.avatarUrl,
      }));
      setProfileStatus("ready");
      return;
    }

    try {
      const user = await getAuthenticatedCustomerUser();
      const { data, error } = await supabase
        .from("profiles")
        .select(customerProfileColumns)
        .eq("id", user.id)
        .maybeSingle();
      if (error) {
        throw error;
      }

      let row: CustomerProfileRow;
      if (data) {
        row = data;
      } else {
        const { data: createdProfile, error: createError } = await supabase
          .from("profiles")
          .insert({
            id: user.id,
            full_name:
              typeof user.user_metadata.full_name === "string"
                ? user.user_metadata.full_name
                : "",
            phone:
              typeof user.user_metadata.phone === "string"
                ? user.user_metadata.phone
                : "",
          })
          .select(customerProfileColumns)
          .single();
        if (createError) {
          throw createError;
        }
        if (!createdProfile) {
          throw new Error("Supabase did not return the created customer profile.");
        }
        row = createdProfile;
      }

      const storagePath = getCustomerProfileStoragePath(row.avatar_url);
      profileAvatarStoragePath.current = storagePath;
      profileAccountEmail.current = user.email ?? null;
      let avatarUrl = row.avatar_url ?? "";
      if (storagePath) {
        try {
          avatarUrl = await signedCustomerProfileImageUrl(storagePath);
        } catch (error) {
          console.error("Failed to load the customer profile photo.", error);
          setProfileImageError(
            getFriendlyBackendError(error, "Your profile photo could not be loaded."),
          );
          avatarUrl = "";
        }
      }
      setProfile(mapCustomerProfile(row, user.email ?? "", avatarUrl));
      setProfileStatus("ready");
    } catch (error) {
      console.error("Failed to load the customer profile from Supabase.", error);
      setProfileError(
        getErrorMessage(error, "Unable to load your profile. Please try again."),
      );
      setProfileStatus("error");
    }
  }, [account, getAuthenticatedCustomerUser, isDemoCustomer]);

  useEffect(() => {
    void Promise.resolve().then(reloadProfile);
  }, [reloadProfile]);

  const updateProfile = useCallback(
    async (changes: EditableCustomerProfile) => {
      if (profileStatus !== "ready") {
        throw new Error("Your profile is not ready to be saved. Please try again.");
      }

      if (isDemoCustomer) {
        setProfile((current) => ({ ...current, ...changes }));
        return;
      }

      const user = await getAuthenticatedCustomerUser();
      const { data, error } = await supabase
        .from("profiles")
        .update({
          full_name: changes.fullName,
          phone: changes.phone,
        })
        .eq("id", user.id)
        .select(customerProfileColumns)
        .single();
      if (error) {
        throw new Error(
          getErrorMessage(error, "Unable to save your profile. Please try again."),
        );
      }
      if (!data) {
        throw new Error("Supabase did not return the saved customer profile.");
      }

      profileAvatarStoragePath.current = getCustomerProfileStoragePath(
        data.avatar_url,
      );
      setProfile((current) =>
        mapCustomerProfile(data, user.email ?? "", current.avatarUrl),
      );
    },
    [getAuthenticatedCustomerUser, isDemoCustomer, profileStatus],
  );

  const updateProfileImage = useCallback(
    async (asset: CustomerProfileImageAsset) => {
      if (profileStatus !== "ready") {
        throw new Error("Your profile is not ready to be saved. Please try again.");
      }

      if (isDemoCustomer) {
        setProfile((current) => ({ ...current, avatarUrl: asset.uri }));
        setProfileImageError(null);
        return { cleanupWarning: false };
      }

      const user = await getAuthenticatedCustomerUser();
      const previousStoragePath = profileAvatarStoragePath.current;
      const uploaded = await uploadCustomerProfileImage(user.id, asset);
      let savedProfile: CustomerProfileRow;
      try {
        const { data, error } = await supabase
          .from("profiles")
          .update({ avatar_url: uploaded.storagePath })
          .eq("id", user.id)
          .select(customerProfileColumns)
          .single();
        if (error) throw error;
        if (!data) {
          throw new Error("Supabase did not return the saved customer profile.");
        }
        savedProfile = data;
      } catch (error) {
        try {
          await deleteCustomerProfileImage(uploaded.storagePath);
        } catch (cleanupError) {
          console.error("Uncommitted customer profile photo cleanup failed.", cleanupError);
        }
        throw new Error(
          getFriendlyBackendError(error, "Your profile photo could not be saved."),
        );
      }

      profileAvatarStoragePath.current = uploaded.storagePath;
      setProfile(mapCustomerProfile(savedProfile, user.email ?? "", uploaded.url));
      setProfileImageError(null);

      let cleanupWarning = false;
      if (previousStoragePath && previousStoragePath !== uploaded.storagePath) {
        try {
          await deleteCustomerProfileImage(previousStoragePath);
        } catch (error) {
          console.error("Saved customer profile photo cleanup failed.", error);
          cleanupWarning = true;
        }
      }
      return { cleanupWarning };
    },
    [getAuthenticatedCustomerUser, isDemoCustomer, profileStatus],
  );

  const value = useMemo<CustomerDemoContextValue>(
    () => ({
      profile,
      profileStatus,
      profileError,
      profileImageError,
      reloadProfile,
      updateProfile,
      updateProfileImage,
      favorites,
      favoritesStatus,
      favoritesError,
      reloadFavorites,
      toggleFavorite: (providerId) => {
        if (isDemoCustomer) {
          setFavorites((current) =>
            current.some((favorite) => favorite.providerId === providerId)
              ? current.filter((favorite) => favorite.providerId !== providerId)
              : [...current, { providerId, savedAt: new Date().toISOString() }],
          );
          return;
        }
        if (!isRealCustomer) {
          Alert.alert("Sign in required", "Sign in as a customer to save providers.");
          return;
        }
        void toggleRemoteFavorite(providerId);
      },
      bookings,
      bookingsStatus,
      bookingsError,
      bookingsRealtimeError,
      reloadBookings,
      addBooking: async (booking, requestId = createBookingRequestId()) => {
        if (isRealCustomer) {
          await getAuthenticatedCustomerUser();
          const databaseTime = toDatabaseTime(booking.preferredTime);
          if (!databaseTime) {
            throw new Error("Choose a valid preferred service time.");
          }
          const created = await createCustomerBooking(
            { ...booking, preferredTime: databaseTime },
            requestId,
          );
          bookingsLoadAttempt.current += 1;
          setRemoteBookings((current) => [
            created,
            ...current.filter((item) => item.id !== created.id),
          ]);
          setBookingsStatus("ready");
          setBookingsError(null);
          return created;
        }
        return createBooking({
          ...booking,
          customerId,
          customerName: profile.fullName,
          customerAvatarUrl: profile.avatarUrl,
          customerPhone: profile.phone,
          customerEmail: profile.email,
        });
      },
      updateBookingStatus: async (bookingId, status) => {
        if (!isRealCustomer) {
          const saved = await updateSharedBookingStatus(bookingId, status);
          return saved
            ? { ok: true }
            : {
                ok: false,
                message: "The demo booking status could not be saved to this device.",
              };
        }
        try {
          await getAuthenticatedCustomerUser();
          const updated = await updateRemoteBookingStatus(bookingId, status);
          bookingsLoadAttempt.current += 1;
          setRemoteBookings((current) =>
            current.map((booking) => (booking.id === updated.id ? updated : booking)),
          );
          setBookingsError(null);
          return { ok: true };
        } catch (error) {
          const message = getErrorMessage(
            error,
            "Unable to update this booking status.",
          );
          setBookingsError(message);
          return { ok: false, message };
        }
      },
      conversations: customerConversations,
      getOrCreateConversation: async (providerId, bookingId) => {
        if (isRealCustomer) {
          return createRemoteConversation(providerId, bookingId);
        }
        const existing =
          sharedConversations.find(
            (conversation) =>
              conversation.providerId === providerId &&
              conversation.customerId === customerId &&
              (bookingId
                ? conversation.bookingId === bookingId
                : !conversation.bookingId),
          ) ??
          (!bookingId
            ? sharedConversations.find(
                (conversation) =>
                  conversation.providerId === providerId &&
                  conversation.customerId === customerId,
              )
            : undefined);
        if (existing) {
          return existing.id;
        }

        return createConversation({
          providerId,
          customerId,
          customerName: profile.fullName,
          customerAvatarUrl: profile.avatarUrl,
          bookingId,
        });
      },
      sendMessage: async (conversationId, text, attachment) => {
        if (isRealCustomer) {
          if (typeof attachment === "string") {
            throw new Error("Sample images cannot be sent to a real conversation.");
          }
          await sendRemoteMessage(conversationId, text, attachment);
          return true;
        }
        return sendSharedMessage(
          conversationId,
          "customer",
          text,
          typeof attachment === "string" ? attachment : undefined,
        );
      },
      markConversationRead: async (conversationId) => {
        if (isRealCustomer) {
          await markRemoteConversationRead(conversationId);
          return true;
        }
        return markSharedConversationRead(conversationId, "customer");
      },
      addresses,
      addressStatus,
      addressError,
      isDemoCustomer,
      isRealCustomer,
      reloadAddresses,
      addAddress: async (label, address) => {
        const cleanLabel = label.trim();
        const cleanAddress = address.trim();
        if (!cleanLabel || !cleanAddress) {
          throw new Error("Enter an address label and service address.");
        }
        if (addressStatus !== "ready") {
          throw new Error("Saved addresses are not ready. Please try again.");
        }

        if (isDemoCustomer) {
          const nextAddress: SavedAddress = {
            id: `address-${Date.now()}`,
            label: cleanLabel,
            address: cleanAddress,
            isDefault: !addresses.some((savedAddress) => savedAddress.isDefault),
          };
          setAddresses((current) => [...current, nextAddress]);
          return;
        }

        const user = await getAuthenticatedCustomerUser();
        const { data, error } = await supabase
          .from("customer_addresses")
          .insert({
            customer_id: user.id,
            label: cleanLabel,
            address: cleanAddress,
            is_default: !addresses.some((savedAddress) => savedAddress.isDefault),
          })
          .select(customerAddressColumns)
          .single();
        if (error) {
          throw new Error(
            getErrorMessage(error, "Unable to save the address. Please try again."),
          );
        }
        if (!data) {
          throw new Error("Supabase did not return the saved address.");
        }

        setAddresses((current) => [
          ...current,
          {
            id: data.id,
            label: data.label,
            address: data.address,
            isDefault: data.is_default,
          },
        ]);
      },
      updateAddress: async (addressId, label, address) => {
        const cleanLabel = label.trim();
        const cleanAddress = address.trim();
        if (!cleanLabel || !cleanAddress) {
          throw new Error("Enter an address label and service address.");
        }
        if (addressStatus !== "ready") {
          throw new Error("Saved addresses are not ready. Please try again.");
        }

        if (isDemoCustomer) {
          setAddresses((current) =>
            current.map((savedAddress) =>
              savedAddress.id === addressId
                ? { ...savedAddress, label: cleanLabel, address: cleanAddress }
                : savedAddress,
            ),
          );
          return;
        }

        const user = await getAuthenticatedCustomerUser();
        const { data, error } = await supabase
          .from("customer_addresses")
          .update({ label: cleanLabel, address: cleanAddress })
          .eq("id", addressId)
          .eq("customer_id", user.id)
          .select(customerAddressColumns)
          .single();
        if (error) {
          throw new Error(
            getErrorMessage(error, "Unable to update the address. Please try again."),
          );
        }
        if (!data) {
          throw new Error("Supabase did not return the updated address.");
        }

        setAddresses((current) =>
          current.map((savedAddress) =>
            savedAddress.id === addressId
              ? {
                  id: data.id,
                  label: data.label,
                  address: data.address,
                  isDefault: data.is_default,
                }
              : savedAddress,
          ),
        );
      },
      deleteAddress: async (addressId) => {
        if (addressStatus !== "ready") {
          throw new Error("Saved addresses are not ready. Please try again.");
        }

        if (isDemoCustomer) {
          setAddresses((current) => {
            const removedAddress = current.find(
              (savedAddress) => savedAddress.id === addressId,
            );
            const remaining = current.filter(
              (savedAddress) => savedAddress.id !== addressId,
            );
            if (removedAddress?.isDefault && remaining.length) {
              remaining[0] = { ...remaining[0], isDefault: true };
            }
            return remaining;
          });
          return;
        }

        const user = await getAuthenticatedCustomerUser();
        const removedAddress = addresses.find(
          (savedAddress) => savedAddress.id === addressId,
        );
        if (!removedAddress) {
          throw new Error("The saved address could not be found.");
        }

        const replacement = removedAddress.isDefault
          ? addresses.find((savedAddress) => savedAddress.id !== addressId)
          : undefined;
        if (replacement) {
          const { error: defaultError } = await supabase.rpc(
            "set_customer_default_address",
            { p_address_id: replacement.id },
          );
          if (defaultError) {
            throw new Error(
              getErrorMessage(
                defaultError,
                "Unable to update the default address. Please try again.",
              ),
            );
          }
        }

        const { error } = await supabase
          .from("customer_addresses")
          .delete()
          .eq("id", addressId)
          .eq("customer_id", user.id);
        if (error) {
          await reloadAddresses();
          throw new Error(
            getErrorMessage(error, "Unable to delete the address. Please try again."),
          );
        }

        setAddresses((current) => {
          const remaining = current.filter(
            (savedAddress) => savedAddress.id !== addressId,
          );
          if (replacement) {
            return remaining.map((savedAddress) => ({
              ...savedAddress,
              isDefault: savedAddress.id === replacement.id,
            }));
          }
          return remaining;
        });
      },
      setDefaultAddress: async (addressId) => {
        if (addressStatus !== "ready") {
          throw new Error("Saved addresses are not ready. Please try again.");
        }

        if (isDemoCustomer) {
          setAddresses((current) =>
            current.map((address) => ({
              ...address,
              isDefault: address.id === addressId,
            })),
          );
          return;
        }

        await getAuthenticatedCustomerUser();
        const { error } = await supabase.rpc(
          "set_customer_default_address",
          { p_address_id: addressId },
        );
        if (error) {
          throw new Error(
            getErrorMessage(
              error,
              "Unable to update the default address. Please try again.",
            ),
          );
        }

        setAddresses((current) =>
          current.map((address) => ({
            ...address,
            isDefault: address.id === addressId,
          })),
        );
      },
      recentSearches,
      addRecentSearch: (search) => {
        const clean = search.trim();
        if (!clean) {
          return;
        }
        setRecentSearches((current) =>
          [clean, ...current.filter((item) => item.toLowerCase() !== clean.toLowerCase())].slice(
            0,
            6,
          ),
        );
      },
      recentlyViewedProviderIds,
      recordProviderView: (providerId) =>
        setRecentlyViewedProviderIds((current) =>
          current[0] === providerId
            ? current
            : [providerId, ...current.filter((id) => id !== providerId)].slice(0, 5),
        ),
    }),
    [
      addresses,
      addressError,
      addressStatus,
      bookings,
      customerConversations,
      customerId,
      createBooking,
      createConversation,
      favorites,
      favoritesStatus,
      favoritesError,
      reloadFavorites,
      getAuthenticatedCustomerUser,
      markSharedConversationRead,
      profile,
      profileError,
      profileImageError,
      profileStatus,
      bookingsError,
      bookingsRealtimeError,
      bookingsStatus,
      isDemoCustomer,
      isRealCustomer,
      toggleRemoteFavorite,
      recentSearches,
      reloadAddresses,
      reloadBookings,
      reloadProfile,
      recentlyViewedProviderIds,
      sendSharedMessage,
      sharedConversations,
      setRemoteBookings,
      updateProfile,
      updateProfileImage,
      updateSharedBookingStatus,
    ],
  );

  return (
    <CustomerDemoContext.Provider value={value}>
      {children}
    </CustomerDemoContext.Provider>
  );
}

export function useCustomerDemo() {
  const context = useContext(CustomerDemoContext);
  if (!context) {
    throw new Error("useCustomerDemo must be used within CustomerDemoProvider.");
  }
  return context;
}
