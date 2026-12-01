import { router } from "expo-router";
import { ActivityIndicator, Pressable, Text, View } from "react-native";
import { CustomerScreen } from "../../../components/customer/CustomerScreen";
import { ProfileMenuRow } from "../../../components/customer/ProfileMenuRow";
import { ProviderAvatar } from "../../../components/customer/ProviderAvatar";
import { SectionHeader } from "../../../components/customer/SectionHeader";
import { colors } from "../../../constants/design-system";
import { useCustomerDemo } from "../../../features/customer/CustomerDemoProvider";

export default function CustomerProfileScreen() {
  const {
    profile,
    profileStatus,
    profileError,
    reloadProfile,
    favorites,
    bookings,
  } = useCustomerDemo();

  function openSection(section: string) {
    router.push({
      pathname: "/(customer)/profile/[section]",
      params: { section },
    });
  }

  return (
    <CustomerScreen title="My profile" subtitle="Your HomeFix customer account.">
      {profileStatus === "loading" ? (
        <View className="mb-4 items-center justify-center rounded-homefix-lg border border-homefix-border bg-homefix-surface p-6">
          <ActivityIndicator color={colors.primary} />
          <Text className="mt-3 text-sm text-homefix-muted">
            Loading your profile...
          </Text>
        </View>
      ) : profileStatus === "error" ? (
        <View className="mb-4 rounded-homefix-lg border border-homefix-border bg-homefix-surface p-3">
          <Text className="text-sm text-homefix-error">{profileError}</Text>
          <Pressable
            accessibilityRole="button"
            onPress={() => void reloadProfile()}
            className="mt-2 min-h-10 justify-center"
          >
            <Text className="text-sm font-bold text-homefix-primary">
              Retry loading profile
            </Text>
          </Pressable>
        </View>
      ) : (
        <View className="mb-4 flex-row items-center gap-3 rounded-homefix-lg border border-homefix-border bg-homefix-surface p-3">
          <ProviderAvatar name={profile.fullName} imageUrl={profile.avatarUrl} size={76} />
          <View className="flex-1 gap-1">
            <Text className="text-base font-extrabold text-homefix-navy">
              {profile.fullName}
            </Text>
            <Text className="text-xs text-homefix-muted">{profile.email}</Text>
            <Text className="text-xs text-homefix-muted">{profile.phone}</Text>
          </View>
          <Pressable
            accessibilityRole="button"
            onPress={() => openSection("edit-profile")}
            className="min-h-10 min-w-11 items-center justify-center"
          >
            <Text className="text-sm font-bold text-homefix-primary">Edit</Text>
          </Pressable>
        </View>
      )}

      <View className="mb-6 flex-row gap-3">
        <SummaryCard
          label="Bookings"
          value={String(bookings.length)}
          onPress={() => router.navigate("/(customer)/(tabs)/bookings")}
        />
        <SummaryCard
          label="Favorites"
          value={String(favorites.length)}
          onPress={() => openSection("favorites")}
        />
      </View>

      <SectionHeader title="My account" />
      <View className="mb-6 overflow-hidden rounded-homefix-lg border border-homefix-border bg-homefix-surface">
        <ProfileMenuRow
          icon="⌖"
          title="Saved addresses"
          subtitle="Manage service locations"
          onPress={() => openSection("addresses")}
        />
        <ProfileMenuRow
          icon="▤"
          title="My bookings"
          subtitle="View upcoming and past requests"
          onPress={() => router.navigate("/(customer)/(tabs)/bookings")}
        />
        <ProfileMenuRow
          icon="♡"
          title="Favorite professionals"
          subtitle="Your saved profiles"
          onPress={() => openSection("favorites")}
        />
        <ProfileMenuRow
          icon="★"
          title="My reviews"
          subtitle="Ratings and feedback"
          onPress={() => openSection("reviews")}
        />
        <ProfileMenuRow
          icon="♧"
          title="Notifications"
          subtitle="Booking, message, and account updates"
          onPress={() => openSection("notifications")}
        />
        <ProfileMenuRow
          icon="▣"
          title="Payment methods"
          subtitle="Demo preview only"
          onPress={() => openSection("payment-methods")}
        />
      </View>

      <SectionHeader title="Settings & support" />
      <View className="mb-6 overflow-hidden rounded-homefix-lg border border-homefix-border bg-homefix-surface">
        <ProfileMenuRow
          icon="⚙"
          title="Account settings"
          onPress={() => openSection("account-settings")}
        />
        <ProfileMenuRow
          icon="?"
          title="Help and support"
          onPress={() => openSection("support")}
        />
        <ProfileMenuRow
          icon="!"
          title="Report a problem"
          onPress={() => openSection("report-problem")}
        />
        <ProfileMenuRow
          icon="▤"
          title="Terms and conditions"
          onPress={() => router.push("/(auth)/terms")}
        />
        <ProfileMenuRow
          icon="◉"
          title="Privacy policy"
          onPress={() => router.push("/(auth)/privacy")}
        />
      </View>

      <View className="items-center p-3">
        <Text className="text-xs text-homefix-muted">Customer profile</Text>
      </View>
    </CustomerScreen>
  );
}

function SummaryCard({
  label,
  value,
  onPress,
}: {
  label: string;
  value: string;
  onPress: () => void;
}) {
  return (
    <Pressable
      accessibilityRole="button"
      onPress={onPress}
      className="flex-1 items-center rounded-homefix-md border border-homefix-border bg-homefix-surface p-3"
    >
      <Text className="text-xl font-extrabold text-homefix-primary">{value}</Text>
      <Text className="mt-1 text-xs text-homefix-muted">{label}</Text>
    </Pressable>
  );
}
