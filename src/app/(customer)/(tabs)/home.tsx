import { router } from "expo-router";
import { Pressable, Text, View } from "react-native";
import { BrandMark } from "../../../components/common/BrandMark";
import { NotificationBell } from "../../../components/common/NotificationBell";
import { CategoryCard } from "../../../components/customer/CategoryCard";
import { CustomerScreen } from "../../../components/customer/CustomerScreen";
import { DemoBanner } from "../../../components/customer/DemoBanner";
import { ProviderAvatar } from "../../../components/customer/ProviderAvatar";
import { ProviderCarousel } from "../../../components/customer/ProviderCarousel";
import { SectionHeader } from "../../../components/customer/SectionHeader";
import { useCustomerDemo } from "../../../features/customer/CustomerDemoProvider";
import { useDemoMarketplace } from "../../../features/demo-marketplace/DemoMarketplaceProvider";
import { useServiceCategories } from "../../../features/catalog/useServiceCategories";

export default function CustomerHomeScreen() {
  const {
    profile,
    addresses,
    recentlyViewedProviderIds,
    isRealCustomer,
  } = useCustomerDemo();
  const { categories, error: serviceCategoryError } = useServiceCategories(true);
  const { publicProviders, publishedProviderLoadError } = useDemoMarketplace();
  const currentAddress =
    addresses.find((address) => address.isDefault) ?? addresses[0];
  const topRated = [...publicProviders]
    .sort((a, b) => b.rating - a.rating)
    .slice(0, 5);
  const recentProviders = recentlyViewedProviderIds
    .map((id) => publicProviders.find((provider) => provider.id === id))
    .filter((provider) => provider !== undefined);
  const recommended = isRealCustomer
    ? publicProviders.slice(3, 8)
    : publicProviders.filter((provider) => provider.isDemoVerified).slice(3, 8);

  const openProvider = (providerId: string) =>
    router.push({
      pathname: "/(customer)/providers/[providerId]",
      params: { providerId },
    });

  const openCategory = (categoryId: string) =>
    router.push({
      pathname: "/(customer)/categories/[categoryId]",
      params: { categoryId },
    });

  return (
    <CustomerScreen>
      <View className="mb-3 flex-row items-center justify-between">
        <BrandMark compact />
        <View className="flex-row items-center gap-2">
          <NotificationBell role="customer" enabled={isRealCustomer} />
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Open customer profile"
            onPress={() => router.navigate("/(customer)/(tabs)/profile")}
          >
            <ProviderAvatar
              name={profile.fullName}
              imageUrl={profile.avatarUrl}
              size={42}
            />
          </Pressable>
        </View>
      </View>
      <Text className="mb-2 text-2xl font-extrabold text-homefix-navy">
        Hi, {profile.fullName.split(" ")[0]} 👋
      </Text>
      <Pressable
        accessibilityRole="button"
        onPress={() =>
          router.push({
            pathname: "/(customer)/profile/[section]",
            params: { section: "addresses" },
          })
        }
        className="mb-3 min-h-[52px] flex-row items-center gap-2"
      >
        <Text className="text-2xl text-homefix-primary">⌖</Text>
        <View className="flex-1">
          <Text className="text-xs text-homefix-muted">Your location</Text>
          <Text
            numberOfLines={1}
            className="mt-0.5 text-sm font-bold text-homefix-navy"
          >
            {currentAddress?.address ?? "Choose a service location"}
          </Text>
        </View>
        <Text className="text-xl text-homefix-muted">⌄</Text>
      </Pressable>
      <Pressable
        accessibilityRole="button"
        onPress={() => router.navigate("/(customer)/(tabs)/search")}
        className="mb-4 min-h-[54px] flex-row items-center gap-2 rounded-homefix-md border border-homefix-border bg-homefix-surface px-3"
      >
        <Text className="text-2xl text-homefix-primary">⌕</Text>
        <Text className="text-sm text-homefix-muted">What service do you need?</Text>
      </Pressable>

      <View className="mb-4">
        <SectionHeader
          title="Popular services"
          actionLabel="See all"
          onAction={() => router.push("/(customer)/categories/index")}
        />
        {isRealCustomer && serviceCategoryError ? (
          <DemoBanner message="Live service categories could not be loaded. Sample categories are shown for browsing; this does not create providers or bookings." />
        ) : null}
        <View className="flex-row flex-wrap gap-2">
          {categories.slice(0, 8).map((category) => (
            <CategoryCard
              key={category.id}
              category={category}
              compact
              onPress={() => openCategory(category.id)}
            />
          ))}
        </View>
      </View>

      <View className="mb-4">
        <SectionHeader
          title="Nearby professionals"
          actionLabel="See all"
          onAction={() => router.navigate("/(customer)/(tabs)/search")}
        />
        <ProviderCarousel
          providers={publicProviders.slice(0, 5)}
          categories={categories}
          onOpen={openProvider}
          emptyMessage={
            publishedProviderLoadError
              ? "Provider listings are temporarily unavailable. Please try again later."
              : isRealCustomer
                ? "No professionals are published yet. Browse service categories while local providers complete setup."
                : "Provider cards will appear here when professionals are available."
          }
        />
      </View>

      <View className="mb-4">
        <SectionHeader
          title="Top-rated professionals"
          actionLabel="See all"
          onAction={() => router.navigate("/(customer)/(tabs)/search")}
        />
        <ProviderCarousel
          providers={topRated}
          categories={categories}
          onOpen={openProvider}
        />
      </View>

      <View className="mb-6 min-h-[148px] flex-row items-center justify-between gap-3 rounded-homefix-lg bg-homefix-navy p-4">
        <View className="flex-1 gap-1">
          <Text className="text-xs font-extrabold tracking-[0.6px] text-[#AFCFFF]">
            HOMEFIX TIP
          </Text>
          <Text className="text-xl font-extrabold text-homefix-surface">
            Plan your next home project
          </Text>
          <Text className="text-xs leading-[18px] text-[#DCE7F6]">
            Compare services and send a clear request when you are ready.
          </Text>
        </View>
        <Text className="text-[54px] text-homefix-surface">⌂</Text>
      </View>

      <View className="mb-4">
        <SectionHeader
          title="Recommended for you"
          actionLabel="See all"
          onAction={() => router.navigate("/(customer)/(tabs)/search")}
        />
        <ProviderCarousel
          providers={recommended}
          categories={categories}
          onOpen={openProvider}
        />
      </View>

      <View className="mb-4">
        <SectionHeader
          title="Recently viewed"
          actionLabel="See all"
          onAction={() => router.navigate("/(customer)/(tabs)/search")}
        />
        {recentProviders.length > 0 ? (
          <ProviderCarousel
            providers={recentProviders}
            categories={categories}
            onOpen={openProvider}
          />
        ) : (
          <Text className="py-3 text-sm text-homefix-muted">
            Profiles you visit will appear here.
          </Text>
        )}
      </View>

      {!isRealCustomer ? (
        <DemoBanner message="Seeded provider profiles and activity are sample data. Registered customers see only providers published in HomeFix." />
      ) : null}
      {publishedProviderLoadError ? (
        <DemoBanner message={publishedProviderLoadError} />
      ) : null}
    </CustomerScreen>
  );
}
