import { router } from "expo-router";
import { Pressable, Text, View } from "react-native";
import { BrandMark } from "../../../components/common/BrandMark";
import { NotificationBell } from "../../../components/common/NotificationBell";
import { ProviderAvatar } from "../../../components/customer/ProviderAvatar";
import { ProviderScreen } from "../../../components/provider/ProviderScreen";
import { ProviderDemoBanner } from "../../../components/provider/ProviderDemoBanner";
import { PrimaryButton } from "../../../components/common/PrimaryButton";
import { demoCategories } from "../../../data/customer-demo";
import { providerDemoReviews } from "../../../data/provider-demo";
import { useProviderDemo } from "../../../features/provider/ProviderDemoProvider";
import { formatBookingCategoryId } from "../../../features/bookings/bookingDomain";

type ProviderTab = "jobs" | "portfolio" | "messages" | "profile";

function dashboardPath(tab: ProviderTab) {
  switch (tab) {
    case "jobs":
      router.navigate("/(provider)/(tabs)/jobs");
      break;
    case "portfolio":
      router.navigate("/(provider)/(tabs)/portfolio");
      break;
    case "messages":
      router.navigate("/(provider)/(tabs)/messages");
      break;
    case "profile":
      router.navigate("/(provider)/(tabs)/profile");
      break;
  }
}

export default function ProviderDashboardScreen() {
  const {
    profile,
    verificationStatus,
    verificationLoadState,
    jobs,
    jobsStatus,
    jobsError,
    jobsRealtimeError,
    isRemoteProviderAccount,
    portfolio,
    toggleAvailability,
  } = useProviderDemo();
  const newRequests = jobs.filter((job) => job.status === "New request").length;
  const acceptedJobs = jobs.filter((job) => job.status === "Accepted").length;
  const inProgressJobs = jobs.filter((job) => job.status === "In Progress").length;
  const completedJobs = jobs.filter((job) => job.status === "Completed").length;
  const completionFields = [
    profile.businessName,
    profile.location,
    profile.categoryIds.length > 0,
    profile.biography,
    profile.serviceAreas.length > 0,
    profile.workingHours,
  ];
  const profileCompletion = Math.round(
    (completionFields.filter(Boolean).length / completionFields.length) * 100,
  );
  const averageRating =
    providerDemoReviews.reduce((sum, review) => sum + review.rating, 0) /
    providerDemoReviews.length;

  return (
    <ProviderScreen>
      <View className="mb-4 flex-row items-center justify-between">
        <View className="flex-1 gap-1">
          <BrandMark compact />
          <Text className="text-sm text-homefix-muted">Provider dashboard</Text>
          <Text className="text-2xl font-extrabold text-homefix-navy">
            Hi, {profile.fullName.split(" ")[0]}
          </Text>
        </View>
        <View className="flex-row items-center gap-2">
          <NotificationBell
            role="provider"
            enabled={isRemoteProviderAccount}
          />
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Open provider profile"
            onPress={() => dashboardPath("profile")}
          >
            <ProviderAvatar
              name={profile.fullName}
              imageUrl={profile.profileImageUrl}
              size={48}
            />
          </Pressable>
        </View>
      </View>
      {isRemoteProviderAccount ? (
        <ProviderDemoBanner message="Booking counts below are live. Ratings and reviews are still sample data." />
      ) : (
        <ProviderDemoBanner message="Dashboard activity, jobs, and reviews are local demo data. Job updates appear only in the app preview." />
      )}
      {isRemoteProviderAccount && jobsStatus === "error" ? (
        <Text accessibilityRole="alert" className="mb-3 text-xs text-homefix-error">
          {jobsError ?? "Live booking counts are unavailable."}
        </Text>
      ) : null}
      {isRemoteProviderAccount && jobsRealtimeError ? (
        <Text accessibilityRole="alert" className="mb-3 text-xs text-homefix-error">
          {jobsRealtimeError}
        </Text>
      ) : null}

      <Pressable
        accessibilityRole="button"
        onPress={() => router.push("/(provider)/verification")}
        className="mb-4 flex-row items-center justify-between rounded-homefix-lg border border-homefix-border bg-homefix-surface p-4"
      >
        <View className="flex-1 gap-1">
          <Text className="text-base font-bold text-homefix-navy">
            Identity verification
          </Text>
          <Text className="text-xs text-homefix-muted">
            {isRemoteProviderAccount
              ? verificationLoadState === "loading"
                ? "Loading status..."
                : verificationLoadState === "error"
                  ? "Status unavailable"
                  : verificationStatus === "pending_review"
                    ? "Pending review"
                    : verificationStatus === "not_submitted"
                      ? "Not submitted"
                      : verificationStatus.replace("_", " ")
              : verificationStatus === "pending_review"
                ? "Demo pending review"
                : verificationStatus === "not_submitted"
                  ? "Not submitted"
                  : `Demo ${verificationStatus.replace("_", " ")}`}
          </Text>
        </View>
        <Text className="text-sm font-bold text-homefix-primary">
          {verificationStatus === "not_submitted" ? "Get started ›" : "View ›"}
        </Text>
      </Pressable>

      <View className="mb-4 flex-row flex-wrap gap-2">
        <MetricCard label="New requests" value={jobsStatus === "loading" ? "…" : newRequests} onPress={() => dashboardPath("jobs")} />
        <MetricCard label="Accepted" value={jobsStatus === "loading" ? "…" : acceptedJobs} onPress={() => dashboardPath("jobs")} />
        <MetricCard label="In progress" value={jobsStatus === "loading" ? "…" : inProgressJobs} onPress={() => dashboardPath("jobs")} />
        <MetricCard label="Completed" value={jobsStatus === "loading" ? "…" : completedJobs} onPress={() => dashboardPath("jobs")} />
      </View>

      <View className="mb-4 rounded-homefix-lg border border-homefix-border bg-homefix-surface p-4">
        <View className="mb-3 flex-row items-center justify-between">
          <Text className="text-base font-extrabold text-homefix-navy">
            Availability
          </Text>
          <Pressable
            accessibilityRole="switch"
            accessibilityState={{ checked: profile.availability === "Available" }}
            onPress={toggleAvailability}
            className={`min-h-9 justify-center rounded-full px-3 ${
              profile.availability === "Available"
                ? "bg-homefix-success"
                : "bg-homefix-muted"
            }`}
          >
            <Text className="text-xs font-bold text-homefix-surface">
              {profile.availability}
            </Text>
          </Pressable>
        </View>
        <Text className="text-xs leading-[18px] text-homefix-muted">
          {profile.workingHours || "Add your working hours in your profile."}
        </Text>
      </View>

      <View className="mb-4 rounded-homefix-lg border border-homefix-border bg-homefix-surface p-4">
        <View className="mb-2 flex-row items-center justify-between">
          <Text className="text-base font-extrabold text-homefix-navy">
            Profile completion
          </Text>
          <Text className="text-sm font-bold text-homefix-primary">
            {profileCompletion}%
          </Text>
        </View>
        <View className="h-2 overflow-hidden rounded-full bg-homefix-primary-soft">
          <View
            className="h-full rounded-full bg-homefix-primary"
            style={{ width: `${profileCompletion}%` }}
          />
        </View>
        <Pressable
          accessibilityRole="button"
          onPress={() => dashboardPath("profile")}
          className="mt-3"
        >
          <Text className="text-xs font-bold text-homefix-primary">
            Complete your provider profile ›
          </Text>
        </Pressable>
      </View>

      <View className="mb-4 flex-row items-center justify-between rounded-homefix-lg border border-homefix-border bg-homefix-surface p-4">
        <View>
          <Text className="text-base font-extrabold text-homefix-navy">
            Ratings & reviews
          </Text>
          <Text className="mt-1 text-xs text-homefix-muted">
            {providerDemoReviews.length} sample customer reviews
          </Text>
        </View>
        <Text className="text-base font-extrabold text-homefix-navy">
          ★ {averageRating.toFixed(1)}
        </Text>
      </View>

      <View className="mb-4">
        <View className="mb-2 flex-row items-center justify-between">
          <Text className="text-xl font-extrabold text-homefix-navy">
            Recent activity
          </Text>
          <Pressable
            accessibilityRole="button"
            onPress={() => dashboardPath("jobs")}
          >
            <Text className="text-xs font-bold text-homefix-primary">See jobs</Text>
          </Pressable>
        </View>
        {jobs.slice(0, 3).map((job) => (
          <Pressable
            key={job.id}
            accessibilityRole="button"
            onPress={() =>
              router.push({
                pathname: "/(provider)/jobs/[jobId]",
                params: { jobId: job.id },
              })
            }
            className="mb-2 flex-row items-center justify-between rounded-homefix-md border border-homefix-border bg-homefix-surface p-3"
          >
            <View className="flex-1 gap-1">
              <Text className="text-sm font-bold text-homefix-navy">
                {job.customerName} · {demoCategories.find((item) => item.id === job.categoryId)?.name ?? formatBookingCategoryId(job.categoryId)}
              </Text>
              <Text className="text-xs text-homefix-muted">{job.preferredDate}</Text>
            </View>
            <Text className="text-xs font-semibold text-homefix-primary">
              {job.status}
            </Text>
          </Pressable>
        ))}
      </View>

      <View className="flex-row gap-2">
        <View className="flex-1">
          <PrimaryButton title="View jobs" onPress={() => dashboardPath("jobs")} />
        </View>
        <View className="flex-1">
          <PrimaryButton
            title={`Portfolio (${portfolio.length})`}
            variant="outline"
            onPress={() => dashboardPath("portfolio")}
          />
        </View>
      </View>
    </ProviderScreen>
  );
}

function MetricCard({
  label,
  value,
  onPress,
}: {
  label: string;
  value: number | string;
  onPress: () => void;
}) {
  return (
    <Pressable
      accessibilityRole="button"
      onPress={onPress}
      className="min-w-[46%] flex-1 items-center rounded-homefix-md border border-homefix-border bg-homefix-surface p-3"
    >
      <Text className="text-xl font-extrabold text-homefix-primary">{value}</Text>
      <Text className="mt-1 text-xs text-homefix-muted">{label}</Text>
    </Pressable>
  );
}
