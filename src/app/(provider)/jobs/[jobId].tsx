import { useState } from "react";
import { router, useLocalSearchParams } from "expo-router";
import { Pressable, Text, View } from "react-native";
import { ProviderScreen } from "../../../components/provider/ProviderScreen";
import { ProviderDemoBanner } from "../../../components/provider/ProviderDemoBanner";
import { EmptyState } from "../../../components/customer/EmptyState";
import { PrimaryButton } from "../../../components/common/PrimaryButton";
import { demoCategories } from "../../../data/customer-demo";
import { useProviderDemo } from "../../../features/provider/ProviderDemoProvider";
import { formatBookingCategoryId } from "../../../features/bookings/bookingDomain";
import type { ProviderJobStatus } from "../../../types/provider";

export default function ProviderJobDetailsScreen() {
  const params = useLocalSearchParams<{ jobId: string }>();
  const jobId = typeof params.jobId === "string" ? params.jobId : "";
  const {
    jobs,
    conversations,
    updateJobStatus,
    isRemoteProviderAccount,
  } = useProviderDemo();
  const [notice, setNotice] = useState("");
  const [isUpdating, setIsUpdating] = useState(false);
  const job = jobs.find((item) => item.id === jobId);

  if (!job) {
    return (
      <ProviderScreen title="Job unavailable" onBack={() => router.back()}>
        <EmptyState
          title="This booking is unavailable"
          message="Return to Jobs and select a request assigned to your account."
          actionLabel="View jobs"
          onAction={() => router.replace("/(provider)/(tabs)/jobs")}
        />
      </ProviderScreen>
    );
  }

  const jobIdForAction = job.id;

  async function updateStatus(status: ProviderJobStatus) {
    if (isUpdating) return;
    setIsUpdating(true);
    try {
      const result = await updateJobStatus(jobIdForAction, status);
      setNotice(
        result.ok
          ? isRemoteProviderAccount
            ? `Booking marked ${status.toLowerCase()}.`
            : `Job marked ${status.toLowerCase()} in local demo state.`
          : result.message,
      );
    } catch (error) {
      setNotice(
        error instanceof Error
          ? error.message
          : "The booking status could not be updated.",
      );
    } finally {
      setIsUpdating(false);
    }
  }

  return (
    <ProviderScreen
      title="Job details"
      subtitle={job.reference}
      onBack={() => router.back()}
    >
      {isRemoteProviderAccount ? null : (
        <ProviderDemoBanner message="Customer and job information is fictional demo data. Status updates appear only in the app preview." />
      )}
      <View className="mb-4 rounded-homefix-lg border border-homefix-border bg-homefix-surface p-4">
        <Text className="mb-4 text-xl font-extrabold text-homefix-navy">
          {demoCategories.find((item) => item.id === job.categoryId)?.name ??
            formatBookingCategoryId(job.categoryId)}
        </Text>
        <Detail label="Status" value={job.status} />
        <Detail label="Customer" value={job.customerName} />
        <Detail label="Phone" value={job.customerPhone} />
        <Detail label="Email" value={job.customerEmail} />
        {job.quotedPriceAmount !== null &&
        job.quotedPriceAmount !== undefined &&
        job.quotedCurrency ? (
          <Detail
            label="Quoted service price"
            value={`${job.quotedCurrency} ${job.quotedPriceAmount.toLocaleString("en-NG")}`}
          />
        ) : null}
        <Detail label="Job description" value={job.description} />
        <Detail label="Service location" value={job.serviceAddress} />
        <Detail label="Requested date" value={job.preferredDate} />
        <Detail label="Requested time" value={job.preferredTime} />
        <Detail label="Customer instructions" value={job.instructions || "None"} />
      </View>

      {job.status === "New request" ? (
        <View className="gap-2">
          <PrimaryButton
            title={isRemoteProviderAccount ? "Accept request" : "Accept request (demo)"}
            onPress={() => updateStatus("Accepted")}
            loading={isUpdating}
          />
          <PrimaryButton
            title={isRemoteProviderAccount ? "Reject request" : "Reject request (demo)"}
            variant="outline"
            onPress={() => updateStatus("Rejected")}
            loading={isUpdating}
          />
        </View>
      ) : null}
      {job.status === "Accepted" ? (
        <PrimaryButton
          title={isRemoteProviderAccount ? "Mark in progress" : "Mark in progress (demo)"}
          onPress={() => updateStatus("In Progress")}
          loading={isUpdating}
        />
      ) : null}
      {job.status === "In Progress" ? (
        <PrimaryButton
          title={isRemoteProviderAccount ? "Mark completed" : "Mark completed (demo)"}
          onPress={() => updateStatus("Completed")}
          loading={isUpdating}
        />
      ) : null}
      {job.status === "Rejected" ||
      job.status === "Completed" ||
      job.status === "Cancelled" ? (
        <Text className="text-sm font-semibold text-homefix-muted">
          This booking is {job.status.toLowerCase()}. No further actions are available.
        </Text>
      ) : null}
      {notice ? (
        <Text className="mt-3 text-sm font-semibold text-homefix-primary">
          {notice}
        </Text>
      ) : null}
      {isRemoteProviderAccount ? (
        <Pressable
          accessibilityRole="button"
          onPress={() => router.push("/(provider)/(tabs)/messages")}
          className="mt-3 min-h-11 items-center justify-center"
        >
          <Text className="text-sm font-bold text-homefix-primary">
            Open messages
          </Text>
        </Pressable>
      ) : conversations.find((item) => item.jobId === job.id) ? (
        <Pressable
          accessibilityRole="button"
          onPress={() =>
            router.push({
              pathname: "/(provider)/messages/[conversationId]",
              params: {
                conversationId:
                  conversations.find((item) => item.jobId === job.id)?.id ?? "",
              },
            })
          }
          className="mt-3 min-h-11 items-center justify-center"
        >
          <Text className="text-sm font-bold text-homefix-primary">
            Message customer
          </Text>
        </Pressable>
      ) : null}
    </ProviderScreen>
  );
}

function Detail({ label, value }: { label: string; value: string }) {
  if (!value) {
    return null;
  }

  return (
    <View className="mb-3 gap-1">
      <Text className="text-xs text-homefix-muted">{label}</Text>
      <Text className="text-sm leading-[21px] text-homefix-navy">{value}</Text>
    </View>
  );
}
