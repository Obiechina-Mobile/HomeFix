import { router, useLocalSearchParams } from "expo-router";
import { Text, View } from "react-native";
import { CustomerScreen } from "../../../components/customer/CustomerScreen";
import { DemoBanner } from "../../../components/customer/DemoBanner";
import { PrimaryButton } from "../../../components/common/PrimaryButton";
import { StatusBadge } from "../../../components/customer/StatusBadge";
import { demoCategories } from "../../../data/customer-demo";
import { useCustomerDemo } from "../../../features/customer/CustomerDemoProvider";
import { useDemoMarketplace } from "../../../features/demo-marketplace/DemoMarketplaceProvider";
import { formatBookingCategoryId } from "../../../features/bookings/bookingDomain";

export default function BookingSuccessScreen() {
  const params = useLocalSearchParams<{ bookingId: string }>();
  const bookingId = typeof params.bookingId === "string" ? params.bookingId : "";
  const { bookings, isDemoCustomer } = useCustomerDemo();
  const { publicProviders } = useDemoMarketplace();
  const booking = bookings.find((item) => item.id === bookingId);
  const provider = publicProviders.find(
    (item) => item.id === booking?.providerId,
  );
  const category = demoCategories.find((item) => item.id === booking?.categoryId);

  return (
    <CustomerScreen
      title={isDemoCustomer ? "Request saved" : "Booking submitted"}
      subtitle={
        isDemoCustomer
          ? "Your demo request is ready to view."
          : "Your request is now available to the selected provider."
      }
    >
      <View className="mb-4 items-center rounded-homefix-lg border border-homefix-border bg-homefix-surface p-6">
        <Text className="mb-3 h-[58px] w-[58px] overflow-hidden rounded-full bg-homefix-primary-soft text-center text-[34px] font-extrabold leading-[58px] text-homefix-primary">
          ✓
        </Text>
        <Text className="mb-2 text-center text-xl font-extrabold leading-[26px] text-homefix-navy">
          {isDemoCustomer
            ? "Request added to demo bookings"
            : "Your booking was submitted"}
        </Text>
        <Text className="text-center text-sm leading-[21px] text-homefix-muted">
          {isDemoCustomer
            ? `This request is visible to the matching provider preview in this app only. It was not sent to ${provider?.fullName ?? "a real professional"}.`
            : "The provider can now review your request. You can track status changes in My bookings."}
        </Text>
        {booking ? (
          <View className="mt-4 w-full items-center gap-2 border-t border-homefix-border pt-4">
            <Text className="text-base font-bold text-homefix-navy">
              {category?.name ?? formatBookingCategoryId(booking.categoryId)}
            </Text>
            <Text className="text-sm leading-[21px] text-homefix-muted">
              {provider?.fullName ?? "Professional"}
            </Text>
            {booking.quotedPriceAmount !== null &&
            booking.quotedPriceAmount !== undefined &&
            booking.quotedCurrency ? (
              <Text className="text-sm font-bold text-homefix-navy">
                {booking.quotedCurrency}{" "}
                {booking.quotedPriceAmount.toLocaleString("en-NG")}
              </Text>
            ) : null}
            <Text className="text-xs font-bold text-homefix-primary">
              {booking.reference}
            </Text>
            <StatusBadge status={booking.status} />
          </View>
        ) : null}
      </View>
      {isDemoCustomer ? (
        <DemoBanner message="A local demo request is not a confirmed appointment and is not visible to a real provider." />
      ) : null}
      <View className="gap-2">
        <PrimaryButton
          title="View my bookings"
          onPress={() => router.replace("/(customer)/(tabs)/bookings")}
        />
        <PrimaryButton
          title="Back to home"
          variant="outline"
          onPress={() => router.replace("/(customer)/(tabs)/home")}
        />
      </View>
    </CustomerScreen>
  );
}
