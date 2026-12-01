import { useEffect, useState } from "react";
import { router, useLocalSearchParams } from "expo-router";
import {
  ActivityIndicator,
  Pressable,
  ScrollView,
  Text,
  View,
} from "react-native";
import { CustomerScreen } from "../../../components/customer/CustomerScreen";
import { DemoBanner } from "../../../components/customer/DemoBanner";
import { EmptyState } from "../../../components/customer/EmptyState";
import { ProviderAvatar } from "../../../components/customer/ProviderAvatar";
import { PrimaryButton } from "../../../components/common/PrimaryButton";
import { PortfolioMediaPreview } from "../../../components/common/PortfolioMediaPreview";
import { SectionHeader } from "../../../components/customer/SectionHeader";
import { colors } from "../../../constants/design-system";
import {
  demoPortfolio,
  demoProviders,
  demoProviderReviews,
} from "../../../data/customer-demo";
import { useCustomerDemo } from "../../../features/customer/CustomerDemoProvider";
import { useDemoMarketplace } from "../../../features/demo-marketplace/DemoMarketplaceProvider";
import { getProviderPortfolioMedia } from "../../../utils/provider-portfolio";
import {
  loadProviderReviews,
  loadProviderServices,
  type ProviderReviewRecord,
  type ProviderServicePrice,
} from "../../../features/catalog/catalogService";
import { useServiceCategories } from "../../../features/catalog/useServiceCategories";

export default function ProviderProfileScreen() {
  const params = useLocalSearchParams<{ providerId: string }>();
  const providerId = typeof params.providerId === "string" ? params.providerId : "";
  const {
    publicProviders,
    providerPortfolios,
    marketplaceDataStatus,
    marketplaceDataLoadError,
    marketplaceDataSaveError,
    retryMarketplaceDataLoad,
    publishedProviderLoadError,
    publishedVerificationLoadError,
    publishedPortfolioLoadError,
  } = useDemoMarketplace();
  const provider = publicProviders.find((item) => item.id === providerId);
  const isDemoProvider =
    provider !== undefined &&
    demoProviders.some((demoProvider) => demoProvider.id === provider.id);
  const {
    favorites,
    toggleFavorite,
    getOrCreateConversation,
    recordProviderView,
    isDemoCustomer,
    isRealCustomer,
  } = useCustomerDemo();
  const { categories: serviceCategories, error: serviceCategoriesError } =
    useServiceCategories(isDemoCustomer);
  const [showContact, setShowContact] = useState(false);
  const [saveError, setSaveError] = useState("");
  const [providerServices, setProviderServices] = useState<ProviderServicePrice[]>([]);
  const [providerReviews, setProviderReviews] = useState<ProviderReviewRecord[]>([]);
  const [providerDataError, setProviderDataError] = useState("");

  useEffect(() => {
    if (provider && marketplaceDataStatus === "ready") {
      recordProviderView(provider.id);
    }
  }, [provider, marketplaceDataStatus, recordProviderView]);
  useEffect(() => {
    let active = true;
    if (!provider || isDemoProvider) {
      return () => { active = false; };
    }
    Promise.all([
      loadProviderServices(provider.id),
      loadProviderReviews(provider.id),
    ])
      .then(([services, reviews]) => {
        if (!active) return;
        setProviderServices(services);
        setProviderReviews(reviews);
        setProviderDataError("");
      })
      .catch((loadError: unknown) => {
        if (!active) return;
        setProviderDataError(loadError instanceof Error ? loadError.message : "Could not load provider services and reviews.");
      });
    return () => { active = false; };
  }, [isDemoProvider, provider]);

  if (!isRealCustomer && marketplaceDataStatus !== "ready") {
    return (
      <CustomerScreen
        title="Professional profile"
        subtitle="Loading provider profiles."
        onBack={() => router.back()}
      >
        {marketplaceDataStatus === "loading" ? (
          <View className="items-center gap-3 py-8">
            <ActivityIndicator color={colors.primary} />
            <Text className="text-sm text-homefix-muted">
              Loading saved provider profile...
            </Text>
          </View>
        ) : (
          <View className="gap-3">
            <Text className="text-sm text-homefix-error">
              {marketplaceDataLoadError}
            </Text>
            <PrimaryButton
              title="Retry loading"
              onPress={retryMarketplaceDataLoad}
            />
          </View>
        )}
      </CustomerScreen>
    );
  }

  if (!provider) {
    return (
      <CustomerScreen title="Profile unavailable" onBack={() => router.back()}>
        {publishedProviderLoadError ? (
          <DemoBanner message={publishedProviderLoadError} />
        ) : null}
        <EmptyState
          title="We couldn't find this profile"
          message="Return to search and choose another professional."
          actionLabel="Search professionals"
          onAction={() => router.replace("/(customer)/(tabs)/search")}
        />
      </CustomerScreen>
    );
  }

  const isFavorite = favorites.some((item) => item.providerId === provider.id);
  const categories = provider.categoryIds
    .map((id) => serviceCategories.find((category) => category.id === id))
    .filter((category) => category !== undefined);
  const portfolio = providerPortfolios[provider.id]
    ? providerPortfolios[provider.id].map((item) => ({
        id: item.id,
        providerId: provider.id,
        title: item.title,
        description: item.description,
        imageUrl: item.imageUrl,
        mediaItems: item.mediaItems,
      }))
    : demoPortfolio.filter((item) => item.providerId === provider.id);
  const reviews = isDemoProvider
    ? demoProviderReviews.filter((review) => review.providerId === provider.id)
    : providerReviews.map((review) => ({
        id: review.id,
        customerName: "HomeFix customer",
        rating: review.rating,
        comment: review.comment,
        date: new Date(review.created_at).toLocaleDateString(),
      }));
  const averageRating = reviews.length
    ? reviews.reduce((sum, review) => sum + review.rating, 0) / reviews.length
    : provider.rating;

  return (
    <CustomerScreen
      title="Professional profile"
      subtitle={isDemoProvider ? "Public demo profile" : "Published provider profile"}
      onBack={() => router.back()}
    >
      <View className="mb-4 items-center rounded-homefix-lg border border-homefix-border bg-homefix-surface p-6">
        <ProviderAvatar
          name={provider.fullName}
          imageUrl={provider.profileImageUrl}
          size={88}
        />
        <Text className="mt-3 text-xl font-extrabold text-homefix-navy">
          {provider.fullName}
        </Text>
        {provider.businessName ? (
          <Text className="mt-1 text-sm text-homefix-muted">
            {provider.businessName}
          </Text>
        ) : null}
        {(isDemoProvider ? provider.isDemoVerified : provider.isVerified) ? (
          <View className="mt-2 rounded-full bg-homefix-primary-soft px-2 py-1">
            <Text className="text-xs font-bold text-homefix-primary">
              {isDemoProvider ? "✓ Demo verified" : "✓ Verified"}
            </Text>
          </View>
        ) : null}
        <View className="mt-3 flex-row flex-wrap items-center gap-1">
          {reviews.length ? (
            <>
              <Text className="text-sm font-extrabold text-homefix-navy">
                ★ {averageRating.toFixed(1)}
              </Text>
              <Text className="text-xs leading-[18px] text-homefix-muted">
                ({reviews.length} {reviews.length === 1 ? "review" : "reviews"})
              </Text>
            </>
          ) : (
            <Text className="text-xs text-homefix-muted">No customer reviews yet</Text>
          )}
          <Text className="text-xs leading-[18px] text-homefix-muted">
            · {provider.yearsExperience} years experience
          </Text>
        </View>
        <Text className="mt-2 text-sm text-homefix-navy">⌖ {provider.location}</Text>
        <Text className="mt-1 text-xs font-bold text-homefix-success">
          {provider.availability}
        </Text>
      </View>

      {marketplaceDataSaveError || saveError ? (
        <DemoBanner message={saveError || marketplaceDataSaveError || ""} />
      ) : null}
      {!isDemoProvider && publishedVerificationLoadError ? (
        <DemoBanner message="We couldn't confirm this provider's verification status right now." />
      ) : null}

      <View className="mb-6 gap-2">
        <PrimaryButton
          title={
            isDemoProvider && !isDemoCustomer
              ? "Demo provider — not bookable"
              : "Request service"
          }
          disabled={isDemoProvider && !isDemoCustomer}
          onPress={() =>
            router.push({
              pathname: "/(customer)/booking/new",
              params: {
                providerId: provider.id,
                categoryId: provider.categoryIds[0] ?? "",
              },
            })
          }
        />
        <View className="flex-row gap-2">
          <View className="flex-1">
            <PrimaryButton
              title="Message"
              variant="outline"
              onPress={async () => {
                try {
                  const conversationId = await getOrCreateConversation(provider.id);
                  setSaveError("");
                  router.push({
                    pathname: "/(customer)/messages/[conversationId]",
                    params: { conversationId },
                  });
                } catch {
                  setSaveError(
                    "The local conversation could not be saved. Please try again.",
                  );
                }
              }}
            />
          </View>
          <View className="flex-1">
            <PrimaryButton
              title={isFavorite ? "Saved" : "Save"}
              variant="outline"
              onPress={() => toggleFavorite(provider.id)}
            />
          </View>
        </View>
        {isDemoProvider ? (
          <>
            <Pressable
              accessibilityRole="button"
              onPress={() => setShowContact((visible) => !visible)}
              className="min-h-11 items-center justify-center"
            >
              <Text className="text-sm font-bold text-homefix-primary">
                {showContact ? "Hide demo contact" : "Show demo contact"}
              </Text>
            </Pressable>
            {showContact ? (
              <View className="items-center gap-1 rounded-homefix-md bg-homefix-primary-soft p-3">
                <Text className="text-base font-bold text-homefix-navy">
                  {provider.phone}
                </Text>
                <Text className="text-xs leading-[18px] text-homefix-muted">
                  Sample contact only. No call is being placed.
                </Text>
              </View>
            ) : null}
          </>
        ) : null}
        {isRealCustomer && provider.phone.trim() ? (
          <View className="mt-2 items-center rounded-homefix-md bg-homefix-primary-soft p-3">
            <Text className="text-xs font-semibold text-homefix-muted">
              Provider contact number
            </Text>
            <Text className="mt-1 text-base font-bold text-homefix-navy">
              {provider.phone}
            </Text>
          </View>
        ) : null}
      </View>

      <SectionHeader title="Services offered" />
      <View className="mb-4 flex-row flex-wrap gap-2">
        {categories.map((category) => (
          <Pressable
            key={category.id}
            accessibilityRole="button"
            onPress={() =>
              router.push({
                pathname: "/(customer)/categories/[categoryId]",
                params: { categoryId: category.id },
              })
            }
            className="rounded-full bg-homefix-primary-soft px-3 py-2"
          >
            <Text className="text-xs font-semibold text-homefix-primary">
              {category.icon} {category.name}
            </Text>
          </Pressable>
        ))}
      </View>
      {!isDemoProvider && providerServices.length ? (
        <View className="mb-4 gap-2">
          {providerServices.map((service) => {
            const category = serviceCategories.find((item) => item.id === service.category_id);
            return (
              <View key={service.id} className="rounded-homefix-md border border-homefix-border bg-homefix-surface p-3">
                <Text className="text-sm font-bold text-homefix-navy">
                  {category?.name ?? service.category_id} · {service.currency} {Number(service.price_amount).toLocaleString("en-NG")}
                </Text>
                {service.description ? <Text className="mt-1 text-xs text-homefix-muted">{service.description}</Text> : null}
              </View>
            );
          })}
        </View>
      ) : null}
      {serviceCategoriesError || providerDataError ? (
        <DemoBanner message={`Some live service information could not be loaded: ${serviceCategoriesError || providerDataError}`} />
      ) : null}

      <SectionHeader title="About" />
      <Text className="mb-4 text-sm leading-[22px] text-homefix-navy">
        {provider.biography}
      </Text>

      <SectionHeader title="Service areas" />
      <Text className="mb-4 text-sm leading-[22px] text-homefix-navy">
        {provider.serviceAreas.join(" · ")}
      </Text>

      <SectionHeader title="Portfolio" />
      {publishedPortfolioLoadError ? (
        <DemoBanner message={publishedPortfolioLoadError} />
      ) : null}
      {portfolio.length ? (
        <View className="mb-4 gap-3">
          {portfolio.map((item) => {
            const mediaItems = getProviderPortfolioMedia(item);
            return (
              <View
                key={item.id}
                className="overflow-hidden rounded-homefix-md border border-homefix-border bg-homefix-surface pb-2"
              >
                <ScrollView
                  horizontal
                  showsHorizontalScrollIndicator={false}
                  contentContainerClassName="gap-2 p-2"
                >
                  {mediaItems.map((media) => (
                    <View key={media.id} className="overflow-hidden rounded-homefix-sm">
                      <PortfolioMediaPreview
                        item={media}
                        width={220}
                        height={132}
                        accessibilityLabel={`${item.title} ${
                          media.mediaType === "image" ? "image" : "video"
                        }`}
                      />
                      <Text className="bg-homefix-surface py-1 text-center text-xs font-semibold text-homefix-muted">
                        {media.mediaType === "image" ? "Image" : "Video"}
                      </Text>
                    </View>
                  ))}
                </ScrollView>
                <Text className="mb-1 px-2 text-sm font-bold text-homefix-navy">
                  {item.title}
                </Text>
                <Text className="px-2 text-xs leading-[18px] text-homefix-muted">
                  {item.description}
                </Text>
              </View>
            );
          })}
        </View>
      ) : (
        <Text className="text-xs leading-[18px] text-homefix-muted">
          No sample portfolio photos are available.
        </Text>
      )}

      <SectionHeader title="Customer reviews" />
      {reviews.length ? (
        reviews.map((review) => (
          <View
            key={review.id}
            className="mb-2 gap-1 rounded-homefix-md border border-homefix-border bg-homefix-surface p-3"
          >
            <View className="flex-row justify-between">
              <Text className="text-sm font-bold text-homefix-navy">
                {review.customerName}
              </Text>
              <Text className="text-sm font-extrabold text-homefix-navy">
                ★ {review.rating}
              </Text>
            </View>
            <Text className="mb-4 text-sm leading-[22px] text-homefix-navy">
              {review.comment}
            </Text>
            <Text className="text-xs leading-[18px] text-homefix-muted">
              {review.date}
            </Text>
          </View>
        ))
      ) : (
        <Text className="text-xs leading-[18px] text-homefix-muted">
          No customer reviews are available yet.
        </Text>
      )}
    </CustomerScreen>
  );
}
