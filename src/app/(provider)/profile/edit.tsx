import { useEffect, useState } from "react";
import { router } from "expo-router";
import { ActivityIndicator, Image, Pressable, Text, View } from "react-native";
import * as ImagePicker from "expo-image-picker";
import { ProviderScreen } from "../../../components/provider/ProviderScreen";
import { ProviderDemoBanner } from "../../../components/provider/ProviderDemoBanner";
import { PrimaryButton } from "../../../components/common/PrimaryButton";
import { TextArea } from "../../../components/common/TextArea";
import { TextField } from "../../../components/common/TextField";
import { demoProviders } from "../../../data/customer-demo";
import { useProviderDemo } from "../../../features/provider/ProviderDemoProvider";
import { deleteProviderProfileImage } from "../../../features/provider/providerMediaService";
import {
  collectProviderServicePriceDrafts,
  loadMyProviderServices,
  saveMyProviderService,
  type ProviderServicePriceDraft,
} from "../../../features/catalog/catalogService";
import { useServiceCategories } from "../../../features/catalog/useServiceCategories";

export default function EditProviderProfileScreen() {
  const {
    profile,
    updateProfile,
    profileSaveError,
    isRemoteProviderAccount,
    uploadProfileImage,
  } = useProviderDemo();
  const { categories: serviceCategories, error: serviceCategoriesError } =
    useServiceCategories(!isRemoteProviderAccount);
  const [fullName, setFullName] = useState(profile.fullName);
  const [businessName, setBusinessName] = useState(profile.businessName);
  const [phone, setPhone] = useState(profile.phone);
  const email = profile.email;
  const [location, setLocation] = useState(profile.location);
  const [categories, setCategories] = useState(profile.categoryIds);
  const [experience, setExperience] = useState(String(profile.yearsExperience));
  const [biography, setBiography] = useState(profile.biography);
  const [serviceAreas, setServiceAreas] = useState(profile.serviceAreas.join(", "));
  const [workingHours, setWorkingHours] = useState(profile.workingHours);
  const [profileImageUrl, setProfileImageUrl] = useState(profile.profileImageUrl);
  const [profileImageStoragePath, setProfileImageStoragePath] = useState(
    profile.profileImageStoragePath,
  );
  const [pendingProfileImage, setPendingProfileImage] =
    useState<ImagePicker.ImagePickerAsset | null>(null);
  const [isUploadingProfileImage, setIsUploadingProfileImage] = useState(false);
  const [error, setError] = useState("");
  const [saved, setSaved] = useState(false);
  const [servicePrices, setServicePrices] = useState<Record<string, string>>({});
  const [serviceDescriptions, setServiceDescriptions] = useState<Record<string, string>>({});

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
        if (active) setError(loadError instanceof Error ? loadError.message : "Could not load service prices.");
      });
    return () => { active = false; };
  }, [isRemoteProviderAccount]);

  function toggleCategory(categoryId: string) {
    setCategories((current) =>
      current.includes(categoryId)
        ? current.filter((id) => id !== categoryId)
        : [...current, categoryId],
    );
    setSaved(false);
  }

  async function save() {
    const years = Number(experience);
    const areas = serviceAreas
      .split(",")
      .map((area) => area.trim())
      .filter(Boolean);
    if (
      !fullName.trim() ||
      !phone.trim() ||
      !email.trim() ||
      !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim()) ||
      !location.trim() ||
      categories.length === 0 ||
      !experience.trim() ||
      !Number.isInteger(years) ||
      years < 0 ||
      !biography.trim() ||
      areas.length === 0 ||
      !workingHours.trim()
    ) {
      setError(
        "Check required fields, email format, experience, at least one service, service areas, and working hours.",
      );
      setSaved(false);
      return;
    }

    let servicePriceDrafts: ProviderServicePriceDraft[] = [];
    if (isRemoteProviderAccount) {
      try {
        servicePriceDrafts = collectProviderServicePriceDrafts(
          categories,
          servicePrices,
          serviceDescriptions,
        );
      } catch (priceError) {
        setError(
          priceError instanceof Error
            ? priceError.message
            : "Add a starting price for at least one selected service.",
        );
        setSaved(false);
        return;
      }
    }

    setIsUploadingProfileImage(true);
    let uploadedImage: { url: string; storagePath: string } | null = null;
    try {
      if (isRemoteProviderAccount && pendingProfileImage) {
        uploadedImage = await uploadProfileImage(pendingProfileImage);
      }
    } catch (uploadError) {
      setError(
        uploadError instanceof Error
          ? uploadError.message
          : "Profile image could not be uploaded.",
      );
      setSaved(false);
      setIsUploadingProfileImage(false);
      return;
    }

    const saved = await updateProfile({
      fullName: fullName.trim(),
      businessName: businessName.trim(),
      phone: phone.trim(),
      email: email.trim(),
      location: location.trim(),
      categoryIds: categories,
      yearsExperience: years,
      biography: biography.trim(),
      serviceAreas: areas,
      workingHours: workingHours.trim(),
      profileImageUrl: uploadedImage?.url ?? profileImageUrl,
      profileImageStoragePath:
        uploadedImage?.storagePath ?? profileImageStoragePath,
    });
    if (!saved) {
      if (uploadedImage) {
        try {
          await deleteProviderProfileImage(uploadedImage.storagePath);
        } catch (cleanupError) {
          console.error("Uncommitted profile image cleanup failed.", cleanupError);
        }
      }
      setError("");
      setSaved(false);
      setIsUploadingProfileImage(false);
      return;
    }
    setProfileImageStoragePath(
      uploadedImage?.storagePath ?? profileImageStoragePath,
    );
    setProfileImageUrl(uploadedImage?.url ?? profileImageUrl);
    setPendingProfileImage(null);
    if (isRemoteProviderAccount) {
      try {
        for (const draft of servicePriceDrafts) {
          await saveMyProviderService(draft);
        }
      } catch (saveError) {
        setError(saveError instanceof Error ? saveError.message : "Could not save your service prices.");
        setSaved(false);
        setIsUploadingProfileImage(false);
        return;
      }
    }
    setProfileImageStoragePath(
      uploadedImage?.storagePath ?? profileImageStoragePath,
    );
    setProfileImageUrl(uploadedImage?.url ?? profileImageUrl);
    setPendingProfileImage(null);
    setError("");
    setSaved(true);
    setIsUploadingProfileImage(false);
  }

  async function chooseProfileImage() {
    setError("");
    try {
      const permission =
        await ImagePicker.requestMediaLibraryPermissionsAsync(false);
      if (!permission.granted) {
        setError("Allow photo library access to choose a profile image.");
        return;
      }
      const result = await ImagePicker.launchImageLibraryAsync({
        mediaTypes: ["images"],
        allowsEditing: true,
        quality: 0.85,
        selectionLimit: 1,
      });
      if (!result.canceled && result.assets[0]) {
        const asset = result.assets[0];
        setPendingProfileImage(asset);
        setProfileImageUrl(asset.uri);
        setSaved(false);
      }
    } catch (pickerError) {
      setError(
        pickerError instanceof Error
          ? pickerError.message
          : "Photo library could not be opened.",
      );
    }
  }

  return (
    <ProviderScreen
      title="Edit provider profile"
      subtitle="Changes are saved to your provider profile."
      onBack={() => router.back()}
    >
      <ProviderDemoBanner
        message={
          isRemoteProviderAccount
            ? "Profile fields and private profile images are saved to HomeFix. Your contact email comes from Supabase Auth."
            : "Provider profile edits and sample images are saved locally for this demo account."
        }
      />
      <TextField label="Legal name" value={fullName} onChangeText={setFullName} />
      <TextField
        label="Business name (optional)"
        value={businessName}
        onChangeText={setBusinessName}
      />
      <TextField
        label="Phone number"
        value={phone}
        onChangeText={setPhone}
        keyboardType="phone-pad"
      />
      <TextField
        label="Account Email"
        value={email}
        keyboardType="email-address"
        autoCapitalize="none"
        editable={false}
      />
      <TextField label="Location" value={location} onChangeText={setLocation} />
      <Text className="mb-2 text-sm font-bold text-homefix-navy">
        Profile photo{isRemoteProviderAccount ? "" : " · sample images"}
      </Text>
      {isRemoteProviderAccount ? (
        <View className="mb-3 flex-row items-center gap-3">
          {profileImageUrl ? (
            <Image
              source={{ uri: profileImageUrl }}
              className="h-16 w-16 rounded-full bg-homefix-primary-soft"
              accessibilityLabel="Profile photo preview"
            />
          ) : (
            <View className="h-16 w-16 items-center justify-center rounded-full bg-homefix-primary-soft">
              <Text className="font-bold text-homefix-primary">
                {fullName
                  .trim()
                  .split(/\s+/)
                  .slice(0, 2)
                  .map((part) => part[0] ?? "")
                  .join("")
                  .toUpperCase() || "HF"}
              </Text>
            </View>
          )}
          <Pressable
            accessibilityRole="button"
            disabled={isUploadingProfileImage}
            onPress={() => void chooseProfileImage()}
            className="min-h-10 justify-center rounded-full border border-homefix-border bg-homefix-surface px-4"
          >
            <Text className="text-xs font-bold text-homefix-primary">
              Choose a photo
            </Text>
          </Pressable>
        </View>
      ) : (
        <View className="mb-3 flex-row flex-wrap gap-2">
          {demoProviders.slice(0, 4).map((provider) => (
          <Pressable
            key={provider.id}
            accessibilityRole="button"
            accessibilityLabel={`Choose sample profile photo for ${provider.fullName}`}
            accessibilityState={{ selected: profileImageUrl === provider.profileImageUrl }}
            onPress={() => {
              setProfileImageUrl(provider.profileImageUrl);
              setProfileImageStoragePath(undefined);
              setPendingProfileImage(null);
            }}
            className={`rounded-full border-2 p-1 ${
              profileImageUrl === provider.profileImageUrl
                ? "border-homefix-primary"
                : "border-homefix-border"
            }`}
          >
            <Image
              source={{ uri: provider.profileImageUrl }}
              className="h-14 w-14 rounded-full bg-homefix-primary-soft"
              accessibilityLabel={provider.fullName}
            />
          </Pressable>
          ))}
        </View>
      )}
      <Text className="mb-2 text-sm font-bold text-homefix-navy">Service categories</Text>
      <View className="mb-3 flex-row flex-wrap gap-2">
        {serviceCategories.map((category) => {
          const selected = categories.includes(category.id);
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
      {serviceCategoriesError ? (
        <Text className="mb-3 text-xs text-homefix-error">
          Service categories could not be refreshed: {serviceCategoriesError}
        </Text>
      ) : null}
      <Text className="mb-1 mt-2 text-sm font-bold text-homefix-navy">
        Starting prices
      </Text>
      <Text className="mb-3 text-xs leading-5 text-homefix-muted">
        Add a starting price for at least one selected service so customers can
        request it. Prices are informational; HomeFix does not process payments.
      </Text>
      {serviceCategories.filter((category) => categories.includes(category.id)).map((category) => (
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
        value={experience}
        onChangeText={setExperience}
        keyboardType="number-pad"
      />
      <TextArea
        label="Professional biography"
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
        label="Availability and working hours"
        value={workingHours}
        onChangeText={setWorkingHours}
      />
      {error || profileSaveError ? (
        <Text className="mb-3 text-xs text-homefix-error">
          {error || profileSaveError}
        </Text>
      ) : null}
      {saved ? (
        <Text className="mb-3 text-sm font-semibold text-homefix-success">
          Your provider profile was saved.
        </Text>
      ) : null}
      {isUploadingProfileImage ? (
        <View className="mb-3 flex-row items-center gap-2">
          <ActivityIndicator />
          <Text className="text-xs text-homefix-muted">
            Uploading image and saving profile...
          </Text>
        </View>
      ) : null}
      <PrimaryButton
        title="Save profile changes"
        onPress={save}
        disabled={isUploadingProfileImage}
      />
    </ProviderScreen>
  );
}
