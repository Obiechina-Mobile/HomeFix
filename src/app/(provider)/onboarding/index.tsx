import { useEffect, useState } from "react";
import { router } from "expo-router";
import { Pressable, Text, View } from "react-native";
import { ProviderScreen } from "../../../components/provider/ProviderScreen";
import { ProviderDemoBanner } from "../../../components/provider/ProviderDemoBanner";
import { BrandMark } from "../../../components/common/BrandMark";
import { PrimaryButton } from "../../../components/common/PrimaryButton";
import { TextArea } from "../../../components/common/TextArea";
import { TextField } from "../../../components/common/TextField";
import { useProviderDemo } from "../../../features/provider/ProviderDemoProvider";
import {
  collectProviderServicePriceDrafts,
  loadMyProviderServices,
  saveMyProviderService,
  type ProviderServicePriceDraft,
} from "../../../features/catalog/catalogService";
import { useServiceCategories } from "../../../features/catalog/useServiceCategories";

export default function ProviderOnboardingScreen() {
  const { profile, updateProfile, profileSaveError, isRemoteProviderAccount } = useProviderDemo();
  const { categories, error: categoryLoadError } = useServiceCategories(!isRemoteProviderAccount);
  const [businessName, setBusinessName] = useState(profile.businessName);
  const [location, setLocation] = useState(profile.location);
  const [selectedCategories, setSelectedCategories] = useState(profile.categoryIds);
  const [experience, setExperience] = useState(
    profile.yearsExperience ? String(profile.yearsExperience) : "",
  );
  const [biography, setBiography] = useState(profile.biography);
  const [serviceAreas, setServiceAreas] = useState(profile.serviceAreas.join(", "));
  const [workingHours, setWorkingHours] = useState(profile.workingHours);
  const [servicePrices, setServicePrices] = useState<Record<string, string>>({});
  const [serviceDescriptions, setServiceDescriptions] = useState<Record<string, string>>({});
  const [error, setError] = useState("");

  useEffect(() => {
    if (!isRemoteProviderAccount) return;
    let active = true;
    loadMyProviderServices()
      .then((services) => {
        if (!active) return;
        setServicePrices(Object.fromEntries(services.map((service) => [service.category_id, String(service.price_amount)])));
        setServiceDescriptions(Object.fromEntries(services.map((service) => [service.category_id, service.description])));
      })
      .catch((loadError: unknown) => {
        if (active) setError(loadError instanceof Error ? loadError.message : "Could not load saved service prices.");
      });
    return () => { active = false; };
  }, [isRemoteProviderAccount]);

  function toggleCategory(categoryId: string) {
    setSelectedCategories((current) =>
      current.includes(categoryId)
        ? current.filter((id) => id !== categoryId)
        : [...current, categoryId],
    );
  }

  async function submitOnboarding() {
    const years = Number(experience);
    const areas = serviceAreas
      .split(",")
      .map((area) => area.trim())
      .filter(Boolean);
    if (
      !location.trim() ||
      selectedCategories.length === 0 ||
      !experience.trim() ||
      !Number.isInteger(years) ||
      years < 0 ||
      !biography.trim() ||
      areas.length === 0 ||
      !workingHours.trim()
    ) {
      setError(
        "Add your location, at least one service, valid experience, bio, service area, and working hours.",
      );
      return;
    }
    let servicePriceDrafts: ProviderServicePriceDraft[] = [];
    if (isRemoteProviderAccount) {
      try {
        servicePriceDrafts = collectProviderServicePriceDrafts(
          selectedCategories,
          servicePrices,
          serviceDescriptions,
        );
      } catch (priceError) {
        setError(
          priceError instanceof Error
            ? priceError.message
            : "Add a starting price for at least one selected service.",
        );
        return;
      }
    }
    const saved = await updateProfile({
      businessName: businessName.trim(),
      location: location.trim(),
      categoryIds: selectedCategories,
      yearsExperience: years,
      biography: biography.trim(),
      serviceAreas: areas,
      workingHours: workingHours.trim(),
    });
    if (!saved) {
      setError("");
      return;
    }
    if (isRemoteProviderAccount) {
      try {
        for (const draft of servicePriceDrafts) {
          await saveMyProviderService(draft);
        }
      } catch (saveError) {
        setError(saveError instanceof Error ? saveError.message : "Could not save your service prices.");
        return;
      }
    }
    setError("");
    router.push("/(provider)/verification");
  }

  return (
    <ProviderScreen
      title="Set up your provider profile"
      subtitle="Add the service information for your provider profile."
      onBack={() => router.back()}
    >
      <View className="mb-4 items-center">
        <BrandMark compact />
      </View>
      <ProviderDemoBanner
        message={
          isRemoteProviderAccount
            ? "Profile fields are saved to HomeFix. Your profile is not listed to customers unless it is published separately. Identity documents are handled separately and are never part of your public profile."
            : "This sample provider profile is stored locally. Registered providers save their information to HomeFix; customer visibility requires separate admin publication."
        }
      />
      <View className="mb-3 rounded-homefix-md border border-homefix-border bg-homefix-surface p-3">
        <Text className="text-xs text-homefix-muted">Legal name on account</Text>
        <Text className="mt-1 text-sm font-bold text-homefix-navy">
          {profile.fullName}
        </Text>
      </View>
      <TextField
        label="Business name (optional)"
        placeholder="Your business name"
        value={businessName}
        onChangeText={setBusinessName}
      />
      <TextField
        label="Location"
        placeholder="Area and city"
        value={location}
        onChangeText={setLocation}
      />
      <Text className="mb-2 text-sm font-bold text-homefix-navy">
        Services you provide
      </Text>
      <View className="mb-3 flex-row flex-wrap gap-2">
        {categories.map((category) => {
          const selected = selectedCategories.includes(category.id);
          return (
            <Pressable
              key={category.id}
              accessibilityRole="checkbox"
              accessibilityState={{ checked: selected }}
              onPress={() => toggleCategory(category.id)}
              className={`min-h-[38px] justify-center rounded-full border px-3 ${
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
                {category.name}
              </Text>
            </Pressable>
          );
        })}
      </View>
      {categoryLoadError ? (
        <Text className="mb-3 text-xs text-homefix-error">
          Service categories could not be refreshed: {categoryLoadError}
        </Text>
      ) : null}
      <Text className="mb-2 mt-2 text-sm font-bold text-homefix-navy">
        Service starting prices
      </Text>
      <Text className="mb-3 text-xs leading-5 text-homefix-muted">
        Add a starting price for at least one selected service so customers can
        request it. Prices are informational and do not charge customers.
      </Text>
      {categories.filter((category) => selectedCategories.includes(category.id)).map((category) => (
        <View key={category.id} className="mb-3 rounded-homefix-md border border-homefix-border bg-homefix-surface p-3">
          <Text className="mb-2 text-sm font-semibold text-homefix-navy">{category.name}</Text>
          <TextField
            label="Starting price (NGN)"
            placeholder="e.g. 2500"
            value={servicePrices[category.id] ?? ""}
            onChangeText={(value) => setServicePrices((current) => ({ ...current, [category.id]: value }))}
            keyboardType="decimal-pad"
          />
          <TextField
            label="Price description (optional)"
            placeholder="e.g. Inspection fee"
            value={serviceDescriptions[category.id] ?? ""}
            onChangeText={(value) => setServiceDescriptions((current) => ({ ...current, [category.id]: value }))}
          />
        </View>
      ))}
      <TextField
        label="Years of experience"
        placeholder="e.g. 5"
        value={experience}
        onChangeText={setExperience}
        keyboardType="number-pad"
      />
      <TextArea
        label="Professional biography"
        placeholder="Describe your experience and the work you do"
        value={biography}
        onChangeText={setBiography}
      />
      <TextField
        label="Service areas"
        placeholder="Separate areas with commas"
        value={serviceAreas}
        onChangeText={setServiceAreas}
      />
      <TextField
        label="Working hours"
        placeholder="e.g. Mon–Sat, 8:00 AM–5:00 PM"
        value={workingHours}
        onChangeText={setWorkingHours}
      />
      {error || profileSaveError ? (
        <Text className="mb-3 text-xs text-homefix-error">
          {error || profileSaveError}
        </Text>
      ) : null}
      <PrimaryButton title="Continue to identity verification" onPress={submitOnboarding} />
    </ProviderScreen>
  );
}
