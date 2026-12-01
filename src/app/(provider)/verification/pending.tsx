import { useCallback, useRef } from "react";
import { router, useFocusEffect } from "expo-router";
import { Pressable, Text, View } from "react-native";
import { ProviderScreen } from "../../../components/provider/ProviderScreen";
import { ProviderDemoBanner } from "../../../components/provider/ProviderDemoBanner";
import { PrimaryButton } from "../../../components/common/PrimaryButton";
import { useDemoSession } from "../../../features/demo-session/DemoSessionProvider";
import { useProviderDemo } from "../../../features/provider/ProviderDemoProvider";

const labels = {
  not_submitted: "Not submitted",
  pending_review: "Pending review",
  approved: "Approved",
  rejected: "Rejected",
  correction_required: "Correction required",
} as const;

const explanations = {
  not_submitted: "Complete the demo identity form to preview the submission step.",
  pending_review:
    "This demo application is waiting for review. No administrator has reviewed or approved an identity document.",
  approved: "This status is an administrator decision in a connected service, not a result of this demo.",
  rejected: "This status can only follow an administrator's review in a connected service.",
  correction_required:
    "This status can only be requested by an administrator after reviewing a submission.",
} as const;

function getStatusExplanation(
  status: keyof typeof explanations,
  isRemoteProviderAccount: boolean,
) {
  if (!isRemoteProviderAccount) {
    return explanations[status];
  }
  switch (status) {
    case "not_submitted":
      return "No identity verification request has been submitted.";
    case "pending_review":
      return "Your verification request is waiting for administrator review.";
    case "approved":
      return "An administrator approved your identity verification.";
    case "rejected":
      return "An administrator rejected your identity verification.";
    case "correction_required":
      return "An administrator has requested a correction to your verification.";
  }
}

export default function ProviderVerificationStatusScreen() {
  const { account } = useDemoSession();
  const {
    verificationStatus,
    verificationRecord,
    verificationLoadState,
    verificationLoadError,
    verificationSubmitSuccess,
    refreshVerificationStatus,
  } = useProviderDemo();
  const isRemoteProviderAccount =
    account?.role === "worker" && !account.isSampleAccount;
  const initialVerificationLoadState = useRef(verificationLoadState);
  const hasStatusScreenFocused = useRef(false);

  useFocusEffect(
    useCallback(() => {
      const isFirstFocus = !hasStatusScreenFocused.current;
      hasStatusScreenFocused.current = true;
      if (
        isRemoteProviderAccount &&
        (!isFirstFocus || initialVerificationLoadState.current !== "loading")
      ) {
        refreshVerificationStatus();
      }
    }, [isRemoteProviderAccount, refreshVerificationStatus]),
  );

  return (
    <ProviderScreen
      title="Application status"
      subtitle="Service provider identity verification."
      onBack={() => router.back()}
    >
      <ProviderDemoBanner
        title={isRemoteProviderAccount ? "VERIFICATION" : "PROVIDER DEMO"}
        message={
          isRemoteProviderAccount
            ? "Your verification status is loaded from HomeFix. Identity files are private and are not available to public profile or portfolio screens."
            : "All statuses shown here are frontend demo states. Identity files are not uploaded or available to public profile or portfolio screens."
        }
      />
      {verificationSubmitSuccess ? (
        <View className="mb-4 rounded-homefix-md border border-homefix-soft-border bg-homefix-primary-soft p-3">
          <Text className="text-sm font-semibold text-homefix-primary">
            {verificationSubmitSuccess}
          </Text>
        </View>
      ) : null}
      {isRemoteProviderAccount && verificationLoadState === "loading" ? (
        <Text className="mb-4 text-sm text-homefix-muted">
          Loading your verification status...
        </Text>
      ) : null}
      {isRemoteProviderAccount && verificationLoadState === "error" ? (
        <View className="mb-4 rounded-homefix-md border border-homefix-error bg-homefix-surface p-3">
          <Text className="text-sm text-homefix-error">
            {verificationLoadError}
          </Text>
          <PressableRetry onPress={refreshVerificationStatus} />
        </View>
      ) : null}
      <View className="mb-4 rounded-homefix-lg border border-homefix-border bg-homefix-surface p-4">
        <Text className="text-xs font-bold uppercase tracking-[0.5px] text-homefix-muted">
          {isRemoteProviderAccount ? "Verification status" : "Demo verification status"}
        </Text>
        <Text
          className={`mt-2 text-xl font-extrabold ${
            isRemoteProviderAccount && verificationLoadState === "loading"
              ? "text-homefix-primary"
              : verificationStatus === "approved"
              ? "text-homefix-success"
              : verificationStatus === "rejected"
                ? "text-homefix-error"
                : "text-homefix-primary"
          }`}
        >
          {isRemoteProviderAccount && verificationLoadState === "loading"
            ? "Loading"
            : isRemoteProviderAccount && verificationLoadState === "error"
              ? "Unavailable"
              : labels[verificationStatus]}
        </Text>
        <Text className="mt-2 text-sm leading-5 text-homefix-muted">
          {isRemoteProviderAccount && verificationLoadState === "loading"
            ? "Checking the latest status from HomeFix..."
            : isRemoteProviderAccount && verificationLoadState === "error"
              ? "Your status is temporarily unavailable. Retry the status check above."
              : getStatusExplanation(
                  verificationStatus,
                  isRemoteProviderAccount,
                )}
        </Text>
        {verificationRecord ? (
          <View className="mt-4 border-t border-homefix-border pt-3">
            {verificationRecord.legalName ? (
              <Text className="text-xs text-homefix-muted">
                Submitted name: {verificationRecord.legalName}
              </Text>
            ) : null}
            <Text className="mt-1 text-xs text-homefix-muted">
              Document type: {verificationRecord.documentType}
            </Text>
            <Text className="mt-1 text-xs text-homefix-muted">
              {verificationRecord.demoAttachmentLabel}
            </Text>
          </View>
        ) : null}
      </View>
      <View className="mb-4 gap-1 rounded-homefix-md border border-homefix-border bg-homefix-surface p-3">
        <Text className="text-sm font-bold text-homefix-navy">
          Review outcomes
        </Text>
        <Text className="text-xs leading-[18px] text-homefix-muted">
          {isRemoteProviderAccount
            ? "Pending review · Approved · Rejected"
            : "Pending review · Approved · Rejected · Correction required"}
        </Text>
        <Text className="text-xs leading-[18px] text-homefix-muted">
          {isRemoteProviderAccount
            ? "Review and approval actions are available only to authorized administrators."
            : "Review and approval actions are intentionally unavailable to provider accounts. The backend must keep verification files private and restrict review access to authorized administrators."}
        </Text>
      </View>
      {verificationLoadState === "ready" &&
      verificationStatus === "not_submitted" ? (
        <PrimaryButton
          title={
            isRemoteProviderAccount
              ? "Continue identity verification"
              : "Continue verification preview"
          }
          onPress={() => router.replace("/(provider)/verification")}
        />
      ) : null}
      <PrimaryButton
        title="Continue to provider dashboard"
        variant={verificationStatus === "not_submitted" ? "outline" : "primary"}
        onPress={() => router.replace("/(provider)/(tabs)/dashboard")}
      />
    </ProviderScreen>
  );
}

function PressableRetry({ onPress }: { onPress: () => void }) {
  return (
    <Pressable
      accessibilityRole="button"
      onPress={onPress}
      className="mt-2 min-h-11 justify-center"
    >
      <Text className="text-sm font-bold text-homefix-primary">
        Retry status check
      </Text>
    </Pressable>
  );
}
