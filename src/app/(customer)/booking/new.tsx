import { useEffect, useRef, useState } from "react";
import { router, useLocalSearchParams } from "expo-router";
import { Pressable, ScrollView, Text, View } from "react-native";
import { CustomerScreen } from "../../../components/customer/CustomerScreen";
import { DemoBanner } from "../../../components/customer/DemoBanner";
import { PrimaryButton } from "../../../components/common/PrimaryButton";
import { TextArea } from "../../../components/common/TextArea";
import { TextField } from "../../../components/common/TextField";
import { demoProviders } from "../../../data/customer-demo";
import { useCustomerDemo } from "../../../features/customer/CustomerDemoProvider";
import { useDemoMarketplace } from "../../../features/demo-marketplace/DemoMarketplaceProvider";
import {
  createBookingRequestId,
  isValidBookingDate,
  toDatabaseTime,
} from "../../../features/bookings/bookingDomain";
import type { Booking } from "../../../types/customer";
import { useServiceCategories } from "../../../features/catalog/useServiceCategories";
import {
  loadProviderServices,
  type ProviderServicePrice,
} from "../../../features/catalog/catalogService";

type RequestErrors = Partial<
  Record<
    | "category"
    | "provider"
    | "service"
    | "description"
    | "address"
    | "date"
    | "time"
    | "instructions",
    string
  >
>;

export default function NewServiceRequestScreen() {
  const params = useLocalSearchParams<{ providerId?: string; categoryId?: string }>();
  const { publicProviders } = useDemoMarketplace();
  const { addBooking, addresses, isDemoCustomer, isRealCustomer } =
    useCustomerDemo();
  const {
    categories: serviceCategories,
    error: serviceCategoryError,
    loading: serviceCategoriesLoading,
  } = useServiceCategories(isDemoCustomer);
  const bookingProviders = isDemoCustomer
    ? publicProviders
    : publicProviders.filter(
        (provider) =>
          !demoProviders.some((demoProvider) => demoProvider.id === provider.id),
      );
  const categoryOptions = serviceCategories;
  const initialProvider = bookingProviders.find(
    (item) => item.id === params.providerId,
  );
  const initialCategory =
    categoryOptions.find((item) => item.id === params.categoryId) ??
    categoryOptions.find((item) => item.id === initialProvider?.categoryIds[0]);
  const [categoryId, setCategoryId] = useState(initialCategory?.id ?? "");
  const [providerId, setProviderId] = useState(initialProvider?.id ?? "");
  const [providerServiceResult, setProviderServiceResult] = useState<{
    providerId: string;
    services: ProviderServicePrice[];
    error: string;
  }>({ providerId: "", services: [], error: "" });
  const [providerServiceLoadAttempt, setProviderServiceLoadAttempt] =
    useState(0);
  const [selectedServiceId, setSelectedServiceId] = useState("");
  const [providerQuery, setProviderQuery] = useState("");
  const [description, setDescription] = useState("");
  const [address, setAddress] = useState(
    () => addresses.find((item) => item.isDefault)?.address ?? "",
  );
  const [preferredDate, setPreferredDate] = useState("");
  const [preferredTime, setPreferredTime] = useState("");
  const [instructions, setInstructions] = useState("");
  const [errors, setErrors] = useState<RequestErrors>({});
  const [reviewMode, setReviewMode] = useState(false);
  const [submitError, setSubmitError] = useState("");
  const [isSubmitting, setIsSubmitting] = useState(false);
  const requestId = useRef<string | null>(null);
  const [categoryWasChosen, setCategoryWasChosen] = useState(false);

  const selectedProviderId = providerId || initialProvider?.id || "";
  const defaultAddress = address.trim()
    ? address
    : addresses.find((item) => item.isDefault)?.address ?? "";
  const providerServices =
    isRealCustomer && providerServiceResult.providerId === selectedProviderId
      ? providerServiceResult.services
      : [];
  const requestedCategoryId = categoryId || params.categoryId || "";
  const initialCategoryId =
    requestedCategoryId || initialProvider?.categoryIds[0] || "";
  const firstAvailableServiceCategory = providerServices.find((service) =>
    categoryOptions.some((category) => category.id === service.category_id),
  )?.category_id;
  const providerHasLoadedServices =
    isRealCustomer && providerServiceResult.providerId === selectedProviderId;
  const requestedCategoryHasService = providerServices.some(
    (service) => service.category_id === initialCategoryId,
  );
  const selectedCategoryId =
    providerHasLoadedServices &&
    !categoryWasChosen &&
    !requestedCategoryHasService
      ? firstAvailableServiceCategory || initialCategoryId
      : initialCategoryId;
  const providerServicesError =
    providerServiceResult.providerId === selectedProviderId
      ? providerServiceResult.error
      : "";
  const providerServicesLoading =
    isRealCustomer &&
    Boolean(selectedProviderId) &&
    providerServiceResult.providerId !== selectedProviderId;
  const availableServices = providerServices.filter(
    (service) => service.category_id === selectedCategoryId,
  );
  const selectedService = availableServices.find(
    (service) => service.id === selectedServiceId,
  );
  const availableProviders = bookingProviders.filter((provider) => {
    const offersCategory =
      !selectedCategoryId || provider.categoryIds.includes(selectedCategoryId);
    const matchesText =
      !providerQuery.trim() ||
      `${provider.fullName} ${provider.businessName ?? ""}`
        .toLowerCase()
        .includes(providerQuery.trim().toLowerCase());
    return offersCategory && matchesText;
  });
  const selectedProvider = bookingProviders.find(
    (item) => item.id === selectedProviderId,
  );
  const selectedCategory = categoryOptions.find(
    (item) => item.id === selectedCategoryId,
  );

  useEffect(() => {
    let active = true;
    if (!isRealCustomer || !selectedProviderId) return;
    loadProviderServices(selectedProviderId)
      .then((services) => {
        if (active) {
          setProviderServiceResult({
            providerId: selectedProviderId,
            services,
            error: "",
          });
        }
      })
      .catch((error: unknown) => {
        if (!active) return;
        setProviderServiceResult({
          providerId: selectedProviderId,
          services: [],
          error:
            error instanceof Error
              ? error.message
              : "The provider's services could not be loaded.",
        });
      });

    return () => {
      active = false;
    };
  }, [isRealCustomer, providerServiceLoadAttempt, selectedProviderId]);

  function retryProviderServices() {
    setProviderServiceResult({ providerId: "", services: [], error: "" });
    setProviderServiceLoadAttempt((attempt) => attempt + 1);
  }

  const dateOptions = [1, 2, 5].map((days) => {
    const date = new Date();
    date.setDate(date.getDate() + days);
    return date.toISOString().slice(0, 10);
  });
  const timeOptions = ["09:00 AM", "12:00 PM", "03:00 PM"];

  function chooseCategory(nextCategoryId: string) {
    setCategoryWasChosen(true);
    requestId.current = null;
    setCategoryId(nextCategoryId);
    setSelectedServiceId("");
    if (
      selectedProviderId &&
      !bookingProviders
        .find((item) => item.id === selectedProviderId)
        ?.categoryIds.includes(nextCategoryId)
    ) {
      setProviderId("");
      setProviderServiceResult({ providerId: "", services: [], error: "" });
    }
  }

  function validateRequest(): RequestErrors {
    const nextErrors: RequestErrors = {};
    if (!selectedCategory) {
      nextErrors.category = "Choose a service category.";
    }
    if (!selectedProvider) {
      nextErrors.provider = "Choose a professional.";
    }
    if (isRealCustomer && !selectedService) {
      nextErrors.service = "Choose a priced service offered by this professional.";
    }
    if (description.trim().length < 10) {
      nextErrors.description = "Describe the job in at least 10 characters.";
    } else if (description.trim().length > 5000) {
      nextErrors.description = "Keep the job description under 5,000 characters.";
    }
    if (defaultAddress.trim().length < 8) {
      nextErrors.address = "Enter the service address.";
    } else if (defaultAddress.trim().length > 1000) {
      nextErrors.address = "Keep the service address under 1,000 characters.";
    }
    if (!isValidBookingDate(preferredDate)) {
      nextErrors.date = "Choose a valid date that is today or later.";
    }
    if (!toDatabaseTime(preferredTime)) {
      nextErrors.time = "Choose a time or use a format such as 09:00 AM.";
    }
    if (instructions.trim().length > 5000) {
      nextErrors.instructions =
        "Keep additional instructions under 5,000 characters.";
    }
    return nextErrors;
  }

  function handleReview() {
    const nextErrors = validateRequest();
    setErrors(nextErrors);
    if (Object.keys(nextErrors).length === 0) {
      setReviewMode(true);
    }
  }

  async function submitRequest() {
    if (
      !selectedProvider ||
      !selectedCategory ||
      (isRealCustomer && !selectedService)
    ) {
      setReviewMode(false);
      return;
    }
    const booking: Omit<Booking, "id" | "reference" | "status" | "createdAt"> = {
      providerId: selectedProvider.id,
      serviceId: selectedService?.id ?? null,
      categoryId: selectedCategory.id,
      description: description.trim(),
      serviceAddress: defaultAddress.trim(),
      preferredDate,
      preferredTime,
      instructions: instructions.trim(),
    };
    if (!requestId.current) {
      requestId.current = createBookingRequestId();
    }
    setSubmitError("");
    setIsSubmitting(true);
    try {
      const created = await addBooking(booking, requestId.current);
      router.replace({
        pathname: "/(customer)/booking/success",
        params: { bookingId: created.id },
      });
    } catch (error) {
      setSubmitError(
        error instanceof Error
          ? error.message
          : "The booking could not be saved. Please try again.",
      );
    } finally {
      setIsSubmitting(false);
    }
  }

  return (
    <CustomerScreen
      title={reviewMode ? "Review your request" : "Request a service"}
      subtitle={
        reviewMode
          ? "Check the details before submitting your request."
          : "Tell the professional what you need."
      }
      onBack={() => (reviewMode ? setReviewMode(false) : router.back())}
    >
      {isDemoCustomer ? (
        <DemoBanner message="This sample request is saved locally and is not sent to a real professional." />
      ) : isRealCustomer ? (
        <DemoBanner message="Your request will be saved to HomeFix and sent to the selected published, approved provider." />
      ) : (
        <DemoBanner message="Sign in with a customer account to submit a real booking." />
      )}
      {submitError ? (
        <Text className="mb-3 text-xs text-homefix-error">{submitError}</Text>
      ) : null}
      {reviewMode ? (
        <View className="gap-3 rounded-homefix-lg border border-homefix-border bg-homefix-surface p-4">
          <ReviewRow label="Service" value={selectedCategory?.name ?? "Not selected"} />
          <ReviewRow
            label="Professional"
            value={selectedProvider?.fullName ?? "Not selected"}
          />
          {isRealCustomer && selectedService ? (
            <>
              <ReviewRow
                label="Provider service"
                value={`${selectedCategory?.name ?? selectedService.category_id} · ${selectedService.currency} ${Number(selectedService.price_amount).toLocaleString("en-NG")}`}
              />
              {selectedService.description ? (
                <ReviewRow
                  label="Service details"
                  value={selectedService.description}
                />
              ) : null}
            </>
          ) : null}
          <ReviewRow label="Job description" value={description} />
          <ReviewRow label="Address" value={defaultAddress} />
          <ReviewRow label="Preferred date" value={preferredDate} />
          <ReviewRow label="Preferred time" value={preferredTime} />
          <ReviewRow label="Instructions" value={instructions || "None"} />
          <PrimaryButton
            title={isDemoCustomer ? "Submit demo request" : "Submit booking"}
            onPress={submitRequest}
            loading={isSubmitting}
            disabled={!isDemoCustomer && !isRealCustomer}
          />
          <Text className="text-center text-xs text-homefix-muted">
            {isDemoCustomer
              ? "Submission creates a Pending demo booking on this device only."
              : "The booking will start as Pending and appear in your bookings."}
          </Text>
        </View>
      ) : (
        <>
          <Text className="mb-2 text-sm font-bold text-homefix-navy">
            Choose a service
          </Text>
          {serviceCategoryError ? (
            <DemoBanner message={`The live service catalog could not be loaded: ${serviceCategoryError}`} />
          ) : null}
          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            contentContainerClassName="flex-row flex-wrap items-center gap-2 pb-3"
          >
            {categoryOptions.map((category) => (
              <ChoiceChip
                key={category.id}
                label={`${category.icon ? `${category.icon} ` : ""}${category.name}`}
                selected={selectedCategoryId === category.id}
                onPress={() => chooseCategory(category.id)}
              />
            ))}
          </ScrollView>
          {!categoryOptions.length ? (
            <Text className="mb-3 text-xs text-homefix-muted">
              No published providers or service categories are available yet.
            </Text>
          ) : null}
          {errors.category ? (
            <Text className="mb-3 mt-[-4px] text-xs text-homefix-error">
              {errors.category}
            </Text>
          ) : null}

          <TextField
            label="Search professionals"
            placeholder="Type a name or business"
            value={providerQuery}
            onChangeText={setProviderQuery}
            autoCapitalize="none"
          />
          <View className="mb-3 flex-row flex-wrap gap-2">
            {availableProviders.slice(0, 5).map((provider) => (
              <ChoiceChip
                key={provider.id}
                label={`${provider.fullName} · ${provider.location}`}
                selected={selectedProviderId === provider.id}
                onPress={() => {
                  requestId.current = null;
                  setProviderId(provider.id);
                  setProviderServiceResult({
                    providerId: "",
                    services: [],
                    error: "",
                  });
                  setSelectedServiceId("");
                }}
              />
            ))}
            {availableProviders.length === 0 ? (
              <Text className="text-xs text-homefix-muted">
                {isDemoCustomer
                  ? "No matching demo professionals."
                  : "No published providers offer this category yet."}
              </Text>
            ) : null}
          </View>
          {errors.provider ? (
            <Text className="mb-3 mt-[-4px] text-xs text-homefix-error">
              {errors.provider}
            </Text>
          ) : null}

          {isRealCustomer && selectedProvider ? (
            <View className="mb-3 gap-2">
              <Text className="text-sm font-bold text-homefix-navy">
                Choose the provider&apos;s priced service
              </Text>
              {providerServicesLoading ? (
                <Text className="text-xs text-homefix-muted">
                  Loading services and prices…
                </Text>
              ) : null}
              {providerServicesError ? (
                <>
                  <Text
                    accessibilityRole="alert"
                    className="text-xs text-homefix-error"
                  >
                    {providerServicesError}
                  </Text>
                  <PrimaryButton
                    title="Retry loading services"
                    variant="outline"
                    onPress={retryProviderServices}
                  />
                </>
              ) : null}
              {!providerServicesLoading &&
              !providerServicesError &&
              !serviceCategoriesLoading &&
              !serviceCategoryError &&
              availableServices.length === 0 ? (
                <Text className="text-xs text-homefix-muted">
                  No bookable priced service was returned for this category.
                  Ask the provider to check that a starting price is saved for
                  one of their active service categories.
                </Text>
              ) : null}
              {availableServices.map((service) => (
                <Pressable
                  key={service.id}
                  accessibilityRole="radio"
                  accessibilityState={{
                    checked: selectedServiceId === service.id,
                  }}
                  onPress={() => {
                    requestId.current = null;
                    setSelectedServiceId(service.id);
                  }}
                  className={`rounded-homefix-md border p-3 ${
                    selectedServiceId === service.id
                      ? "border-homefix-primary bg-homefix-primary-soft"
                      : "border-homefix-border bg-homefix-surface"
                  }`}
                >
                  <Text className="text-sm font-bold text-homefix-navy">
                    {categoryOptions.find(
                      (category) => category.id === service.category_id,
                    )?.name ?? "Provider service"}{" "}
                    ·{" "}
                    {service.currency}{" "}
                    {Number(service.price_amount).toLocaleString("en-NG")}
                  </Text>
                  {service.description ? (
                    <Text className="mt-1 text-xs leading-5 text-homefix-muted">
                      {service.description}
                    </Text>
                  ) : null}
                </Pressable>
              ))}
              {errors.service ? (
                <Text className="text-xs text-homefix-error">
                  {errors.service}
                </Text>
              ) : null}
            </View>
          ) : null}

          <TextArea
            label="Describe the job"
            placeholder="What needs to be repaired, installed, or improved?"
            value={description}
            onChangeText={(value) => {
              requestId.current = null;
              setDescription(value);
            }}
            error={errors.description}
          />
          <TextField
            label="Service address"
            placeholder="Street, area, and city"
            value={defaultAddress}
            onChangeText={(value) => {
              requestId.current = null;
              setAddress(value);
            }}
            autoCapitalize="words"
            error={errors.address}
          />
          <Text className="mb-2 text-sm font-bold text-homefix-navy">
            Preferred date
          </Text>
          <View className="flex-row flex-wrap items-center gap-2 pb-3">
            {dateOptions.map((date) => (
              <ChoiceChip
                key={date}
                label={date}
                selected={preferredDate === date}
                onPress={() => {
                  requestId.current = null;
                  setPreferredDate(date);
                }}
              />
            ))}
          </View>
          <TextField
            label="Or enter a date (YYYY-MM-DD)"
            placeholder="2026-11-25"
            value={preferredDate}
            onChangeText={(value) => {
              requestId.current = null;
              setPreferredDate(value);
            }}
            error={errors.date}
          />
          <Text className="mb-2 text-sm font-bold text-homefix-navy">
            Preferred time
          </Text>
          <View className="flex-row flex-wrap items-center gap-2 pb-3">
            {timeOptions.map((time) => (
              <ChoiceChip
                key={time}
                label={time}
                selected={preferredTime === time}
                onPress={() => {
                  requestId.current = null;
                  setPreferredTime(time);
                }}
              />
            ))}
          </View>
          <TextField
            label="Or enter a time"
            placeholder="09:00 AM"
            value={preferredTime}
            onChangeText={(value) => {
              requestId.current = null;
              setPreferredTime(value);
            }}
            error={errors.time}
          />
          <TextArea
            label="Additional instructions (optional)"
            placeholder="Gate code, parking details, or other helpful notes"
            value={instructions}
            onChangeText={(value) => {
              requestId.current = null;
              setInstructions(value);
            }}
            error={errors.instructions}
          />
          <PrimaryButton title="Review request" onPress={handleReview} />
        </>
      )}
    </CustomerScreen>
  );
}

function ChoiceChip({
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
        {label}
      </Text>
    </Pressable>
  );
}

function ReviewRow({ label, value }: { label: string; value: string }) {
  return (
    <View className="gap-1 border-b border-homefix-border pb-2">
      <Text className="text-xs text-homefix-muted">{label}</Text>
      <Text className="text-sm font-semibold leading-[21px] text-homefix-navy">
        {value}
      </Text>
    </View>
  );
}
