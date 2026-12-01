import { useCallback, useEffect, useState } from "react";
import { router, useFocusEffect } from "expo-router";
import * as DocumentPicker from "expo-document-picker";
import { Pressable, Text, View } from "react-native";
import { ProviderScreen } from "../../../components/provider/ProviderScreen";
import { ProviderDemoBanner } from "../../../components/provider/ProviderDemoBanner";
import { PrimaryButton } from "../../../components/common/PrimaryButton";
import { TextField } from "../../../components/common/TextField";
import { useDemoSession } from "../../../features/demo-session/DemoSessionProvider";
import { useProviderDemo } from "../../../features/provider/ProviderDemoProvider";
import type { IdentityDocumentType } from "../../../types/provider";

const documentTypes: IdentityDocumentType[] = [
  "National Identity Card",
  "Driver's Licence",
  "International Passport",
];

const supportedMimeTypes = ["image/jpeg", "image/png", "application/pdf"];
const supportedExtensions = new Set(["jpg", "jpeg", "png", "pdf"]);

function isSupportedDocument(asset: DocumentPicker.DocumentPickerAsset) {
  const extension = asset.name.split(".").pop()?.toLowerCase();
  if (extension && extension !== asset.name.toLowerCase()) {
    return supportedExtensions.has(extension);
  }
  return Boolean(asset.mimeType && supportedMimeTypes.includes(asset.mimeType));
}

function getDocumentFileType(asset: DocumentPicker.DocumentPickerAsset) {
  const extension = asset.name.split(".").pop()?.toLowerCase();
  if (extension === "pdf" || asset.mimeType === "application/pdf") {
    return "PDF";
  }
  if (
    extension === "jpg" ||
    extension === "jpeg" ||
    asset.mimeType === "image/jpeg"
  ) {
    return "JPEG image";
  }
  if (extension === "png" || asset.mimeType === "image/png") {
    return "PNG image";
  }
  return asset.mimeType ?? "Unknown file type";
}

type SelectedDocument = {
  asset: DocumentPicker.DocumentPickerAsset;
  documentType: IdentityDocumentType;
};

export default function ProviderVerificationScreen() {
  const { account } = useDemoSession();
  const {
    verificationStatus,
    verificationRecord,
    verificationLoadState,
    verificationLoadError,
    refreshVerificationStatus,
    submitVerification,
  } = useProviderDemo();
  const [documentType, setDocumentType] =
    useState<IdentityDocumentType>("National Identity Card");
  const [confirmedName, setConfirmedName] = useState("");
  const [selectedDocument, setSelectedDocument] =
    useState<SelectedDocument | null>(null);
  const [confirmedSingleDocument, setConfirmedSingleDocument] = useState(false);
  const [error, setError] = useState("");
  const [pickerFeedback, setPickerFeedback] = useState("");
  const [isPickingDocument, setIsPickingDocument] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const isRemoteProviderAccount =
    account?.role === "worker" && !account.isSampleAccount;

  useEffect(() => {
    console.log("[verification-status-diagnostic] identity-screen-mounted");
  }, []);

  useFocusEffect(
    useCallback(() => {
      console.log("[verification-status-diagnostic] identity-screen-focused");
      if (!isRemoteProviderAccount) {
        console.log(
          "[verification-status-diagnostic] identity-focus-refresh-skipped:demo-account",
        );
      } else {
        console.log(
          "[verification-status-diagnostic] identity-focus-refresh-requested",
        );
        refreshVerificationStatus();
      }
    }, [isRemoteProviderAccount, refreshVerificationStatus]),
  );

  const normalizedName = (value: string) =>
    value.trim().replace(/\s+/g, " ").toLocaleLowerCase();
  const nameMatches =
    Boolean(account) &&
    normalizedName(confirmedName) === normalizedName(account?.fullName ?? "");
  const accountName = account?.fullName ?? "";
  const alreadySubmitted = verificationStatus !== "not_submitted";
  const hasConfirmedSubmission =
    verificationRecord !== null ||
    (verificationLoadState === "ready" && alreadySubmitted);

  async function pickDocument() {
    setPickerFeedback("");
    setIsPickingDocument(true);
    try {
      const result = await DocumentPicker.getDocumentAsync({
        type: supportedMimeTypes,
        copyToCacheDirectory: true,
        multiple: false,
      });
      if (result.canceled) {
        setPickerFeedback("Selection canceled. Your current selection was not changed.");
        return;
      }

      const asset = result.assets[0];
      if (!asset) {
        setPickerFeedback("No document was returned. Please try selecting it again.");
        return;
      }
      if (!isSupportedDocument(asset)) {
        setPickerFeedback(
          "Unsupported file. Choose a JPG, JPEG, PNG, or PDF document. Your current selection was kept.",
        );
        return;
      }

      setSelectedDocument({ asset, documentType });
      setError("");
      setPickerFeedback("Selected on this device only. This file has not been uploaded.");
    } catch (pickerError) {
      console.error("Could not select an identity document:", pickerError);
      setPickerFeedback("Could not open document selection. Please try again.");
    } finally {
      setIsPickingDocument(false);
    }
  }

  async function submitApplication() {
    if (!nameMatches) {
      setError("Enter the same full legal name used for your HomeFix account.");
      return;
    }
    if (
      !selectedDocument ||
      selectedDocument.documentType !== documentType ||
      !confirmedSingleDocument
    ) {
      setError("Select a document for this ID type and confirm one document only.");
      return;
    }
    setError("");
    setIsSubmitting(true);
    try {
      const result = await submitVerification(
        documentType,
        confirmedName.trim().replace(/\s+/g, " "),
        selectedDocument.asset,
      );
      if (!result.ok) {
        setError(result.message);
        return;
      }
      router.replace("/(provider)/verification/pending");
    } finally {
      setIsSubmitting(false);
    }
  }

  const canShowSubmissionForm = isRemoteProviderAccount
    ? verificationLoadState === "ready" && !hasConfirmedSubmission
    : !alreadySubmitted;

  return (
    <ProviderScreen
      title="Identity verification"
      subtitle="Choose one accepted document and confirm your legal name."
      onBack={() => router.back()}
    >
      <ProviderDemoBanner
        title={isRemoteProviderAccount ? "SECURE VERIFICATION" : "PROVIDER DEMO"}
        message={
          isRemoteProviderAccount
            ? "Your document stays on this device until you submit. On submission it is uploaded to private verification storage for authorized review."
            : "This screen selects a document on this device only. It is not uploaded to HomeFix or Supabase, and this demo cannot verify or approve your identity. The selected file may be copied to the app's temporary cache."
        }
      />
      <View className="mb-4 rounded-homefix-md border border-homefix-border bg-homefix-surface p-3">
        <Text className="text-sm font-bold text-homefix-navy">
          {isRemoteProviderAccount
            ? verificationLoadState === "loading"
              ? "Verification status: loading"
              : verificationLoadState === "error"
                ? "Verification status unavailable"
                : `Verification status: ${verificationStatus.replaceAll("_", " ")}`
            : alreadySubmitted
              ? `Demo status: ${verificationStatus.replaceAll("_", " ")}`
              : "Account legal name"}
        </Text>
        <Text className="mt-1 text-sm text-homefix-muted">{accountName}</Text>
        {verificationRecord ? (
          <Text className="mt-2 text-xs text-homefix-muted">
            Submitted document type: {verificationRecord.documentType}
          </Text>
        ) : null}
      </View>

      {isRemoteProviderAccount && verificationLoadState === "loading" ? (
        <Text className="mb-4 text-sm text-homefix-muted">
          Checking your verification status. Submission stays unavailable until this check finishes.
        </Text>
      ) : null}
      {isRemoteProviderAccount && verificationLoadState === "error" ? (
        <View className="mb-4 rounded-homefix-md border border-homefix-error bg-homefix-surface p-3">
          <Text className="text-sm text-homefix-error">
            {verificationLoadError}
          </Text>
          <Pressable
            accessibilityRole="button"
            onPress={refreshVerificationStatus}
            className="mt-2 min-h-11 justify-center"
          >
            <Text className="text-sm font-bold text-homefix-primary">
              Retry status check
            </Text>
          </Pressable>
        </View>
      ) : null}
      {canShowSubmissionForm ? (
        <>
          <Text className="mb-2 text-sm font-bold text-homefix-navy">
            Select one document type
          </Text>
          <View className="mb-4 gap-2">
            {documentTypes.map((type) => (
              <Pressable
                key={type}
                accessibilityRole="radio"
                accessibilityState={{ selected: documentType === type }}
                onPress={() => {
                  if (documentType !== type && selectedDocument) {
                    setSelectedDocument(null);
                    setPickerFeedback(
                      "The document was removed because you changed ID type. Select a document for this type.",
                    );
                  } else {
                    setPickerFeedback("");
                  }
                  setDocumentType(type);
                }}
                className={`min-h-12 flex-row items-center gap-3 rounded-homefix-md border px-3 ${
                  documentType === type
                    ? "border-homefix-primary bg-homefix-primary-soft"
                    : "border-homefix-border bg-homefix-surface"
                }`}
              >
                <View
                  className={`h-5 w-5 items-center justify-center rounded-full border-2 ${
                    documentType === type
                      ? "border-homefix-primary"
                      : "border-homefix-border"
                  }`}
                >
                  {documentType === type ? (
                    <View className="h-2.5 w-2.5 rounded-full bg-homefix-primary" />
                  ) : null}
                </View>
                <Text className="text-sm font-semibold text-homefix-navy">{type}</Text>
              </Pressable>
            ))}
          </View>

          <Text className="mb-2 text-sm font-bold text-homefix-navy">
            Document for {documentType}
          </Text>
          <Pressable
            accessibilityRole="button"
            accessibilityState={{
              disabled: isPickingDocument,
              busy: isPickingDocument,
            }}
            disabled={isPickingDocument}
            onPress={() => void pickDocument()}
            className={`mb-3 min-h-[72px] items-center justify-center rounded-homefix-md border border-dashed border-homefix-primary bg-homefix-surface p-3 ${
              isPickingDocument ? "opacity-[0.55]" : ""
            }`}
          >
            <Text className="text-sm font-bold text-homefix-primary">
              {isPickingDocument
                ? "Opening documents..."
                : selectedDocument
                  ? "Choose another document"
                  : "Choose an ID document"}
            </Text>
            <Text className="mt-1 text-center text-xs text-homefix-muted">
              JPG, JPEG, PNG, or PDF. The document uploads only when you submit.
            </Text>
          </Pressable>
          {selectedDocument ? (
            <View className="mb-3 rounded-homefix-md bg-homefix-primary-soft p-3">
              <Text className="text-xs font-semibold text-homefix-navy">
                Selected for: {selectedDocument.documentType}
              </Text>
              <Text className="mt-1 text-xs text-homefix-navy" numberOfLines={2}>
                {selectedDocument.asset.name}
              </Text>
              <Text className="mt-1 text-xs text-homefix-muted">
                {getDocumentFileType(selectedDocument.asset)}
              </Text>
              <Pressable
                accessibilityRole="button"
                onPress={() => {
                  setSelectedDocument(null);
                  setPickerFeedback("Selected document removed.");
                }}
                className="mt-3 self-start"
              >
                <Text className="text-xs font-bold text-homefix-primary">
                  Remove document
                </Text>
              </Pressable>
            </View>
          ) : null}
          {pickerFeedback ? (
            <Text className="mb-3 text-xs text-homefix-muted">
              {pickerFeedback}
            </Text>
          ) : null}

          <TextField
            label="Confirm full legal name"
            placeholder={accountName}
            value={confirmedName}
            onChangeText={setConfirmedName}
            autoCapitalize="words"
            error={confirmedName && !nameMatches ? "Name must match your account name." : undefined}
          />
          <Pressable
            accessibilityRole="checkbox"
            accessibilityState={{ checked: confirmedSingleDocument }}
            onPress={() =>
              setConfirmedSingleDocument((confirmed) => !confirmed)
            }
            className="mb-3 flex-row items-start gap-2"
          >
            <View
              className={`mt-0.5 h-5 w-5 items-center justify-center rounded-homefix-sm border ${
                confirmedSingleDocument
                  ? "border-homefix-primary bg-homefix-primary"
                  : "border-homefix-border bg-homefix-surface"
              }`}
            >
              {confirmedSingleDocument ? (
                <Text className="text-xs font-bold text-homefix-surface">✓</Text>
              ) : null}
            </View>
            <Text className="flex-1 text-xs leading-[18px] text-homefix-navy">
              I confirm the legal name matches my HomeFix account and I will submit only
              this one document type.
            </Text>
          </Pressable>
          {error ? <Text className="mb-3 text-xs text-homefix-error">{error}</Text> : null}
          <PrimaryButton
            title={
              isRemoteProviderAccount
                ? "Submit verification request"
                : "Submit demo application"
            }
            onPress={() => void submitApplication()}
            loading={isSubmitting}
          />
        </>
      ) : (
        <PrimaryButton
          title="View application status"
          onPress={() => router.push("/(provider)/verification/pending")}
        />
      )}

      <Text className="mb-2 mt-4 text-sm font-bold text-homefix-navy">
        Possible administrator review outcomes
      </Text>
      <View className="gap-1 rounded-homefix-md border border-homefix-border bg-homefix-surface p-3">
        <Text className="text-xs text-homefix-muted">
          Pending review · Approved · Rejected · Correction required
        </Text>
        <Text className="text-xs leading-[18px] text-homefix-muted">
          {isRemoteProviderAccount
            ? "Only an authorized administrator can review your document and decide the outcome."
            : "These are status labels only. This demo does not review documents or approve providers. Only an authorized administrator can decide the outcome in a connected service."}
        </Text>
      </View>
    </ProviderScreen>
  );
}
