import { useEffect, useState } from "react";
import { router, useLocalSearchParams } from "expo-router";
import * as ImagePicker from "expo-image-picker";
import {
  Alert,
  ActivityIndicator,
  Image,
  Pressable,
  Text,
  View,
} from "react-native";
import { CustomerScreen } from "../../../components/customer/CustomerScreen";
import { DemoBanner } from "../../../components/customer/DemoBanner";
import { EmptyState } from "../../../components/customer/EmptyState";
import { ProfileMenuRow } from "../../../components/customer/ProfileMenuRow";
import { ProviderCard } from "../../../components/customer/ProviderCard";
import { PrimaryButton } from "../../../components/common/PrimaryButton";
import { TextField } from "../../../components/common/TextField";
import { TextArea } from "../../../components/common/TextArea";
import { NotificationInbox } from "../../../components/common/NotificationInbox";
import { colors } from "../../../constants/design-system";
import { useCustomerDemo } from "../../../features/customer/CustomerDemoProvider";
import { useDemoSession } from "../../../features/demo-session/DemoSessionProvider";
import { useDemoMarketplace } from "../../../features/demo-marketplace/DemoMarketplaceProvider";
import {
  createCustomerComplaint,
  loadMyCustomerComplaints,
  type CustomerComplaintSummary,
} from "../../../features/catalog/catalogService";
import { useServiceCategories } from "../../../features/catalog/useServiceCategories";
import { supabase } from "../../../lib/supabase";
import type { CustomerProfile } from "../../../types/customer";
import { getFriendlyBackendError } from "../../../utils/backend-error";

type CustomerReviewRow = {
  id: string;
  provider_id: string;
  rating: number;
  comment: string;
  created_at: string;
};

const sectionTitles: Record<string, string> = {
  "edit-profile": "Edit profile",
  addresses: "Saved addresses",
  favorites: "Favorite professionals",
  reviews: "My reviews",
  notifications: "Notifications",
  "payment-methods": "Payment methods",
  "account-settings": "Account settings",
  "change-password": "Change password",
  "privacy-settings": "Privacy settings",
  support: "Help and support",
  "report-problem": "Report a problem",
  logout: "Log out",
  "delete-account": "Delete account",
};

export default function CustomerProfileSectionScreen() {
  const params = useLocalSearchParams<{ section: string }>();
  const section = typeof params.section === "string" ? params.section : "";
  const {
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
    toggleFavorite,
    addresses,
    addressStatus,
    addressError,
    bookings,
    bookingsStatus,
    isDemoCustomer,
    reloadAddresses,
    addAddress,
    updateAddress,
    deleteAddress,
    setDefaultAddress,
  } = useCustomerDemo();
  const { categories } = useServiceCategories(isDemoCustomer);
  const { clearAccount } = useDemoSession();
  const { publicProviders } = useDemoMarketplace();
  const [addressLabel, setAddressLabel] = useState("");
  const [addressText, setAddressText] = useState("");
  const [editingAddressId, setEditingAddressId] = useState<string | null>(null);
  const [isSavingAddress, setIsSavingAddress] = useState(false);
  const [addressActionId, setAddressActionId] = useState<string | null>(null);
  const [currentPassword, setCurrentPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [notice, setNotice] = useState("");
  const [logoutError, setLogoutError] = useState<string>();
  const [isLoggingOut, setIsLoggingOut] = useState(false);
  const [myReviews, setMyReviews] = useState<CustomerReviewRow[]>([]);
  const [reviewsLoading, setReviewsLoading] = useState(false);
  const [reviewsError, setReviewsError] = useState("");
  const [customerComplaints, setCustomerComplaints] = useState<CustomerComplaintSummary[]>([]);
  const [complaintsLoading, setComplaintsLoading] = useState(false);
  const [complaintsError, setComplaintsError] = useState("");
  const [complaintBookingId, setComplaintBookingId] = useState("");
  const [complaintReason, setComplaintReason] = useState("");
  const [isSubmittingComplaint, setIsSubmittingComplaint] = useState(false);

  useEffect(() => {
    if (section !== "reviews") return;
    let active = true;
    void (async () => {
      await Promise.resolve();
      if (!active) return;
      setReviewsLoading(true);
      setReviewsError("");
      try {
        const { data: userData, error: userError } = await supabase.auth.getUser();
        if (userError) throw userError;
        if (!userData.user) throw new Error("Sign in to view your reviews.");
        const { data, error } = await supabase
          .from("provider_reviews")
          .select("id,provider_id,rating,comment,created_at")
          .eq("customer_id", userData.user.id)
          .order("created_at", { ascending: false });
        if (error) throw error;
        if (active) setMyReviews((data ?? []) as CustomerReviewRow[]);
      } catch (error) {
        if (active) {
          setReviewsError(
            getFriendlyBackendError(error, "Your reviews could not be loaded."),
          );
        }
      } finally {
        if (active) setReviewsLoading(false);
      }
    })();
    return () => { active = false; };
  }, [section]);

  useEffect(() => {
    if (section !== "report-problem") return;
    let active = true;
    void Promise.resolve().then(() => {
      if (!active) return;
      setComplaintsLoading(true);
      setComplaintsError("");
      return loadMyCustomerComplaints()
        .then((result) => {
          if (active) setCustomerComplaints(result);
        })
        .catch((error: unknown) => {
          if (active) {
            setComplaintsError(
              getFriendlyBackendError(error, "Your reports could not be loaded."),
            );
          }
        })
        .finally(() => {
          if (active) setComplaintsLoading(false);
        });
    });
    return () => { active = false; };
  }, [section]);

  if (!sectionTitles[section]) {
    return (
      <CustomerScreen title="Profile section unavailable" onBack={() => router.back()}>
        <DemoBanner message="This section is not available in the customer demo." />
      </CustomerScreen>
    );
  }

  function showNotice(message: string) {
    setNotice(message);
  }

  async function logOut() {
    setLogoutError(undefined);
    setIsLoggingOut(true);
    try {
      const { error } = await supabase.auth.signOut();
      if (error) {
        setLogoutError(error.message);
        return;
      }

      clearAccount();
      router.replace("/");
    } catch (error) {
      setLogoutError(
        error instanceof Error
          ? error.message
          : "Unable to log out. Please try again.",
      );
    } finally {
      setIsLoggingOut(false);
    }
  }

  async function saveAddress() {
    const cleanLabel = addressLabel.trim();
    const cleanAddress = addressText.trim();
    if (!cleanLabel || !cleanAddress) {
      showNotice("Enter an address label and service address.");
      return;
    }
    if (isSavingAddress || addressActionId) return;

    setIsSavingAddress(true);
    try {
      if (editingAddressId) {
        await updateAddress(editingAddressId, cleanLabel, cleanAddress);
        showNotice("Saved address updated.");
      } else {
        await addAddress(cleanLabel, cleanAddress);
        showNotice("Address saved.");
      }
      setEditingAddressId(null);
      setAddressLabel("");
      setAddressText("");
    } catch (error) {
      showNotice(
        error instanceof Error
          ? error.message
          : "Unable to save the address. Please try again.",
      );
    } finally {
      setIsSavingAddress(false);
    }
  }

  async function chooseDefaultAddress(addressId: string) {
    if (isSavingAddress || addressActionId) return;
    setAddressActionId(addressId);
    try {
      await setDefaultAddress(addressId);
      showNotice("Default address updated.");
    } catch (error) {
      showNotice(
        error instanceof Error
          ? error.message
          : "Unable to update the default address. Please try again.",
      );
    } finally {
      setAddressActionId(null);
    }
  }

  function editAddress(addressId: string) {
    const savedAddress = addresses.find((address) => address.id === addressId);
    if (!savedAddress || isSavingAddress || addressActionId) return;
    setEditingAddressId(savedAddress.id);
    setAddressLabel(savedAddress.label);
    setAddressText(savedAddress.address);
  }

  function cancelAddressEdit() {
    setEditingAddressId(null);
    setAddressLabel("");
    setAddressText("");
  }

  async function removeAddress(addressId: string) {
    if (isSavingAddress || addressActionId) return;
    setAddressActionId(addressId);
    try {
      await deleteAddress(addressId);
      if (editingAddressId === addressId) {
        cancelAddressEdit();
      }
      showNotice("Address deleted.");
    } catch (error) {
      showNotice(
        error instanceof Error
          ? error.message
          : "Unable to delete the address. Please try again.",
      );
    } finally {
      setAddressActionId(null);
    }
  }

  function confirmDeleteAddress(addressId: string) {
    Alert.alert(
      "Delete saved address?",
      "This address will be removed from your HomeFix account.",
      [
        { text: "Cancel", style: "cancel" },
        {
          text: "Delete",
          style: "destructive",
          onPress: () => void removeAddress(addressId),
        },
      ],
    );
  }

  async function submitPasswordChange() {
    if (!currentPassword || newPassword.length < 8) {
      showNotice("Enter your current password and a new password with at least 8 characters.");
      return;
    }
    if (newPassword !== confirmPassword) {
      showNotice("The new password and confirmation do not match.");
      return;
    }
    try {
      const { data: userData, error: userError } = await supabase.auth.getUser();
      if (userError) throw userError;
      const email = userData.user?.email;
      if (!email) throw new Error("Sign in again before changing your password.");
      const { error: verifyError } = await supabase.auth.signInWithPassword({
        email,
        password: currentPassword,
      });
      if (verifyError) throw new Error("Your current password is incorrect.");
      const { error: updateError } = await supabase.auth.updateUser({
        password: newPassword,
      });
      if (updateError) throw updateError;
      showNotice("Your password was changed successfully.");
      setCurrentPassword("");
      setNewPassword("");
      setConfirmPassword("");
    } catch (passwordError) {
      showNotice(
        passwordError instanceof Error
          ? passwordError.message
          : "Your password could not be changed.",
      );
    }
  }

  async function submitComplaint() {
    const booking = bookings.find((item) => item.id === complaintBookingId);
    if (!booking) {
      setComplaintsError("Select one of your bookings before submitting a report.");
      return;
    }
    if (complaintReason.trim().length < 8) {
      setComplaintsError("Describe the issue in at least 8 characters.");
      return;
    }
    if (customerComplaints.some((item) => item.booking_id === booking.id)) {
      setComplaintsError("A report has already been submitted for this booking.");
      return;
    }

    setIsSubmittingComplaint(true);
    setComplaintsError("");
    try {
      await createCustomerComplaint({
        bookingId: booking.id,
        reason: complaintReason,
      });
      setComplaintReason("");
      setComplaintBookingId("");
      setCustomerComplaints(await loadMyCustomerComplaints());
    } catch (error) {
      setComplaintsError(
        error instanceof Error ? error.message : "The report could not be submitted.",
      );
    } finally {
      setIsSubmittingComplaint(false);
    }
  }

  function renderContent() {
    switch (section) {
      case "edit-profile":
        if (profileStatus === "loading") {
          return (
            <View className="items-center justify-center rounded-homefix-lg border border-homefix-border bg-homefix-surface p-6">
              <ActivityIndicator color={colors.primary} />
              <Text className="mt-3 text-sm text-homefix-muted">
                Loading your profile...
              </Text>
            </View>
          );
        }
        if (profileStatus === "error") {
          return (
            <>
              <Text className="mb-3 text-sm text-homefix-error">
                {profileError}
              </Text>
              <PrimaryButton
                title="Retry loading profile"
                onPress={() => void reloadProfile()}
              />
            </>
          );
        }
        return (
          <CustomerProfileEditor
            profile={profile}
            profileImageError={profileImageError}
            isDemoCustomer={isDemoCustomer}
            updateProfile={updateProfile}
            updateProfileImage={updateProfileImage}
          />
        );
      case "addresses":
        return (
          <>
            {isDemoCustomer ? (
              <DemoBanner message="Saved addresses belong to this local demo and are not shared with a provider." />
            ) : null}
            {addressStatus === "loading" ? (
              <View
                accessibilityRole="progressbar"
                className="mb-3 flex-row items-center gap-2 rounded-homefix-md border border-homefix-border bg-homefix-surface p-3"
              >
                <ActivityIndicator color={colors.primary} />
                <Text className="text-sm text-homefix-muted">
                  Loading saved addresses...
                </Text>
              </View>
            ) : null}
            {addressError ? (
              <View
                accessibilityRole="alert"
                className="mb-3 gap-2 rounded-homefix-md border border-homefix-error bg-homefix-surface p-3"
              >
                <Text className="text-sm text-homefix-error">
                  {addressError}
                </Text>
                <Pressable
                  accessibilityRole="button"
                  onPress={() => void reloadAddresses()}
                  className="min-h-11 justify-center"
                >
                  <Text className="text-sm font-bold text-homefix-primary">
                    Retry
                  </Text>
                </Pressable>
              </View>
            ) : null}
            {addresses.map((address) => (
              <View
                key={address.id}
                className="mb-2 rounded-homefix-md border border-homefix-border bg-homefix-surface p-3"
              >
                <View className="flex-row items-start gap-2">
                  <Pressable
                    accessibilityRole="button"
                    accessibilityState={{
                      selected: address.isDefault,
                      disabled:
                        address.isDefault ||
                        Boolean(addressActionId) ||
                        isSavingAddress,
                    }}
                    disabled={
                      address.isDefault ||
                      Boolean(addressActionId) ||
                      isSavingAddress
                    }
                    onPress={() => void chooseDefaultAddress(address.id)}
                    className="min-h-11 flex-1 justify-center gap-1"
                  >
                    <Text className="text-sm font-bold text-homefix-navy">
                      {address.label}
                    </Text>
                    <Text className="text-sm leading-5 text-homefix-muted">
                      {address.address}
                    </Text>
                    <Text
                      className={`mt-1 text-xs font-bold ${
                        address.isDefault
                          ? "text-homefix-success"
                          : "text-homefix-primary"
                      }`}
                    >
                      {address.isDefault
                        ? "Default address"
                        : "Set as default"}
                    </Text>
                  </Pressable>
                </View>
                <View className="mt-2 flex-row justify-end gap-4 border-t border-homefix-border pt-2">
                  <Pressable
                    accessibilityRole="button"
                    disabled={Boolean(addressActionId) || isSavingAddress}
                    onPress={() => editAddress(address.id)}
                    className="min-h-11 justify-center px-2"
                  >
                    <Text className="text-xs font-bold text-homefix-primary">
                      Edit
                    </Text>
                  </Pressable>
                  <Pressable
                    accessibilityRole="button"
                    disabled={Boolean(addressActionId) || isSavingAddress}
                    onPress={() => confirmDeleteAddress(address.id)}
                    className="min-h-11 justify-center px-2"
                  >
                    <Text className="text-xs font-bold text-homefix-error">
                      Delete
                    </Text>
                  </Pressable>
                </View>
              </View>
            ))}
            {addressStatus === "ready" && addresses.length === 0 ? (
              <Text className="mb-3 text-sm text-homefix-muted">
                No saved addresses yet.
              </Text>
            ) : null}
            <Text className="mb-3 mt-4 text-base font-extrabold text-homefix-navy">
              {editingAddressId ? "Edit address" : "Add an address"}
            </Text>
            <TextField
              label="Address label"
              placeholder="Home, Work..."
              value={addressLabel}
              onChangeText={setAddressLabel}
              editable={!isSavingAddress}
            />
            <TextField
              label="Service address"
              placeholder="Street, area, city"
              value={addressText}
              onChangeText={setAddressText}
              multiline
              editable={!isSavingAddress}
            />
            <PrimaryButton
              title={editingAddressId ? "Save changes" : "Add address"}
              onPress={() => void saveAddress()}
              disabled={
                addressStatus !== "ready" ||
                isSavingAddress ||
                Boolean(addressActionId)
              }
              loading={isSavingAddress}
            />
            {editingAddressId ? (
              <Pressable
                accessibilityRole="button"
                disabled={isSavingAddress}
                onPress={cancelAddressEdit}
                className="mt-2 min-h-11 items-center justify-center"
              >
                <Text className="text-sm font-semibold text-homefix-primary">
                  Cancel editing
                </Text>
              </Pressable>
            ) : null}
          </>
        );
      case "favorites": {
        const savedProviders = publicProviders.filter((provider) =>
          favorites.some((favorite) => favorite.providerId === provider.id),
        );
        return (
          <>
            {isDemoCustomer ? (
              <DemoBanner message="Favorites for the sample account are stored only for this session. Sign in to save providers to your account." />
            ) : null}
            {favoritesStatus === "loading" ? (
              <ActivityIndicator accessibilityLabel="Loading saved providers" />
            ) : null}
            {favoritesError ? (
              <Text accessibilityRole="alert" className="mb-3 text-sm text-homefix-error">
                {favoritesError}
              </Text>
            ) : null}
            {savedProviders.length ? (
              savedProviders.map((provider) => (
                <ProviderCard
                  key={provider.id}
                  provider={provider}
                  categories={categories}
                  isFavorite
                  onOpen={() =>
                    router.push({
                      pathname: "/(customer)/providers/[providerId]",
                      params: { providerId: provider.id },
                    })
                  }
                  onToggleFavorite={() => toggleFavorite(provider.id)}
                />
              ))
            ) : (
              <EmptyState
                title="No favorites yet"
                message="Save a professional's profile to find them here."
                actionLabel="Explore professionals"
                onAction={() => router.navigate("/(customer)/(tabs)/search")}
              />
            )}
          </>
        );
      }
      case "reviews":
        return (
          <>
            {reviewsLoading ? <ActivityIndicator accessibilityLabel="Loading reviews" /> : null}
            {reviewsError ? (
              <Text accessibilityRole="alert" className="mb-3 text-sm text-homefix-error">
                {reviewsError}
              </Text>
            ) : null}
            {myReviews.map((review) => {
              const provider = publicProviders.find(
                (item) => item.id === review.provider_id,
              );
              return (
                <View
                  key={review.id}
                  className="mb-3 rounded-homefix-md border border-homefix-border bg-homefix-surface p-3"
                >
                  <Text className="text-sm font-bold text-homefix-navy">
                    {provider?.fullName ?? "Home service provider"}
                  </Text>
                  <Text className="mt-1 text-xs font-bold text-homefix-primary">
                    {"★".repeat(review.rating)} · {new Date(review.created_at).toLocaleDateString()}
                  </Text>
                  <Text className="mt-1 text-sm leading-5 text-homefix-muted">
                    {review.comment}
                  </Text>
                </View>
              );
            })}
            {!reviewsLoading && !reviewsError && myReviews.length === 0 ? (
              <EmptyState
                title="No reviews yet"
                message="Reviews you submit for completed bookings will appear here."
              />
            ) : null}
          </>
        );
      case "notifications":
        return (
          <NotificationInbox role="customer" />
        );
      case "payment-methods":
        return (
          <>
            <DemoBanner message="Demo preview only. No payment details can be added, stored, or charged." />
            <View className="mb-3 rounded-homefix-md border border-homefix-border bg-homefix-surface p-3">
              <Text className="text-sm font-bold text-homefix-navy">
                Payment methods
              </Text>
              <Text className="mt-1 text-sm leading-5 text-homefix-muted">
                Payment processing is not connected. Do not enter real card or bank details.
              </Text>
            </View>
            <PrimaryButton
              title="Add payment method (preview)"
              variant="outline"
              onPress={() => showNotice("Payment setup is not available in this demo.")}
            />
          </>
        );
      case "account-settings":
        return (
          <View className="overflow-hidden rounded-homefix-lg border border-homefix-border bg-homefix-surface">
            <ProfileMenuRow
              icon="⌑"
              title="Change password"
              subtitle="Update your secure account password"
              onPress={() =>
                router.push({
                  pathname: "/(customer)/profile/[section]",
                  params: { section: "change-password" },
                })
              }
            />
            <ProfileMenuRow
              icon="◉"
              title="Privacy settings"
              onPress={() =>
                router.push({
                  pathname: "/(customer)/profile/[section]",
                  params: { section: "privacy-settings" },
                })
              }
            />
            <ProfileMenuRow
              icon="↪"
              title="Log out"
              onPress={() =>
                router.push({
                  pathname: "/(customer)/profile/[section]",
                  params: { section: "logout" },
                })
              }
            />
            <ProfileMenuRow
              icon="!"
              title="Delete account"
              onPress={() =>
                router.push({
                  pathname: "/(customer)/profile/[section]",
                  params: { section: "delete-account" },
                })
              }
            />
          </View>
        );
      case "change-password":
        return (
          <>
            <DemoBanner message="Your password is changed through your verified Supabase session. Keep your password private." />
            <TextField
              label="Current password"
              value={currentPassword}
              onChangeText={setCurrentPassword}
              secure
              autoCapitalize="none"
            />
            <TextField
              label="New password"
              value={newPassword}
              onChangeText={setNewPassword}
              secure
              autoCapitalize="none"
            />
            <TextField
              label="Confirm new password"
              value={confirmPassword}
              onChangeText={setConfirmPassword}
              secure
              autoCapitalize="none"
            />
            <PrimaryButton title="Change password" onPress={() => void submitPasswordChange()} />
          </>
        );
      case "privacy-settings":
        return (
          <>
            <DemoBanner message="HomeFix sends in-app booking and message updates. Push alerts and marketing preferences are not implemented." />
            <Pressable
              accessibilityRole="button"
              onPress={() => router.push("/(auth)/privacy")}
              className="min-h-[46px] justify-center"
            >
              <Text className="text-sm font-bold text-homefix-primary">
                Read the privacy policy
              </Text>
            </Pressable>
          </>
        );
      case "support":
        return (
          <>
            <DemoBanner message="A general support inbox is not configured. Booking-specific reports are sent securely to the HomeFix admin team." />
            <View className="mb-3 rounded-homefix-md border border-homefix-border bg-homefix-surface p-3">
              <Text className="text-sm font-bold text-homefix-navy">
                Common questions
              </Text>
              <Text className="mt-1 text-sm leading-5 text-homefix-muted">
                • Booking requests and messages are stored in your HomeFix account.
                {"\n"}• In-app booking, message, and verification notifications are available.
                {"\n"}• Payment processing is intentionally unavailable.
              </Text>
            </View>
            <PrimaryButton
              title="Report a booking problem"
              onPress={() =>
                router.push({
                  pathname: "/(customer)/profile/[section]",
                  params: { section: "report-problem" },
                })
              }
            />
          </>
        );
      case "report-problem":
        return (
          <>
            <DemoBanner message="Select a booking and describe the issue. Reports are private to you and authorized HomeFix admins." />
            {bookingsStatus !== "ready" ? (
              <Text className="mb-3 text-sm text-homefix-muted">
                {bookingsStatus === "loading"
                  ? "Loading your bookings..."
                  : "Your booking list is unavailable. Retry from Booking history before submitting a report."}
              </Text>
            ) : null}
            {bookings
              .filter((booking) => !customerComplaints.some((item) => item.booking_id === booking.id))
              .map((booking) => (
                <Pressable
                  key={booking.id}
                  accessibilityRole="radio"
                  accessibilityState={{ checked: complaintBookingId === booking.id }}
                  onPress={() => setComplaintBookingId(booking.id)}
                  className={`mb-2 rounded-homefix-md border p-3 ${
                    complaintBookingId === booking.id
                      ? "border-homefix-primary bg-homefix-primary-soft"
                      : "border-homefix-border bg-homefix-surface"
                  }`}
                >
                  <Text className="text-sm font-bold text-homefix-navy">
                    {booking.reference} · {booking.categoryId}
                  </Text>
                  <Text className="mt-1 text-xs text-homefix-muted">
                    {booking.status} · {booking.preferredDate}
                  </Text>
                </Pressable>
              ))}
            <TextArea
              label="Describe the problem"
              placeholder="Tell us what happened with this booking"
              value={complaintReason}
              onChangeText={setComplaintReason}
            />
            {complaintsLoading ? <ActivityIndicator accessibilityLabel="Loading reports" /> : null}
            {complaintsError ? (
              <Text accessibilityRole="alert" className="mb-3 text-sm text-homefix-error">
                {complaintsError}
              </Text>
            ) : null}
            <PrimaryButton
              title="Submit report"
              onPress={() => void submitComplaint()}
              loading={isSubmittingComplaint}
              disabled={bookingsStatus !== "ready" || isSubmittingComplaint || !complaintBookingId}
            />
            <Text className="mb-2 mt-5 text-base font-extrabold text-homefix-navy">
              Your submitted reports
            </Text>
            {customerComplaints.map((complaint) => (
              <View
                key={complaint.id}
                className="mb-2 rounded-homefix-md border border-homefix-border bg-homefix-surface p-3"
              >
                <Text className="text-xs font-bold uppercase text-homefix-primary">
                  {complaint.status.replace("_", " ")}
                </Text>
                <Text className="mt-1 text-sm leading-5 text-homefix-navy">
                  {complaint.reason}
                </Text>
                <Text className="mt-1 text-xs text-homefix-muted">
                  Updated {new Date(complaint.updated_at).toLocaleDateString()}
                </Text>
              </View>
            ))}
          </>
        );
      case "logout":
        return (
          <>
            <DemoBanner message="This signs you out of your HomeFix customer account." />
            <View className="mb-3 rounded-homefix-md border border-homefix-border bg-homefix-surface p-3">
              <Text className="text-sm font-bold text-homefix-navy">
                Log out of your account?
              </Text>
              <Text className="mt-1 text-sm leading-5 text-homefix-muted">
                Your active Supabase session will be ended and you will return to the
                HomeFix welcome screen.
              </Text>
            </View>
            {logoutError ? (
              <Text className="mb-3 text-xs text-homefix-error">{logoutError}</Text>
            ) : null}
            <PrimaryButton
              title="Log out"
              onPress={() => void logOut()}
              loading={isLoggingOut}
            />
          </>
        );
      case "delete-account":
        return (
          <>
            <DemoBanner message="Self-service account deletion and in-app support contact details are not configured. Your account remains active until you request deletion through an official HomeFix support channel." />
            <View className="mb-3 rounded-homefix-md border border-homefix-border bg-homefix-surface p-3">
              <Text className="text-sm font-bold text-homefix-navy">
                Account deletion unavailable
              </Text>
              <Text className="mt-1 text-sm leading-5 text-homefix-muted">
                This app cannot safely delete Auth accounts from a mobile client. Ask your HomeFix administrator for the official account-deletion contact. You can log out at any time.
              </Text>
            </View>
            <PrimaryButton
              title="Cancel"
              variant="outline"
              onPress={() => router.back()}
            />
          </>
        );
      default:
        return null;
    }
  }

  return (
    <CustomerScreen
      title={sectionTitles[section]}
      onBack={() => router.back()}
    >
      {renderContent()}
      {notice ? (
        <Text
          accessibilityLiveRegion="polite"
          className="mt-3 text-sm font-semibold leading-5 text-homefix-primary"
        >
          {notice}
        </Text>
      ) : null}
    </CustomerScreen>
  );
}

function CustomerProfileEditor({
  profile,
  profileImageError,
  isDemoCustomer,
  updateProfile,
  updateProfileImage,
}: {
  profile: CustomerProfile;
  profileImageError: string | null;
  isDemoCustomer: boolean;
  updateProfile: (
    changes: Pick<CustomerProfile, "fullName" | "phone">,
  ) => Promise<void>;
  updateProfileImage: (
    asset: ImagePicker.ImagePickerAsset,
  ) => Promise<{ cleanupWarning: boolean }>;
}) {
  const [fullName, setFullName] = useState(profile.fullName);
  const [phone, setPhone] = useState(profile.phone);
  const [selectedImage, setSelectedImage] =
    useState<ImagePicker.ImagePickerAsset | null>(null);
  const [saveError, setSaveError] = useState<string>();
  const [imageError, setImageError] = useState<string>();
  const [notice, setNotice] = useState("");
  const [isSaving, setIsSaving] = useState(false);
  const [isSavingImage, setIsSavingImage] = useState(false);

  async function chooseProfileImage() {
    setImageError(undefined);
    setNotice("");
    try {
      const permission =
        await ImagePicker.requestMediaLibraryPermissionsAsync();
      if (!permission.granted) {
        setImageError("Allow photo library access to choose a profile photo.");
        return;
      }

      const result = await ImagePicker.launchImageLibraryAsync({
        mediaTypes: ["images"],
        allowsEditing: true,
        aspect: [1, 1],
        quality: 0.85,
      });
      if (!result.canceled) {
        setSelectedImage(result.assets[0]);
      }
    } catch (error) {
      setImageError(
        getFriendlyBackendError(error, "Unable to choose a profile photo."),
      );
    }
  }

  async function saveProfileImage() {
    if (!selectedImage) return;
    setImageError(undefined);
    setNotice("");
    setIsSavingImage(true);
    try {
      const result = await updateProfileImage(selectedImage);
      setSelectedImage(null);
      setNotice(
        isDemoCustomer
          ? "Profile photo saved for this demo session only."
          : result.cleanupWarning
            ? "Profile photo saved, but the previous photo could not be removed."
            : "Profile photo saved to your HomeFix account.",
      );
    } catch (error) {
      setImageError(
        getFriendlyBackendError(error, "Your profile photo could not be saved."),
      );
    } finally {
      setIsSavingImage(false);
    }
  }

  async function saveProfile() {
    const cleanName = fullName.trim();
    const cleanPhone = phone.trim();
    if (!cleanName || cleanPhone.length < 7) {
      setSaveError("Enter your name and a valid phone number.");
      setNotice("");
      return;
    }

    setSaveError(undefined);
    setNotice("");
    setIsSaving(true);
    try {
      await updateProfile({ fullName: cleanName, phone: cleanPhone });
      setNotice(
        isDemoCustomer
          ? "Profile changes saved for this demo session only."
          : "Profile changes saved to your HomeFix account.",
      );
    } catch (error) {
      setSaveError(
        error instanceof Error
          ? error.message
          : "Unable to save your profile. Please try again.",
      );
    } finally {
      setIsSaving(false);
    }
  }

  return (
    <>
      {isDemoCustomer ? (
        <DemoBanner message="Profile changes are local to this demo session and are not saved to Supabase." />
      ) : null}
      <View className="mb-4 rounded-homefix-md border border-homefix-border bg-homefix-surface p-4">
        <View className="mb-3 flex-row items-center gap-4">
          <View className="h-[72px] w-[72px] items-center justify-center overflow-hidden rounded-full bg-homefix-primary-soft">
            {selectedImage?.uri || profile.avatarUrl ? (
              <Image
                source={{ uri: selectedImage?.uri ?? profile.avatarUrl }}
                style={{ width: 72, height: 72 }}
                resizeMode="cover"
                accessibilityLabel="Customer profile photo"
              />
            ) : (
              <Text className="text-xl font-bold text-homefix-primary">
                {profile.fullName
                  .trim()
                  .split(/\s+/)
                  .slice(0, 2)
                  .map((part) => part[0] ?? "")
                  .join("")
                  .toUpperCase() || "HF"}
              </Text>
            )}
          </View>
          <View className="flex-1">
            <Text className="mb-1 text-sm font-bold text-homefix-navy">
              Profile photo
            </Text>
            <Pressable
              accessibilityRole="button"
              disabled={isSavingImage}
              onPress={() => void chooseProfileImage()}
              className="self-start py-1"
            >
              <Text className="font-semibold text-homefix-primary">
                {selectedImage ? "Choose a different photo" : "Choose photo"}
              </Text>
            </Pressable>
            {profileImageError ? (
              <Text className="mt-1 text-xs leading-5 text-homefix-error">
                {profileImageError}
              </Text>
            ) : null}
          </View>
        </View>
        {imageError ? (
          <Text className="mb-3 text-sm text-homefix-error">{imageError}</Text>
        ) : null}
        {selectedImage ? (
          <PrimaryButton
            title="Save profile photo"
            onPress={() => void saveProfileImage()}
            loading={isSavingImage}
          />
        ) : null}
      </View>
      <View className="mb-4 rounded-homefix-md border border-homefix-soft-border bg-homefix-primary-soft p-3">
        <Text className="text-xs leading-[18px] text-homefix-navy">
          {isDemoCustomer
            ? "Your demo profile changes stay on this device for the current session."
            : "Your name and phone number are saved to your HomeFix account."}
        </Text>
      </View>
      <TextField label="Full name" value={fullName} onChangeText={setFullName} />
      <TextField
        label="Email address"
        value={profile.email}
        editable={false}
        selectTextOnFocus={false}
      />
      <Text className="mb-3 text-xs leading-5 text-homefix-muted">
        Email changes will be connected to Supabase Auth separately.
      </Text>
      <TextField
        label="Phone number"
        value={phone}
        onChangeText={setPhone}
        keyboardType="phone-pad"
      />
      {saveError ? (
        <Text className="mb-3 text-sm text-homefix-error">{saveError}</Text>
      ) : null}
      <PrimaryButton
        title="Save changes"
        onPress={() => void saveProfile()}
        loading={isSaving}
      />
      {notice ? (
        <Text className="mt-3 text-sm font-semibold leading-5 text-homefix-primary">
          {notice}
        </Text>
      ) : null}
    </>
  );
}
