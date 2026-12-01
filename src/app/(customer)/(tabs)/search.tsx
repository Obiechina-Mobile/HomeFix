import { useMemo, useState } from "react";
import { router, useLocalSearchParams } from "expo-router";
import { Pressable, ScrollView, Text, View } from "react-native";
import { CustomerScreen } from "../../../components/customer/CustomerScreen";
import { DemoBanner } from "../../../components/customer/DemoBanner";
import { EmptyState } from "../../../components/customer/EmptyState";
import { ProviderCard } from "../../../components/customer/ProviderCard";
import { SectionHeader } from "../../../components/customer/SectionHeader";
import { TextField } from "../../../components/common/TextField";
import { useCustomerDemo } from "../../../features/customer/CustomerDemoProvider";
import { useDemoMarketplace } from "../../../features/demo-marketplace/DemoMarketplaceProvider";
import { useServiceCategories } from "../../../features/catalog/useServiceCategories";

type SortMode = "relevance" | "rating";

export default function CustomerSearchScreen() {
  const params = useLocalSearchParams<{ categoryId?: string }>();
  const initialCategory = params.categoryId ?? "";
  const [query, setQuery] = useState("");
  const [location, setLocation] = useState("");
  const [selectedCategory, setSelectedCategory] = useState(initialCategory);
  const [minimumRating, setMinimumRating] = useState(0);
  const [minimumExperience, setMinimumExperience] = useState(0);
  const [sortMode, setSortMode] = useState<SortMode>("relevance");
  const { favorites, toggleFavorite, recentSearches, addRecentSearch, isDemoCustomer } =
    useCustomerDemo();
  const { publicProviders, publishedProviderLoadError } = useDemoMarketplace();
  const { categories: serviceCategories, error: serviceCategoryError } =
    useServiceCategories(isDemoCustomer);

  const filteredProviders = useMemo(() => {
    const queryText = query.trim().toLowerCase();
    const locationText = location.trim().toLowerCase();
    const matches = publicProviders.filter((provider) => {
      const categories = provider.categoryIds
        .map((id) => serviceCategories.find((category) => category.id === id)?.name ?? "")
        .join(" ");
      const searchable = `${provider.fullName} ${provider.businessName ?? ""} ${categories} ${provider.location}`
        .toLowerCase();
      return (
        (!queryText || searchable.includes(queryText)) &&
        (!locationText || provider.location.toLowerCase().includes(locationText)) &&
        (!selectedCategory || provider.categoryIds.includes(selectedCategory)) &&
        provider.rating >= minimumRating &&
        provider.yearsExperience >= minimumExperience
      );
    });

    return matches.sort((a, b) => {
      if (sortMode === "rating") {
        return b.rating - a.rating;
      }
      const relevance = (provider: (typeof matches)[number]) => {
        const phrase = `${provider.fullName} ${provider.businessName ?? ""}`.toLowerCase();
        return queryText && phrase.startsWith(queryText) ? 1 : 0;
      };
      return relevance(b) - relevance(a) || b.rating - a.rating;
    });
  }, [
    location,
    minimumExperience,
    minimumRating,
    publicProviders,
    query,
    serviceCategories,
    selectedCategory,
    sortMode,
  ]);

  const categorySuggestions = query.trim()
    ? serviceCategories
        .filter((category) =>
          category.name.toLowerCase().includes(query.trim().toLowerCase()),
        )
        .slice(0, 4)
    : [];
  const providerSuggestions = query.trim()
    ? publicProviders
        .filter((provider) =>
          `${provider.fullName} ${provider.businessName ?? ""}`
            .toLowerCase()
            .includes(query.trim().toLowerCase()),
        )
        .slice(0, 3)
    : [];

  function chooseSearch(value: string) {
    setQuery(value);
    addRecentSearch(value);
  }

  function clearFilters() {
    setQuery("");
    setLocation("");
    setSelectedCategory("");
    setMinimumRating(0);
    setMinimumExperience(0);
    setSortMode("relevance");
  }

  return (
    <CustomerScreen title="Find a professional" subtitle="Search by service, name, or location.">
      <TextField
        label="Service or professional"
        placeholder="e.g. Plumber or David Paints"
        value={query}
        onChangeText={setQuery}
        onSubmitEditing={() => addRecentSearch(query)}
        returnKeyType="search"
        autoCapitalize="none"
        autoCorrect={false}
      />
      {serviceCategoryError ? (
        <DemoBanner message={`The service catalog could not be loaded: ${serviceCategoryError}`} />
      ) : null}
      {query.trim() ? (
        <View className="mb-3 rounded-homefix-md border border-homefix-border bg-homefix-surface p-3">
          <Text className="mb-2 text-sm font-bold text-homefix-navy">Suggestions</Text>
          {categorySuggestions.map((category) => (
            <Pressable
              key={category.id}
              onPress={() => {
                setSelectedCategory(category.id);
                chooseSearch(category.name);
              }}
              className="min-h-10 flex-row items-center gap-2"
            >
              <Text className="w-6 text-lg text-homefix-primary">{category.icon}</Text>
              <Text className="text-sm text-homefix-navy">{category.name}</Text>
            </Pressable>
          ))}
          {providerSuggestions.map((provider) => (
            <Pressable
              key={provider.id}
              onPress={() => chooseSearch(provider.fullName)}
              className="min-h-10 flex-row items-center gap-2"
            >
              <Text className="w-6 text-lg text-homefix-primary">⌕</Text>
              <Text className="text-sm text-homefix-navy">
                {provider.fullName} · {provider.location}
              </Text>
            </Pressable>
          ))}
        </View>
      ) : (
        <View className="mb-3 gap-1">
          <SectionHeader title="Recent searches" />
          {recentSearches.length > 0 ? (
            <View className="flex-row flex-wrap items-center gap-2">
              {recentSearches.map((item) => (
                <FilterChip
                  key={item}
                  label={item}
                  selected={false}
                  onPress={() => chooseSearch(item)}
                />
              ))}
            </View>
          ) : (
            <Text className="text-xs text-homefix-muted">
              Searches you make will appear here.
            </Text>
          )}
          <SectionHeader title="Popular searches" />
          <View className="flex-row flex-wrap items-center gap-2">
            {["Plumber", "Electrician", "Cleaner", "AC Technician"].map((item) => (
              <FilterChip
                key={item}
                label={item}
                selected={false}
                onPress={() => chooseSearch(item)}
              />
            ))}
          </View>
        </View>
      )}

      <View className="mb-3">
        <SectionHeader
          title="Service category"
          actionLabel="Clear filters"
          onAction={clearFilters}
        />
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerClassName="flex-row flex-wrap items-center gap-2"
        >
          <FilterChip
            label="All"
            selected={!selectedCategory}
            onPress={() => setSelectedCategory("")}
          />
          {serviceCategories.map((category) => (
            <FilterChip
              key={category.id}
              label={category.name}
              selected={selectedCategory === category.id}
              onPress={() => setSelectedCategory(category.id)}
            />
          ))}
        </ScrollView>
      </View>

      <TextField
        label="Location"
        placeholder="e.g. Lekki, Lagos"
        value={location}
        onChangeText={setLocation}
        autoCapitalize="words"
      />

      <View className="mb-3">
        <Text className="mb-2 text-sm font-bold text-homefix-navy">Minimum rating</Text>
        <View className="flex-row flex-wrap items-center gap-2">
          {[0, 4, 4.5].map((rating) => (
            <FilterChip
              key={rating}
              label={rating === 0 ? "Any" : `${rating.toFixed(1)}+`}
              selected={minimumRating === rating}
              onPress={() => setMinimumRating(rating)}
            />
          ))}
        </View>
      </View>

      <View className="mb-3">
        <Text className="mb-2 text-sm font-bold text-homefix-navy">Experience</Text>
        <View className="flex-row flex-wrap items-center gap-2">
          {[0, 5, 10].map((years) => (
            <FilterChip
              key={years}
              label={years === 0 ? "Any" : `${years}+ years`}
              selected={minimumExperience === years}
              onPress={() => setMinimumExperience(years)}
            />
          ))}
        </View>
      </View>

      <View className="mb-3">
        <Text className="mb-2 text-sm font-bold text-homefix-navy">Sort by</Text>
        <View className="flex-row flex-wrap items-center gap-2">
          <FilterChip
            label="Relevance"
            selected={sortMode === "relevance"}
            onPress={() => setSortMode("relevance")}
          />
          <FilterChip
            label="Rating"
            selected={sortMode === "rating"}
            onPress={() => setSortMode("rating")}
          />
        </View>
      </View>

      <View className="my-2 flex-row items-center justify-between">
        <Text className="text-xl font-extrabold text-homefix-navy">Professionals</Text>
        <Text className="text-xs text-homefix-muted">{filteredProviders.length} found</Text>
      </View>
      {filteredProviders.length ? (
        filteredProviders.map((provider) => (
          <ProviderCard
            key={provider.id}
            provider={provider}
            categories={serviceCategories}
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
          title="No professionals found"
          message="Try a different service, location, or filter."
          actionLabel="Clear filters"
          onAction={clearFilters}
        />
      )}
      {isDemoCustomer ? (
        <DemoBanner message="Search results include seeded sample profiles. Registered customers see only providers published in HomeFix." />
      ) : null}
      {publishedProviderLoadError ? (
        <DemoBanner message={publishedProviderLoadError} />
      ) : null}
    </CustomerScreen>
  );
}

function FilterChip({
  label,
  selected,
  onPress,
}: {
  label: string;
  selected: boolean;
  onPress: () => void;
}) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ selected }}
      onPress={onPress}
      className={`min-h-9 justify-center rounded-full border px-3 ${
        selected
          ? "border-homefix-primary bg-homefix-primary-soft"
          : "border-homefix-border bg-homefix-surface"
      }`}
    >
      <Text
        className={`text-xs font-semibold ${
          selected ? "text-homefix-primary" : "text-homefix-muted"
        }`}
      >
        {label}
      </Text>
    </Pressable>
  );
}
