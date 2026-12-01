import { Pressable, Text, View } from "react-native";
import type { ServiceCategory, ServiceProvider } from "../../types/customer";
import { ProviderAvatar } from "./ProviderAvatar";

type ProviderCardProps = {
  provider: ServiceProvider;
  categories: ServiceCategory[];
  isFavorite: boolean;
  onOpen: () => void;
  onToggleFavorite: () => void;
};

export function ProviderCard({
  provider,
  categories,
  isFavorite,
  onOpen,
  onToggleFavorite,
}: ProviderCardProps) {
  const categoryNames = provider.categoryIds
    .map((id) => categories.find((category) => category.id === id)?.name)
    .filter((name): name is string => Boolean(name));

  return (
    <View className="mb-3 rounded-homefix-lg border border-homefix-border bg-homefix-surface p-3">
      <Pressable
        accessibilityRole="button"
        onPress={onOpen}
        className="flex-row gap-3"
      >
        <ProviderAvatar name={provider.fullName} imageUrl={provider.profileImageUrl} />
        <View className="flex-1 gap-1">
          <View className="flex-row items-center gap-1">
            <Text
              numberOfLines={1}
              className="shrink text-base font-extrabold text-homefix-navy"
            >
              {provider.fullName}
            </Text>
            {provider.isDemoVerified ? (
              <Text
                className="h-[18px] w-[18px] overflow-hidden rounded-full bg-homefix-primary text-center text-xs font-extrabold leading-[18px] text-homefix-surface"
                accessibilityLabel="Demo verified"
              >
                ✓
              </Text>
            ) : null}
          </View>
          {provider.businessName ? (
            <Text numberOfLines={1} className="text-xs text-homefix-muted">
              {provider.businessName}
            </Text>
          ) : null}
          <Text
            numberOfLines={1}
            className="text-xs font-semibold text-homefix-primary"
          >
            {categoryNames.join(" · ")}
          </Text>
          {provider.reviewCount > 0 ? (
            <View className="flex-row items-center gap-1">
              <Text className="text-xs font-bold text-homefix-navy">
                ★ {provider.rating.toFixed(1)}
              </Text>
              <Text className="text-xs text-homefix-muted">
                ({provider.reviewCount} {provider.reviewCount === 1 ? "review" : "reviews"})
              </Text>
            </View>
          ) : (
            <Text className="text-xs text-homefix-muted">No reviews yet</Text>
          )}
          <Text className="text-xs text-homefix-muted">
            {provider.location} · {provider.yearsExperience} yrs experience
          </Text>
        </View>
      </Pressable>
      <View className="mt-2 min-h-[38px] flex-row items-center justify-between pl-[72px]">
        <Text className="text-xs font-semibold text-homefix-success">
          {provider.availability}
        </Text>
        <Pressable
          accessibilityLabel={
            isFavorite ? "Remove from favorites" : "Save to favorites"
          }
          accessibilityRole="button"
          onPress={onToggleFavorite}
          className="min-h-10 min-w-11 items-center justify-center"
          hitSlop={8}
        >
          <Text
            className={`text-[22px] ${
              isFavorite ? "text-homefix-error" : "text-homefix-muted"
            }`}
          >
            {isFavorite ? "♥" : "♡"}
          </Text>
        </Pressable>
      </View>
    </View>
  );
}
