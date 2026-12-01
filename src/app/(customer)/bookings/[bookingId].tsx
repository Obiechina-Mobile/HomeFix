import { useEffect, useState } from "react";
import { router, useLocalSearchParams } from "expo-router";
import { Pressable, Text, View } from "react-native";
import { CustomerScreen } from "../../../components/customer/CustomerScreen";
import { DemoBanner } from "../../../components/customer/DemoBanner";
import { EmptyState } from "../../../components/customer/EmptyState";
import { PrimaryButton } from "../../../components/common/PrimaryButton";
import { TextArea } from "../../../components/common/TextArea";
import { StatusBadge } from "../../../components/customer/StatusBadge";
import { demoCategories } from "../../../data/customer-demo";
import { useCustomerDemo } from "../../../features/customer/CustomerDemoProvider";
import { useDemoMarketplace } from "../../../features/demo-marketplace/DemoMarketplaceProvider";
import { formatBookingCategoryId } from "../../../features/bookings/bookingDomain";
import {
  createCustomerComplaint,
  createCustomerReview,
  loadMyCustomerReview,
  loadMyCustomerComplaints,
  type CustomerReviewRecord,
} from "../../../features/catalog/catalogService";

const statusOrder = ["Pending", "Accepted", "In Progress", "Completed"] as const;

export default function BookingDetailsScreen() {
  const params = useLocalSearchParams<{ bookingId: string }>();
  const bookingId = typeof params.bookingId === "string" ? params.bookingId : "";
  const {
    bookings,
    updateBookingStatus,
    getOrCreateConversation,
    isDemoCustomer,
    isRealCustomer,
  } = useCustomerDemo();
  const { publicProviders } = useDemoMarketplace();
  const booking = bookings.find((item) => item.id === bookingId);
  const currentBookingId = booking?.id;
  const [confirmCancel, setConfirmCancel] = useState(false);
  const [actionError, setActionError] = useState("");
  const [isCancelling, setIsCancelling] = useState(false);
  const [rating, setRating] = useState(5);
  const [reviewComment, setReviewComment] = useState("");
  const [complaintReason, setComplaintReason] = useState("");
  const [feedbackSaving, setFeedbackSaving] = useState(false);
  const [reviewLookup, setReviewLookup] = useState<{
    bookingId: string;
    review: CustomerReviewRecord | null;
    error: string;
  } | null>(null);
  const [reviewReloadSequence, setReviewReloadSequence] = useState(0);
  const [complaintSubmitted, setComplaintSubmitted] = useState(false);
  const [complaintStatus, setComplaintStatus] = useState<string | null>(null);
  const provider = publicProviders.find(
    (item) => item.id === booking?.providerId,
  );
  const category = demoCategories.find((item) => item.id === booking?.categoryId);
  const currentReviewLookup =
    reviewLookup?.bookingId === bookingId ? reviewLookup : null;
  const reviewLoading =
    isRealCustomer &&
    booking?.status === "Completed" &&
    currentReviewLookup === null;

  useEffect(() => {
    if (
      !isRealCustomer ||
      !currentBookingId ||
      booking?.status !== "Completed"
    ) {
      return;
    }

    let active = true;
    loadMyCustomerReview(currentBookingId)
      .then((review) => {
        if (active) {
          setReviewLookup({ bookingId: currentBookingId, review, error: "" });
        }
      })
      .catch((error: unknown) => {
        if (active) {
          setReviewLookup({
            bookingId: currentBookingId,
            review: null,
            error:
              error instanceof Error
                ? error.message
                : "Your existing review could not be loaded.",
          });
        }
      });

    return () => {
      active = false;
    };
  }, [booking?.status, currentBookingId, isRealCustomer, reviewReloadSequence]);

  useEffect(() => {
    if (!isRealCustomer || !currentBookingId) return;
    let active = true;
    loadMyCustomerComplaints()
      .then((complaints) => {
        if (!active) return;
        const complaint = complaints.find((item) => item.booking_id === currentBookingId);
        setComplaintStatus(complaint?.status ?? null);
      })
      .catch((error: unknown) => {
        if (active) {
          setActionError(error instanceof Error ? error.message : "Could not load complaint status.");
        }
      });
    return () => { active = false; };
  }, [currentBookingId, isRealCustomer]);

  async function submitReview() {
    if (!booking || feedbackSaving) return;
    if (!reviewComment.trim() || reviewComment.trim().length > 2000) {
      setActionError("Write a review of 1 to 2,000 characters.");
      return;
    }
    setFeedbackSaving(true);
    setActionError("");
    try {
      const reviewId = await createCustomerReview({
        bookingId: booking.id,
        rating,
        comment: reviewComment,
      });
      setReviewLookup({
        bookingId: booking.id,
        review: {
          id: reviewId,
          rating,
          comment: reviewComment.trim(),
        },
        error: "",
      });
    } catch (error) {
      setActionError(error instanceof Error ? error.message : "The review could not be saved.");
    } finally {
      setFeedbackSaving(false);
    }
  }

  async function submitComplaint() {
    if (!booking || feedbackSaving) return;
    setFeedbackSaving(true);
    setActionError("");
    try {
      await createCustomerComplaint({
        bookingId: booking.id,
        reason: complaintReason,
      });
      setComplaintSubmitted(true);
      setComplaintStatus("pending");
    } catch (error) {
      setActionError(error instanceof Error ? error.message : "The complaint could not be saved.");
    } finally {
      setFeedbackSaving(false);
    }
  }

  async function cancelBooking() {
    if (!booking || isCancelling) return;
    setIsCancelling(true);
    try {
      const result = await updateBookingStatus(booking.id, "Cancelled");
      if (!result.ok) {
        setActionError(result.message);
        return;
      }
      setActionError("");
      setConfirmCancel(false);
    } catch (error) {
      setActionError(
        error instanceof Error ? error.message : "The cancellation could not be saved.",
      );
    } finally {
      setIsCancelling(false);
    }
  }

  if (!booking) {
    return (
      <CustomerScreen title="Booking unavailable" onBack={() => router.back()}>
        <EmptyState
          title="We couldn't find this booking"
          message="It may no longer be available in your booking history."
          actionLabel="View bookings"
          onAction={() => router.replace("/(customer)/(tabs)/bookings")}
        />
      </CustomerScreen>
    );
  }

  const currentStatusIndex = statusOrder.indexOf(
    booking.status as (typeof statusOrder)[number],
  );

  return (
    <CustomerScreen
      title="Booking details"
      subtitle={booking.reference}
      onBack={() => router.back()}
    >
      {isDemoCustomer ? (
        <DemoBanner message="This sample booking is stored locally in the app preview." />
      ) : null}
      <View className="mb-6 rounded-homefix-lg border border-homefix-border bg-homefix-surface p-4">
        <View className="mb-4 flex-row items-center justify-between gap-2">
          <Text className="shrink text-xl font-extrabold text-homefix-navy">
            {category?.name ?? formatBookingCategoryId(booking.categoryId)}
          </Text>
          <StatusBadge status={booking.status} />
        </View>
        {provider ? (
          <Pressable
            accessibilityRole="button"
            onPress={() =>
              router.push({
                pathname: "/(customer)/providers/[providerId]",
                params: { providerId: provider.id },
              })
            }
            className="mb-3 gap-1 border-b border-homefix-border pb-3"
          >
            <Text className="text-base font-bold text-homefix-navy">
              {provider.fullName}
            </Text>
            <Text className="text-xs font-semibold text-homefix-primary">
              View professional profile
            </Text>
          </Pressable>
        ) : (
          <Text className="mb-3 border-b border-homefix-border pb-3 text-base font-bold text-homefix-navy">
            Professional
          </Text>
        )}
        <Detail label="Description" value={booking.description} />
        {booking.quotedPriceAmount !== null &&
        booking.quotedPriceAmount !== undefined &&
        booking.quotedCurrency ? (
          <Detail
            label="Quoted service price"
            value={`${booking.quotedCurrency} ${booking.quotedPriceAmount.toLocaleString("en-NG")}`}
          />
        ) : null}
        <Detail label="Service address" value={booking.serviceAddress} />
        <Detail label="Preferred date" value={booking.preferredDate} />
        <Detail label="Preferred time" value={booking.preferredTime} />
        <Detail label="Instructions" value={booking.instructions || "None"} />
        <Detail label="Reference" value={booking.reference} />
      </View>

      <Text className="mb-3 text-xl font-extrabold text-homefix-navy">
        Status timeline
      </Text>
      {booking.status === "Rejected" || booking.status === "Cancelled" ? (
        <View className="min-h-[42px] flex-row items-center gap-3">
          <View className="h-3.5 w-3.5 rounded-full border-2 border-homefix-primary bg-homefix-primary" />
          <Text className="text-sm font-bold text-homefix-navy">
            {booking.status}{isDemoCustomer ? " (demo)" : ""}
          </Text>
        </View>
      ) : (
        statusOrder.map((status, index) => {
          const reached = index <= currentStatusIndex;
          return (
            <View key={status} className="min-h-[42px] flex-row items-center gap-3">
              <View
                className={`h-3.5 w-3.5 rounded-full border-2 ${
                  reached
                    ? "border-homefix-primary bg-homefix-primary"
                    : "border-homefix-border bg-homefix-surface"
                }`}
              />
              <Text
                className={`text-sm ${
                  reached
                    ? "font-bold text-homefix-navy"
                    : "text-homefix-muted"
                }`}
              >
                {status}
              </Text>
            </View>
          );
        })
      )}

      {isRealCustomer ? (
        <View className="mt-5 gap-4">
          {booking.status === "Completed" ? (
            <View className="rounded-homefix-lg border border-homefix-border bg-homefix-surface p-4">
              <Text className="mb-2 text-lg font-extrabold text-homefix-navy">
                Rate this service
              </Text>
              {reviewLoading ? (
                <Text className="text-sm text-homefix-muted">
                  Checking for your review…
                </Text>
              ) : currentReviewLookup?.error ? (
                <View className="gap-2">
                  <Text className="text-sm text-homefix-error">
                    {currentReviewLookup.error}
                  </Text>
                  <PrimaryButton
                    title="Retry"
                    variant="outline"
                    onPress={() => {
                      setReviewLookup(null);
                      setReviewReloadSequence((sequence) => sequence + 1);
                    }}
                  />
                </View>
              ) : currentReviewLookup?.review ? (
                <View>
                  <Text className="mb-2 text-sm font-bold text-homefix-primary">
                    Your review was submitted.
                  </Text>
                  <Text className="mb-1 text-homefix-primary">
                    {"★".repeat(currentReviewLookup.review.rating)}
                    {"☆".repeat(5 - currentReviewLookup.review.rating)}
                  </Text>
                  <Text className="text-sm leading-5 text-homefix-navy">
                    {currentReviewLookup.review.comment}
                  </Text>
                </View>
              ) : (
                <>
                  <View className="mb-3 flex-row gap-2">
                    {[1, 2, 3, 4, 5].map((value) => (
                      <Pressable
                        key={value}
                        accessibilityRole="button"
                        accessibilityLabel={`${value} star${value === 1 ? "" : "s"}`}
                        accessibilityState={{ selected: rating === value }}
                        onPress={() => setRating(value)}
                      >
                        <Text className={`text-2xl ${value <= rating ? "text-homefix-primary" : "text-homefix-muted"}`}>★</Text>
                      </Pressable>
                    ))}
                  </View>
                  <TextArea label="Review" placeholder="Share your experience" value={reviewComment} onChangeText={setReviewComment} />
                  <PrimaryButton title="Submit review" onPress={() => void submitReview()} loading={feedbackSaving} />
                </>
              )}
            </View>
          ) : null}
          <View className="rounded-homefix-lg border border-homefix-border bg-homefix-surface p-4">
            <Text className="mb-2 text-lg font-extrabold text-homefix-navy">Report a concern</Text>
            {complaintSubmitted ? (
              <Text className="text-sm text-homefix-primary">Your complaint was submitted to HomeFix support.</Text>
            ) : (
              <>
                <TextArea label="Complaint details" placeholder="Describe the issue (at least 8 characters)" value={complaintReason} onChangeText={setComplaintReason} />
                <PrimaryButton title="Submit complaint" variant="outline" onPress={() => void submitComplaint()} loading={feedbackSaving} />
              </>
            )}
            {complaintStatus && !complaintSubmitted ? (
              <Text className="mt-2 text-xs text-homefix-muted">
                Complaint status: {complaintStatus.replace("_", " ")}
              </Text>
            ) : null}
          </View>
        </View>
      ) : null}
      {confirmCancel ? (
        <View className="my-4 gap-2 rounded-homefix-md border border-homefix-border bg-homefix-surface p-3">
          <Text className="text-base font-bold text-homefix-navy">
            {isDemoCustomer ? "Cancel this demo request?" : "Cancel this booking?"}
          </Text>
          <Text className="text-sm leading-[21px] text-homefix-navy">
            {isDemoCustomer
              ? "The status will change locally. No professional will be notified."
              : "The provider will see the cancellation in their booking queue."}
          </Text>
          <View className="flex-row gap-2">
            <View className="flex-1">
              <PrimaryButton
                title="Keep request"
                variant="outline"
                onPress={() => setConfirmCancel(false)}
                disabled={isCancelling}
              />
            </View>
            <View className="flex-1">
              <PrimaryButton
                title="Confirm cancel"
                onPress={() => void cancelBooking()}
                loading={isCancelling}
              />
            </View>
          </View>
        </View>
      ) : null}
      {actionError ? (
        <Text className="mb-3 text-xs text-homefix-error">{actionError}</Text>
      ) : null}
      <View className="mt-4 gap-2">
        {isRealCustomer ? (
          <PrimaryButton
            title="Message professional"
            variant="outline"
            onPress={async () => {
              try {
                const conversationId = await getOrCreateConversation(
                  booking.providerId,
                  booking.id,
                );
                setActionError("");
                router.push({
                  pathname: "/(customer)/messages/[conversationId]",
                  params: { conversationId },
                });
              } catch (error) {
                setActionError(
                  error instanceof Error
                    ? error.message
                    : "The conversation could not be opened.",
                );
              }
            }}
          />
        ) : provider ? (
          <PrimaryButton
            title="Message professional (demo)"
            variant="outline"
            onPress={async () => {
              try {
                const conversationId = await getOrCreateConversation(
                  provider.id,
                  booking.id,
                );
                setActionError("");
                router.push({
                  pathname: "/(customer)/messages/[conversationId]",
                  params: { conversationId },
                });
              } catch {
                setActionError(
                  "The local conversation could not be saved. Please try again.",
                );
              }
            }}
          />
        ) : null}
        {(booking.status === "Pending" || booking.status === "Accepted") &&
        !confirmCancel ? (
          <Pressable
            accessibilityRole="button"
            onPress={() => setConfirmCancel(true)}
            className="min-h-12 items-center justify-center"
          >
            <Text className="text-sm font-bold text-homefix-error">Cancel request</Text>
          </Pressable>
        ) : null}
      </View>
    </CustomerScreen>
  );
}

function Detail({ label, value }: { label: string; value: string }) {
  return (
    <View className="mb-3 gap-1">
      <Text className="text-xs text-homefix-muted">{label}</Text>
      <Text className="text-sm leading-[21px] text-homefix-navy">{value}</Text>
    </View>
  );
}
