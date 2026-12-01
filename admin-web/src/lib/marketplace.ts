import { supabase } from "./supabase";

export type ServiceCategory = {
  id: string;
  name: string;
  description: string;
  icon: string;
  is_active: boolean;
};

export type ProviderReview = {
  id: string;
  customer_id: string;
  provider_id: string;
  booking_id: string;
  rating: number;
  comment: string;
  is_visible: boolean;
  created_at: string;
  customer_name: string;
  provider_name: string;
  provider_business_name: string | null;
};

export type CustomerComplaint = {
  id: string;
  customer_id: string;
  provider_id: string;
  booking_id: string;
  reason: string;
  status: "pending" | "under_review" | "resolved";
  admin_notes: string;
  created_at: string;
  customer_name: string;
  provider_name: string;
  provider_business_name: string | null;
};

export type MarketplaceAnalytics = {
  customer_count: number;
  provider_count: number;
  published_provider_count: number;
  booking_count: number;
  completed_booking_count: number;
  active_booking_count: number;
  booking_status_counts: Record<string, number>;
  visible_review_count: number;
  average_visible_rating: number | null;
  complaint_status_counts: Record<string, number>;
};

export type AdminMarketplaceSettings = {
  bookings_enabled: boolean;
  notifications_enabled: boolean;
  updated_at: string;
};

export async function loadAdminMarketplaceSettings(): Promise<AdminMarketplaceSettings> {
  const { data, error } = await supabase.rpc("get_admin_marketplace_settings");
  if (error) throw new Error(`Marketplace settings could not be loaded. ${error.message}`);
  const row =
    data && typeof data === "object" && !Array.isArray(data)
      ? (data as Record<string, unknown>)
      : null;
  if (
    !row ||
    typeof row.bookings_enabled !== "boolean" ||
    typeof row.notifications_enabled !== "boolean" ||
    typeof row.updated_at !== "string"
  ) {
    throw new Error("Supabase returned invalid marketplace settings.");
  }
  return {
    bookings_enabled: row.bookings_enabled,
    notifications_enabled: row.notifications_enabled,
    updated_at: row.updated_at,
  };
}

export async function updateAdminMarketplaceSettings(
  settings: Omit<AdminMarketplaceSettings, "updated_at">,
): Promise<void> {
  const { error } = await supabase.rpc("admin_update_marketplace_settings", {
    p_bookings_enabled: settings.bookings_enabled,
    p_notifications_enabled: settings.notifications_enabled,
  });
  if (error) throw new Error(`Marketplace settings could not be saved. ${error.message}`);
}

export async function listServiceCategories() {
  const { data, error } = await supabase
    .from("service_categories")
    .select("id,name,description,icon,is_active")
    .order("name");
  if (error) throw error;
  return (data ?? []) as ServiceCategory[];
}

export async function saveServiceCategory(
  category: Pick<ServiceCategory, "id" | "name" | "description" | "icon">,
) {
  const { error } = await supabase.rpc("admin_save_service_category", {
    p_category_id: category.id,
    p_name: category.name,
    p_description: category.description,
    p_icon: category.icon,
  });
  if (error) throw error;
}

export async function setServiceCategoryActive(
  categoryId: string,
  isActive: boolean,
) {
  const { error } = await supabase.rpc("admin_set_service_category_active", {
    p_category_id: categoryId,
    p_is_active: isActive,
  });
  if (error) throw error;
}

export async function listProviderReviews() {
  const { data, error } = await supabase
    .from("provider_reviews")
    .select("id,customer_id,provider_id,booking_id,rating,comment,is_visible,created_at")
    .order("created_at", { ascending: false });
  if (error) throw error;
  return addFeedbackParticipantNames((data ?? []) as Omit<
    ProviderReview,
    "customer_name" | "provider_name" | "provider_business_name"
  >[]);
}

export async function setProviderReviewVisibility(
  reviewId: string,
  isVisible: boolean,
) {
  const { error } = await supabase.rpc("admin_set_provider_review_visibility", {
    p_review_id: reviewId,
    p_is_visible: isVisible,
  });
  if (error) throw error;
}

export async function listCustomerComplaints() {
  const { data, error } = await supabase
    .from("customer_complaints")
    .select("id,customer_id,provider_id,booking_id,reason,status,admin_notes,created_at")
    .order("created_at", { ascending: false });
  if (error) throw error;
  return addFeedbackParticipantNames((data ?? []) as Omit<
    CustomerComplaint,
    "customer_name" | "provider_name" | "provider_business_name"
  >[]);
}

async function addFeedbackParticipantNames<
  T extends { customer_id: string; provider_id: string },
>(rows: T[]): Promise<
  (T & {
    customer_name: string;
    provider_name: string;
    provider_business_name: string | null;
  })[]
> {
  const customerIds = [...new Set(rows.map((row) => row.customer_id))];
  const providerIds = [...new Set(rows.map((row) => row.provider_id))];
  const customers = new Map<string, string>();
  const providers = new Map<string, { name: string; businessName: string | null }>();

  if (customerIds.length) {
    const { data, error } = await supabase
      .from("profiles")
      .select("id,full_name")
      .in("id", customerIds);
    if (error) throw error;
    for (const row of data ?? []) {
      customers.set(row.id, row.full_name?.trim() || "Customer profile unavailable");
    }
  }

  if (providerIds.length) {
    const { data, error } = await supabase
      .from("provider_profiles")
      .select("user_id,full_name,business_name")
      .in("user_id", providerIds);
    if (error) throw error;
    for (const row of data ?? []) {
      providers.set(row.user_id, {
        name: row.full_name?.trim() || "Provider profile unavailable",
        businessName: row.business_name,
      });
    }
  }

  return rows.map((row) => {
    const provider = providers.get(row.provider_id);
    return {
      ...row,
      customer_name: customers.get(row.customer_id) || "Customer profile unavailable",
      provider_name: provider?.name || "Provider profile unavailable",
      provider_business_name: provider?.businessName ?? null,
    };
  });
}

export async function updateCustomerComplaint(
  complaintId: string,
  status: CustomerComplaint["status"],
  adminNotes: string,
) {
  const { error } = await supabase.rpc("admin_update_customer_complaint", {
    p_complaint_id: complaintId,
    p_status: status,
    p_admin_notes: adminNotes,
  });
  if (error) throw error;
}

export async function getMarketplaceAnalytics(from?: string, to?: string) {
  const { data, error } = await supabase.rpc("get_admin_marketplace_analytics", {
    p_from: from || null,
    p_to: to || null,
  });
  if (error) throw error;
  if (!data || typeof data !== "object") {
    throw new Error("Supabase returned invalid marketplace analytics.");
  }
  return data as MarketplaceAnalytics;
}
