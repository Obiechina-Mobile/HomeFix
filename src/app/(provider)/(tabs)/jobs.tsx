import { useCallback, useState } from "react";
import { router, useFocusEffect } from "expo-router";
import { Pressable, ScrollView, Text, View } from "react-native";
import { CustomerScreen } from "../../../components/customer/CustomerScreen";
import { StatusBadge } from "../../../components/customer/StatusBadge";
import { ProviderDemoBanner } from "../../../components/provider/ProviderDemoBanner";
import { EmptyState } from "../../../components/customer/EmptyState";
import { demoCategories } from "../../../data/customer-demo";
import { useProviderDemo } from "../../../features/provider/ProviderDemoProvider";
import { formatBookingCategoryId } from "../../../features/bookings/bookingDomain";
import type { ProviderJobStatus } from "../../../types/provider";

const filters: ("All" | ProviderJobStatus)[] = [
  "All",
  "New request",
  "Accepted",
  "Rejected",
  "In Progress",
  "Completed",
  "Cancelled",
];

export default function ProviderJobsScreen() {
  const {
    jobs,
    jobsStatus,
    jobsError,
    jobsRealtimeError,
    reloadJobs,
    isRemoteProviderAccount,
  } = useProviderDemo();
  const [selectedFilter, setSelectedFilter] =
    useState<(typeof filters)[number]>("All");
  const visibleJobs =
    selectedFilter === "All"
      ? jobs
      : jobs.filter((job) => job.status === selectedFilter);

  useFocusEffect(
    useCallback(() => {
      void reloadJobs();
    }, [reloadJobs]),
  );

  return (
    <CustomerScreen
      title="Jobs"
      subtitle={
        isRemoteProviderAccount
          ? "Review and update requests assigned to your provider account."
          : "Review and update your demo requests."
      }
    >
      {isRemoteProviderAccount ? null : (
        <ProviderDemoBanner message="Job requests and status updates are demo data saved only in this app preview." />
      )}
      {jobsStatus === "loading" ? (
        <Text className="mb-3 text-sm text-homefix-muted">
          Loading booking requests…
        </Text>
      ) : null}
      {jobsStatus === "error" ? (
        <View className="mb-3 gap-2 rounded-homefix-md border border-homefix-error bg-homefix-surface p-3">
          <Text accessibilityRole="alert" className="text-sm text-homefix-error">
            {jobsError ?? "Booking requests could not be loaded."}
          </Text>
          <Pressable
            accessibilityRole="button"
            onPress={() => void reloadJobs()}
            className="min-h-10 justify-center"
          >
            <Text className="text-sm font-bold text-homefix-primary">
              Retry
            </Text>
          </Pressable>
        </View>
      ) : null}
      {jobsRealtimeError ? (
        <Text accessibilityRole="alert" className="mb-3 text-xs text-homefix-error">
          {jobsRealtimeError}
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
              ? jobs.length
              : jobs.filter((job) => job.status === filter).length;
          const selected = selectedFilter === filter;
          return (
            <Pressable
              key={filter}
              accessibilityRole="button"
              accessibilityLabel={`${filter}, ${count} ${
                count === 1 ? "job" : "jobs"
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
        {visibleJobs.length} {visibleJobs.length === 1 ? "job" : "jobs"}
      </Text>

      {jobsStatus === "loading" || jobsStatus === "error" ? null : visibleJobs.length ? (
        visibleJobs.map((job) => (
          <Pressable
            key={job.id}
            accessibilityRole="button"
            onPress={() =>
              router.push({
                pathname: "/(provider)/jobs/[jobId]",
                params: { jobId: job.id },
              })
            }
            className="mb-3 rounded-homefix-lg border border-homefix-border bg-homefix-surface p-3"
          >
            <View className="mb-2 flex-row items-start justify-between gap-2">
              <View className="flex-1 gap-1">
                <Text className="text-base font-extrabold text-homefix-navy">
                  {demoCategories.find((item) => item.id === job.categoryId)?.name ??
                    formatBookingCategoryId(job.categoryId)}
                </Text>
                <Text className="text-xs text-homefix-muted">
                  {job.customerName} · {job.reference}
                </Text>
              </View>
              <StatusBadge status={job.status} />
            </View>
            <Text numberOfLines={2} className="mb-3 text-sm leading-5 text-homefix-navy">
              {job.description}
            </Text>
            <View className="flex-row items-center justify-between">
              <Text className="flex-1 text-xs text-homefix-muted">
                {job.preferredDate} · {job.preferredTime}
              </Text>
              <Text className="text-xs font-bold text-homefix-primary">
                View details ›
              </Text>
            </View>
          </Pressable>
        ))
      ) : (
        <EmptyState
          title={
            selectedFilter === "All"
              ? "No jobs yet"
              : `No ${selectedFilter.toLowerCase()} jobs`
          }
          message={
            selectedFilter === "All"
              ? isRemoteProviderAccount
                ? "New customer requests assigned to you will appear here."
                : "New requests and status changes will appear here in this demo."
              : `There are no jobs with ${selectedFilter} status.`
          }
          actionLabel="Show all jobs"
          onAction={() => setSelectedFilter("All")}
        />
      )}
    </CustomerScreen>
  );
}
