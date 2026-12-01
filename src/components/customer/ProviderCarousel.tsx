import { ScrollView, Text, View } from "react-native";
import { useCustomerDemo } from "../../features/customer/CustomerDemoProvider";
import type { ServiceCategory, ServiceProvider } from "../../types/customer";
import { ProviderCard } from "./ProviderCard";

type ProviderCarouselProps = {
  providers: ServiceProvider[];
  categories: ServiceCategory[];
  onOpen: (providerId: string) => void;
  emptyMessage?: string;
};

export function ProviderCarousel({
  providers,
  categories,
  onOpen,
  emptyMessage,
}: ProviderCarouselProps) {
  const { favorites, toggleFavorite } = useCustomerDemo();

  return (
    <ScrollView
      horizontal
      showsHorizontalScrollIndicator={false}
      contentContainerClassName="gap-3 pb-1"
    >
      {!providers.length && emptyMessage ? (
        <View className="w-full rounded-homefix-md border border-homefix-border bg-homefix-surface p-4">
          <Text className="text-sm leading-5 text-homefix-muted">
            {emptyMessage}
          </Text>
        </View>
      ) : null}
      {providers.map((provider) => (
        <View key={provider.id} className="w-[286px]">
          <ProviderCard
            provider={provider}
            categories={categories}
            isFavorite={favorites.some((item) => item.providerId === provider.id)}
            onOpen={() => onOpen(provider.id)}
            onToggleFavorite={() => toggleFavorite(provider.id)}
          />
        </View>
      ))}
    </ScrollView>
  );
}
