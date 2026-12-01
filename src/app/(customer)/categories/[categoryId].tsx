import { router, useLocalSearchParams } from "expo-router";
import { Text } from "react-native";
import { CustomerScreen } from "../../../components/customer/CustomerScreen";
import { DemoBanner } from "../../../components/customer/DemoBanner";
import { EmptyState } from "../../../components/customer/EmptyState";
import { ProviderCard } from "../../../components/customer/ProviderCard";
import { useDemoMarketplace } from "../../../features/demo-marketplace/DemoMarketplaceProvider";
import { useServiceCategories } from "../../../features/catalog/useServiceCategories";
import { useCustomerDemo } from "../../../features/customer/CustomerDemoProvider";

export default function CategoryProvidersScreen() {
  const params = useLocalSearchParams<{ categoryId: string }>();
  const categoryId = typeof params.categoryId === "string" ? params.categoryId : "";
  const { isDemoCustomer } = useCustomerDemo();
  const { categories, loading, error } = useServiceCategories(isDemoCustomer);
  const category = categories.find((item) => item.id === categoryId);
  const { publicProviders, publishedProviderLoadError } = useDemoMarketplace();
  const providers = publicProviders.filter((provider) =>
    provider.categoryIds.includes(categoryId),
  );
  const { favorites, toggleFavorite } = useCustomerDemo();

  if (!category) {
    if (loading) {
      return (
        <CustomerScreen title="Loading service" onBack={() => router.back()}>
          <Text className="text-sm text-homefix-muted">Loading the service catalog...</Text>
        </CustomerScreen>
      );
    }
    return (
      <CustomerScreen title="Service not found" onBack={() => router.back()}>
        {error ? <DemoBanner message={`The service catalog could not be loaded: ${error}`} /> : null}
        <EmptyState
          title="This category is unavailable"
          message="Choose a service from the full category list."
          actionLabel="Browse services"
          onAction={() => router.replace("/(customer)/categories/index")}
        />
      </CustomerScreen>
    );
  }

  return (
    <CustomerScreen
      title={`${category.name} professionals`}
      subtitle={`${providers.length} professional${providers.length === 1 ? "" : "s"} in this category.`}
      onBack={() => router.back()}
    >
      {providers.length ? (
        providers.map((provider) => (
          <ProviderCard
            key={provider.id}
            provider={provider}
            categories={categories}
            isFavorite={favorites.some((item) => item.providerId === provider.id)}
            onToggleFavorite={() => toggleFavorite(provider.id)}
            onOpen={() =>
              router.push({
                pathname: "/(customer)/providers/[providerId]",
                params: { providerId: provider.id },
              })
            }
          />
        ))
      ) : (
        <EmptyState
          title="No professionals listed yet"
          message={`There are no professionals currently listed for ${category.name}.`}
        />
      )}
      <Text>
        {category.icon}
      </Text>
      {isDemoCustomer ? (
        <DemoBanner message="Sample results may include seeded demo profiles. Registered customers see only providers published in HomeFix." />
      ) : null}
      {publishedProviderLoadError ? (
        <DemoBanner message={publishedProviderLoadError} />
      ) : null}
    </CustomerScreen>
  );
}
