import { supabase } from "../../lib/supabase";
import type { ServiceCategory } from "../../types/customer";
import { getFriendlyBackendError } from "../../utils/backend-error";
export {
  collectProviderServicePriceDrafts,
  type ProviderServicePriceDraft,
} from "./providerServiceDomain";

export type ProviderServicePrice = {
  id: string;
  category_id: string;
  description: string;
  price_amount: number;
  currency: string;
};

export type ProviderReviewRecord = {
  id: string;
  rating: number;
  comment: string;
  created_at: string;
};

export type CustomerReviewRecord = {
  id: string;
  rating: number;
  comment: string;
};

export type CustomerComplaintSummary = {
  id: string;
  booking_id: string;
  reason: string;
  status: "pending" | "under_review" | "resolved";
  created_at: string;
  updated_at: string;
};

type ServiceCategoryRecord = {
  id: string;
  name: string;
  icon: string;
};

export async function loadServiceCategories(): Promise<ServiceCategory[]> {
  const { data, error } = await supabase
    .from("service_categories")
    .select("id,name,icon")
    .eq("is_active", true)
    .order("name");
  if (error) {
    throw new Error(
      getFriendlyBackendError(
        error,
        "Service categories could not be loaded.",
        "service categories query",
      ),
    );
  }
  return ((data ?? []) as ServiceCategoryRecord[]).map((category) => ({
    id: category.id,
    name: category.name,
    icon: category.icon,
  }));
}

export async function loadProviderServices(
  providerId: string,
): Promise<ProviderServicePrice[]> {
  const { data, error } = await supabase
    .from("provider_services")
    .select("id,category_id,description,price_amount,currency")
    .eq("provider_id", providerId)
    .order("category_id");
  if (error) {
    throw new Error(
      getFriendlyBackendError(error, "Provider services could not be loaded."),
    );
  }
  return (data ?? []) as ProviderServicePrice[];
}

export async function loadMyProviderServices(): Promise<ProviderServicePrice[]> {
  const { data, error } = await supabase.auth.getUser();
  if (error) {
    throw new Error(
      getFriendlyBackendError(error, "Provider reviews could not be loaded."),
    );
  }
  if (!data.user) throw new Error("Sign in as a provider to load service prices.");
  return loadProviderServices(data.user.id);
}

export async function loadProviderReviews(
  providerId: string,
): Promise<ProviderReviewRecord[]> {
  const { data, error } = await supabase
    .from("provider_reviews")
    .select("id,rating,comment,created_at")
    .eq("provider_id", providerId)
    .eq("is_visible", true)
    .order("created_at", { ascending: false });
  if (error) {
    throw new Error(
      getFriendlyBackendError(error, "Your saved review could not be loaded."),
    );
  }
  return (data ?? []) as ProviderReviewRecord[];
}

export async function loadMyCustomerReview(
  bookingId: string,
): Promise<CustomerReviewRecord | null> {
  const { data, error } = await supabase
    .from("provider_reviews")
    .select("id,rating,comment")
    .eq("booking_id", bookingId)
    .maybeSingle();
  if (error) throw error;
  return (data as CustomerReviewRecord | null) ?? null;
}

export async function saveMyProviderService(input: {
  categoryId: string;
  description: string;
  priceAmount: number;
  currency?: string;
}) {
  const { error } = await supabase.rpc("save_my_provider_service", {
    p_category_id: input.categoryId,
    p_description: input.description.trim(),
    p_price_amount: input.priceAmount,
    p_currency: input.currency ?? "NGN",
  });
  if (error) throw error;
}

export async function createCustomerReview(input: {
  bookingId: string;
  rating: number;
  comment: string;
}): Promise<string> {
  const { data, error } = await supabase.rpc("create_customer_provider_review", {
    p_booking_id: input.bookingId,
    p_rating: input.rating,
    p_comment: input.comment.trim(),
  });
  if (error) {
    if (error.code === "23505") {
      throw new Error("You have already reviewed this completed booking.");
    }
    throw new Error(
      getFriendlyBackendError(error, "The review could not be saved."),
    );
  }
  if (typeof data !== "string") {
    throw new Error("Supabase did not return the saved review ID.");
  }
  return data;
}

export async function createCustomerComplaint(input: {
  bookingId: string;
  reason: string;
}) {
  const { error } = await supabase.rpc("create_customer_complaint", {
    p_booking_id: input.bookingId,
    p_reason: input.reason.trim(),
  });
  if (error) {
    throw new Error(
      getFriendlyBackendError(error, "The report could not be submitted."),
    );
  }
}

export async function loadMyCustomerComplaints(): Promise<CustomerComplaintSummary[]> {
  const { data, error } = await supabase.rpc("get_my_customer_complaints");
  if (error) {
    throw new Error(
      getFriendlyBackendError(error, "Your reports could not be loaded."),
    );
  }
  if (!Array.isArray(data)) {
    throw new Error("Supabase returned an invalid complaint list.");
  }
  return data as CustomerComplaintSummary[];
}
