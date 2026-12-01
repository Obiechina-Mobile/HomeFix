import { supabase } from "./supabase";

export type AdminOverviewStats = {
  customer_count: number;
  provider_count: number;
  published_provider_count: number;
  pending_verification_count: number;
  approved_verification_count: number;
  rejected_verification_count: number;
  booking_count: number;
  active_booking_count: number;
  booking_status_counts: Record<string, number>;
  conversation_count: number;
  unread_notification_count: number;
  visible_review_count: number;
  average_visible_rating: number | null;
  complaint_status_counts: Record<string, number>;
};

export async function loadAdminOverviewStats(): Promise<AdminOverviewStats> {
  const { data, error } = await supabase.rpc("get_admin_dashboard_metrics");
  if (error) {
    throw new Error(`Dashboard statistics could not be loaded. ${error.message}`);
  }
  if (!data || typeof data !== "object" || Array.isArray(data)) {
    throw new Error("Dashboard statistics returned an invalid response.");
  }
  const row = data as Record<string, unknown>;
  const averageRating = row.average_visible_rating;
  const bookingStatusCounts = row.booking_status_counts;
  const complaintStatusCounts = row.complaint_status_counts;
  if (
    (averageRating !== null &&
      (typeof averageRating !== "number" ||
        !Number.isFinite(averageRating) ||
        averageRating < 1 ||
        averageRating > 5)) ||
    !isCountMap(bookingStatusCounts) ||
    !isCountMap(complaintStatusCounts)
  ) {
    throw new Error("Dashboard statistics returned an invalid response.");
  }
  return {
    customer_count: readCount(row.customer_count, "customer_count"),
    provider_count: readCount(row.provider_count, "provider_count"),
    published_provider_count: readCount(
      row.published_provider_count,
      "published_provider_count",
    ),
    pending_verification_count: readCount(
      row.pending_verification_count,
      "pending_verification_count",
    ),
    approved_verification_count: readCount(
      row.approved_verification_count,
      "approved_verification_count",
    ),
    rejected_verification_count: readCount(
      row.rejected_verification_count,
      "rejected_verification_count",
    ),
    booking_count: readCount(row.booking_count, "booking_count"),
    active_booking_count: readCount(
      row.active_booking_count,
      "active_booking_count",
    ),
    booking_status_counts: bookingStatusCounts,
    conversation_count: readCount(row.conversation_count, "conversation_count"),
    unread_notification_count: readCount(
      row.unread_notification_count,
      "unread_notification_count",
    ),
    visible_review_count: readCount(
      row.visible_review_count,
      "visible_review_count",
    ),
    average_visible_rating: averageRating,
    complaint_status_counts: complaintStatusCounts,
  };
}

function readCount(value: unknown, field: string): number {
  if (
    typeof value !== "number" ||
    !Number.isSafeInteger(value) ||
    value < 0
  ) {
    throw new Error(`Dashboard statistics returned an invalid ${field}.`);
  }
  return value;
}

function isCountMap(value: unknown): value is Record<string, number> {
  return (
    value !== null &&
    typeof value === "object" &&
    !Array.isArray(value) &&
    Object.values(value).every(
      (count) =>
        typeof count === "number" &&
        Number.isSafeInteger(count) &&
        count >= 0,
    )
  );
}

export function subscribeToAdminOverview(onChange: () => void) {
  return supabase
    .channel("admin-overview")
    .on(
      "postgres_changes",
      { event: "*", schema: "public", table: "bookings" },
      onChange,
    )
    .on(
      "postgres_changes",
      { event: "*", schema: "public", table: "user_roles" },
      onChange,
    )
    .on(
      "postgres_changes",
      { event: "*", schema: "public", table: "profiles" },
      onChange,
    )
    .on(
      "postgres_changes",
      { event: "*", schema: "public", table: "notifications" },
      onChange,
    )
    .on(
      "postgres_changes",
      { event: "*", schema: "public", table: "provider_profiles" },
      onChange,
    )
    .on(
      "postgres_changes",
      { event: "*", schema: "public", table: "provider_verification_requests" },
      onChange,
    )
    .on(
      "postgres_changes",
      { event: "*", schema: "public", table: "conversations" },
      onChange,
    )
    .on(
      "postgres_changes",
      { event: "*", schema: "public", table: "provider_reviews" },
      onChange,
    )
    .on(
      "postgres_changes",
      { event: "*", schema: "public", table: "customer_complaints" },
      onChange,
    )
    .subscribe();
}

export type AdminConversation = {
  id: string;
  customer_id: string;
  provider_id: string;
  booking_id: string | null;
  created_at: string;
  last_message_at: string;
  admin_status: "open" | "resolved";
  customer_name: string;
  provider_name: string;
  provider_business_name: string | null;
};

export async function loadAdminConversations(): Promise<AdminConversation[]> {
  const { data, error } = await supabase
    .from("conversations")
    .select("id,customer_id,provider_id,booking_id,created_at,last_message_at,admin_status")
    .order("last_message_at", { ascending: false })
    .limit(100);
  if (error) {
    throw new Error(`Conversation metadata could not be loaded. ${error.message}`);
  }
  const rows = (data ?? []) as Pick<
    AdminConversation,
    | "id"
    | "customer_id"
    | "provider_id"
    | "booking_id"
    | "created_at"
    | "last_message_at"
    | "admin_status"
  >[];
  const customerIds = [...new Set(rows.map((row) => row.customer_id))];
  const providerIds = [...new Set(rows.map((row) => row.provider_id))];
  const [customersResult, providersResult] = await Promise.all([
    customerIds.length
      ? supabase.from("profiles").select("id,full_name").in("id", customerIds)
      : Promise.resolve({ data: [], error: null }),
    providerIds.length
      ? supabase
          .from("provider_profiles")
          .select("user_id,full_name,business_name")
          .in("user_id", providerIds)
      : Promise.resolve({ data: [], error: null }),
  ]);
  if (customersResult.error) {
    throw new Error(`Conversation customer names could not be loaded. ${customersResult.error.message}`);
  }
  if (providersResult.error) {
    throw new Error(`Conversation provider names could not be loaded. ${providersResult.error.message}`);
  }

  const customers = new Map(
    (customersResult.data ?? []).map((row) => [
      row.id,
      row.full_name?.trim() || "Customer profile unavailable",
    ]),
  );
  const providers = new Map(
    (providersResult.data ?? []).map((row) => [
      row.user_id,
      {
        name: row.full_name?.trim() || "Provider profile unavailable",
        businessName: row.business_name,
      },
    ]),
  );

  return rows.map((row) => {
    const provider = providers.get(row.provider_id);
    return {
      ...row,
      admin_status: row.admin_status,
      customer_name: customers.get(row.customer_id) || "Customer profile unavailable",
      provider_name: provider?.name || "Provider profile unavailable",
      provider_business_name: provider?.businessName ?? null,
    };
  });
}

export async function setAdminConversationStatus(
  conversationId: string,
  status: "open" | "resolved",
): Promise<void> {
  const { error } = await supabase.rpc("admin_set_conversation_status", {
    p_conversation_id: conversationId,
    p_status: status,
  });
  if (error) {
    throw new Error(`Conversation status could not be updated. ${error.message}`);
  }
}

export function subscribeToAdminConversations(onChange: () => void) {
  return supabase
    .channel("admin-conversations")
    .on(
      "postgres_changes",
      { event: "*", schema: "public", table: "conversations" },
      onChange,
    )
    .subscribe();
}
