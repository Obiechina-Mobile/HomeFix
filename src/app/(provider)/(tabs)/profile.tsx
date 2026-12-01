import { useState } from "react";
import { router } from "expo-router";
import { Image, Pressable, Text, View } from "react-native";
import { CustomerScreen } from "../../../components/customer/CustomerScreen";
import { ProviderDemoBanner } from "../../../components/provider/ProviderDemoBanner";
import { PrimaryButton } from "../../../components/common/PrimaryButton";
import { useDemoSession } from "../../../features/demo-session/DemoSessionProvider";
import { useProviderDemo } from "../../../features/provider/ProviderDemoProvider";
import { useServiceCategories } from "../../../features/catalog/useServiceCategories";
import { supabase } from "../../../lib/supabase";

const verificationLabels = {
  not_submitted: "Not submitted",
  pending_review: "Pending review",
  approved: "Approved",
  rejected: "Rejected",
  correction_required: "Correction required",
} as const;

export default function ProviderProfileScreen() {
  const { account, clearAccount } = useDemoSession();
  const [isLoggingOut, setIsLoggingOut] = useState(false);
  const [logoutError, setLogoutError] = useState<string>();
  const {
    profile,
    marketplaceDataSaveError,
    verificationStatus,
    verificationLoadState,
    toggleAvailability,
  } = useProviderDemo();
  const isRemoteProviderAccount =
    account?.role === "worker" && !account.isSampleAccount;
  const { categories } = useServiceCategories(!isRemoteProviderAccount);
  async function signOut() {
    if (isLoggingOut) {
      return;
    }

    setIsLoggingOut(true);
    setLogoutError(undefined);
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
          : "Unable to log out. Please check your connection and try again.",
      );
    } finally {
      setIsLoggingOut(false);
    }
  }

  return (
    <CustomerScreen
      title="Provider profile"
      subtitle="Manage your public service profile and provider account."
    >
      {!isRemoteProviderAccount ? (
        <ProviderDemoBanner message="This is a sample provider account. Its changes are local and are not visible to customers." />
      ) : null}
      {marketplaceDataSaveError ? (
        <Text className="mb-3 text-xs text-homefix-error">
          {marketplaceDataSaveError}
        </Text>
      ) : null}
      <View className="mb-3 flex-row items-center gap-3 rounded-homefix-lg border border-homefix-border bg-homefix-surface p-4">
        {profile.profileImageUrl ? (
          <Image
            source={{ uri: profile.profileImageUrl }}
            className="h-[72px] w-[72px] rounded-full bg-homefix-primary-soft"
            accessibilityLabel={`${profile.fullName} profile photo`}
          />
        ) : (
          <View className="h-[72px] w-[72px] items-center justify-center rounded-full bg-homefix-primary-soft">
            <Text className="text-xl font-bold text-homefix-primary">
              {profile.fullName
                .trim()
                .split(/\s+/)
                .slice(0, 2)
                .map((part) => part[0] ?? "")
                .join("")
                .toUpperCase() || "HF"}
            </Text>
          </View>
        )}
        <View className="flex-1 gap-1">
          <Text className="text-lg font-extrabold text-homefix-navy">
            {profile.fullName || "Provider name"}
          </Text>
          {profile.businessName ? (
            <Text className="text-sm text-homefix-muted">{profile.businessName}</Text>
          ) : null}
          <Text className="text-xs text-homefix-muted">
            {profile.email || "Email not added"} · {profile.phone || "Phone not added"}
          </Text>
          <Text className="text-xs text-homefix-muted">
            {profile.location || "Location not added"}
          </Text>
        </View>
      </View>

      <View className="mb-3 rounded-homefix-lg border border-homefix-border bg-homefix-surface p-4">
        <View className="flex-row items-start justify-between gap-3">
          <View className="flex-1">
            <Text className="text-xs font-bold uppercase tracking-[0.5px] text-homefix-muted">
              {isRemoteProviderAccount
                ? "Identity verification"
                : "Identity verification · demo"}
            </Text>
            <Text className="mt-1 text-sm font-bold text-homefix-navy">
              {isRemoteProviderAccount && verificationLoadState === "loading"
                ? "Loading status..."
                : isRemoteProviderAccount && verificationLoadState === "error"
                  ? "Status unavailable"
                  : verificationLabels[verificationStatus]}
            </Text>
          </View>
          <Pressable
            accessibilityRole="button"
            onPress={() =>
              router.push(
                verificationStatus === "not_submitted"
                  ? "/(provider)/verification"
                  : "/(provider)/verification/pending",
              )
            }
            className="min-h-10 justify-center"
          >
            <Text className="text-xs font-bold text-homefix-primary">
              View status
            </Text>
          </Pressable>
        </View>
        <Text className="mt-2 text-xs leading-[18px] text-homefix-muted">
          Verification details and identity files are never displayed on your public
          profile or portfolio.
        </Text>
      </View>

      <View className="mb-3 rounded-homefix-lg border border-homefix-border bg-homefix-surface p-4">
        <Text className="text-sm font-bold text-homefix-navy">Services</Text>
        <Text className="mt-1 text-xs leading-[18px] text-homefix-muted">
          {profile.categoryIds.length
            ? profile.categoryIds
                .map((id) => categories.find((category) => category.id === id)?.name)
                .filter(Boolean)
                .join(" · ")
            : "No services selected yet"}
        </Text>
        <Text className="mt-3 text-sm font-bold text-homefix-navy">About</Text>
        <Text className="mt-1 text-xs leading-[18px] text-homefix-muted">
          {profile.biography || "Add a short professional biography."}
        </Text>
        <Text className="mt-3 text-xs text-homefix-muted">
          {profile.yearsExperience} years experience · Service areas:{" "}
          {profile.serviceAreas.length ? profile.serviceAreas.join(", ") : "not added"}
        </Text>
        <Text className="mt-1 text-xs text-homefix-muted">
          Working hours: {profile.workingHours || "not added"}
        </Text>
      </View>

      <View className="mb-3 flex-row items-center justify-between rounded-homefix-lg border border-homefix-border bg-homefix-surface p-4">
        <View>
          <Text className="text-sm font-bold text-homefix-navy">Availability</Text>
          <Text
            className={`mt-1 text-xs font-semibold ${
              profile.availability === "Available"
                ? "text-homefix-success"
                : "text-homefix-muted"
            }`}
          >
            {profile.availability}
          </Text>
        </View>
        <Pressable
          accessibilityRole="switch"
          accessibilityState={{ checked: profile.availability === "Available" }}
          onPress={() => {
            void toggleAvailability();
          }}
          className={`min-h-10 justify-center rounded-full px-4 ${
            profile.availability === "Available"
              ? "bg-homefix-primary-soft"
              : "bg-homefix-background"
          }`}
        >
          <Text className="text-xs font-bold text-homefix-primary">
            Set {profile.availability === "Available" ? "unavailable" : "available"}
          </Text>
        </Pressable>
      </View>

      <Pressable
        accessibilityRole="button"
        onPress={() => router.push("/(provider)/reviews")}
        className="mb-3 flex-row items-center justify-between rounded-homefix-lg border border-homefix-border bg-homefix-surface p-4"
      >
        <View>
          <Text className="text-sm font-bold text-homefix-navy">
            Ratings and reviews
          </Text>
          <Text className="mt-1 text-xs text-homefix-muted">
            Customer-submitted reviews and ratings
          </Text>
        </View>
        <Text className="text-sm font-bold text-homefix-primary">View ›</Text>
      </Pressable>

      <PrimaryButton
        title="Edit provider profile"
        onPress={() => router.push("/(provider)/profile/edit")}
      />
      {logoutError ? (
        <Text className="mb-2 mt-3 text-xs text-homefix-error">{logoutError}</Text>
      ) : null}
      <View className="mt-3 gap-1 rounded-homefix-lg border border-homefix-border bg-homefix-surface p-2">
        <ProfileAction
          title="Account settings"
          onPress={() => router.push("/(provider)/settings")}
        />
        <ProfileAction
          title="Help and support"
          onPress={() => router.push("/(provider)/support")}
        />
        <ProfileAction
          title={isLoggingOut ? "Signing out..." : "Log out"}
          onPress={() => void signOut()}
          destructive
        />
      </View>
    </CustomerScreen>
  );
}

function ProfileAction({
  title,
  onPress,
  destructive = false,
}: {
  title: string;
  onPress: () => void;
  destructive?: boolean;
}) {
  return (
    <Pressable
      accessibilityRole="button"
      onPress={onPress}
      className="min-h-[48px] flex-row items-center justify-between px-3"
    >
      <Text
        className={`text-sm font-semibold ${
          destructive ? "text-homefix-error" : "text-homefix-navy"
        }`}
      >
        {title}
      </Text>
      <Text className="text-homefix-muted">›</Text>
    </Pressable>
  );
}
