import { useCallback, useState } from "react";
import { router, useFocusEffect } from "expo-router";
import { Pressable, ScrollView, Text, View } from "react-native";
import { CustomerScreen } from "../../../components/customer/CustomerScreen";
import { DemoBanner } from "../../../components/customer/DemoBanner";
import { EmptyState } from "../../../components/customer/EmptyState";
import { StatusBadge } from "../../../components/customer/StatusBadge";
import { demoCategories } from "../../../data/customer-demo";
import { useCustomerDemo } from "../../../features/customer/CustomerDemoProvider";
import { useDemoMarketplace } from "../../../features/demo-marketplace/DemoMarketplaceProvider";
import { formatBookingCategoryId } from "../../../features/bookings/bookingDomain";
import type { BookingStatus } from "../../../types/customer";

const filters: ("All" | BookingStatus)[] = [
  "All",
  "Pending",
  "Accepted",
  "Rejected",
  "In Progress",
  "Completed",
  "Cancelled",
];

export default function CustomerBookingsScreen() {
  const {
    bookings,
    bookingsStatus,
    bookingsError,
    bookingsRealtimeError,
    reloadBookings,
    isDemoCustomer,
  } = useCustomerDemo();
  const { publicProviders } = useDemoMarketplace();
  const [selectedFilter, setSelectedFilter] = useState<
    "All" | BookingStatus
  >("All");
  const visibleBookings =
    selectedFilter === "All"
      ? bookings
      : bookings.filter((booking) => booking.status === selectedFilter);

  useFocusEffect(
    useCallback(() => {
      void reloadBookings();
    }, [reloadBookings]),
  );

  return (
    <CustomerScreen title="My bookings" subtitle="Track your service requests.">
      {isDemoCustomer ? (
        <DemoBanner message="Sample bookings are demo data saved only in this app preview." />
      ) : null}
      {bookingsStatus === "loading" ? (
        <Text className="mb-3 text-sm text-homefix-muted">
          Loading your bookings…
        </Text>
      ) : null}
      {bookingsStatus === "error" ? (
        <View className="mb-3 gap-2 rounded-homefix-md border border-homefix-error bg-homefix-surface p-3">
          <Text accessibilityRole="alert" className="text-sm text-homefix-error">
            {bookingsError ?? "Your bookings could not be loaded."}
          </Text>
          <Pressable
            accessibilityRole="button"
            onPress={() => void reloadBookings()}
            className="min-h-10 justify-center"
          >
            <Text className="text-sm font-bold text-homefix-primary">
              Retry
            </Text>
          </Pressable>
        </View>
      ) : null}
      {bookingsRealtimeError ? (
        <Text accessibilityRole="alert" className="mb-3 text-xs text-homefix-error">
          {bookingsRealtimeError}
        </Text>
      ) : null}
      <ScrollView
        className="flex-grow-0 shrink-0"
        horizontal
        showsHorizontalScrollIndicator={false}
        nestedScrollEnabled
        contentContainerClassName="items-center gap-2 pb-3"
      >
        {filters.map((filter) => {
          const count =
            filter === "All"
              ? bookings.length
              : bookings.filter((booking) => booking.status === filter).length;
          const selected = selectedFilter === filter;
          return (
            <Pressable
              key={filter}
              accessibilityRole="button"
              accessibilityLabel={`${filter}, ${count} ${
                count === 1 ? "booking" : "bookings"
              }`}
              accessibilityState={{ selected }}
              onPress={() => setSelectedFilter(filter)}
              className={`min-h-10 shrink-0 flex-row items-center justify-center gap-2 rounded-full border px-3 ${
                selected
                  ? "border-homefix-primary bg-homefix-primary"
                  : "border-homefix-border bg-homefix-surface"
              }`}
            >
              <Text
                className={`text-sm font-semibold ${
                  selected ? "text-homefix-surface" : "text-homefix-muted"
                }`}
              >
                {filter}
              </Text>
              <Text
                className={`text-xs font-bold ${
                  selected ? "text-homefix-surface" : "text-homefix-muted"
                }`}
              >
                {count}
              </Text>
            </Pressable>
          );
        })}
      </ScrollView>
      <Text className="mb-3 text-xs font-medium text-homefix-muted">
        {visibleBookings.length}{" "}
        {visibleBookings.length === 1 ? "booking" : "bookings"}
      </Text>

      {bookingsStatus === "loading" || bookingsStatus === "error" ? null : visibleBookings.length ? (
        visibleBookings.map((booking) => {
          const provider = publicProviders.find(
            (item) => item.id === booking.providerId,
          );
          const category = demoCategories.find((item) => item.id === booking.categoryId);
          return (
            <Pressable
              key={booking.id}
              accessibilityRole="button"
              onPress={() =>
                router.push({
                  pathname: "/(customer)/bookings/[bookingId]",
                  params: { bookingId: booking.id },
                })
              }
              className="mb-3 rounded-homefix-lg border border-homefix-border bg-homefix-surface p-3"
            >
              <View className="mb-2 flex-row items-start justify-between gap-2">
                <View className="flex-1 gap-1">
                  <Text className="text-base font-extrabold text-homefix-navy">
                    {category?.name ?? formatBookingCategoryId(booking.categoryId)}
                  </Text>
                  <Text className="text-xs text-homefix-muted">
                    {provider?.fullName ?? "Professional"}
                  </Text>
                </View>
                <StatusBadge status={booking.status} />
              </View>
              <Text
                numberOfLines={2}
                className="mb-3 text-sm leading-5 text-homefix-navy"
              >
                {booking.description}
              </Text>
              <View className="mb-2 flex-row gap-2">
                <Text className="w-[52px] text-xs text-homefix-muted">Date</Text>
                <Text className="flex-1 text-xs text-homefix-navy">
                  {booking.preferredDate} · {booking.preferredTime}
                </Text>
              </View>
              <View className="mb-2 flex-row gap-2">
                <Text className="w-[52px] text-xs text-homefix-muted">Location</Text>
                <Text numberOfLines={1} className="flex-1 text-xs text-homefix-navy">
                  {booking.serviceAddress}
                </Text>
              </View>
              <View className="mt-2 flex-row items-center justify-between border-t border-homefix-border pt-2">
                <Text className="text-xs text-homefix-muted">{booking.reference}</Text>
                <Text className="text-xs font-bold text-homefix-primary">
                  View details ›
                </Text>
              </View>
            </Pressable>
          );
        })
      ) : (
        <EmptyState
          title={
            selectedFilter === "All"
              ? "No bookings yet"
              : `No ${selectedFilter.toLowerCase()} bookings`
          }
          message={
            selectedFilter === "All"
              ? isDemoCustomer
                ? "Requests you make in this demo will appear here."
                : "Bookings you submit will appear here."
              : `There are no bookings with ${selectedFilter} status.`
          }
          actionLabel="Find a professional"
          onAction={() => router.navigate("/(customer)/(tabs)/search")}
        />
      )}
    </CustomerScreen>
  );
}
