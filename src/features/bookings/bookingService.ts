import { supabase } from "../../lib/supabase";
import type { Booking, BookingStatus } from "../../types/customer";
import type { ProviderJob, ProviderJobStatus } from "../../types/provider";
import {
  bookingStatusToDatabase,
  mapBookingRow,
  mapProviderBookingRow,
  type BookingRow,
} from "./bookingDomain";
import { getFriendlyBackendError } from "../../utils/backend-error";

export type CustomerBookingDraft = Omit<
  Booking,
  | "id"
  | "reference"
  | "status"
  | "createdAt"
  | "quotedPriceAmount"
  | "quotedCurrency"
>;

export async function loadCustomerBookings(
  customerId: string,
): Promise<Booking[]> {
  const { data, error } = await supabase
    .from("bookings")
    .select(
      "id,customer_id,provider_id,provider_service_id,quoted_price_amount,quoted_currency,category_id,description,instructions,service_address,preferred_date,preferred_time,status,created_at,updated_at",
    )
    .eq("customer_id", customerId)
    .order("created_at", { ascending: false });
  if (error) {
    throw new Error(
      getFriendlyBackendError(
        error,
        "Your bookings could not be loaded.",
        "customer bookings query",
      ),
    );
  }
  return ((data ?? []) as BookingRow[]).map(mapBookingRow);
}

export async function createCustomerBooking(
  draft: CustomerBookingDraft,
  requestId: string,
): Promise<Booking> {
  if (!draft.serviceId) {
    throw new Error("Choose a priced service offered by the selected provider.");
  }
  const { data, error } = await supabase.rpc(
    "create_customer_booking_with_service",
    {
      p_provider_id: draft.providerId,
      p_provider_service_id: draft.serviceId,
      p_category_id: draft.categoryId,
      p_description: draft.description.trim(),
      p_instructions: draft.instructions.trim() || null,
      p_service_address: draft.serviceAddress.trim(),
      p_preferred_date: draft.preferredDate,
      p_preferred_time: draft.preferredTime,
      p_request_id: requestId,
    },
  );
  if (error) {
    throw new Error(
      getFriendlyBackendError(
        error,
        "Your booking could not be submitted.",
        "customer booking RPC",
      ),
    );
  }
  if (!data || typeof data !== "object") {
    throw new Error("Supabase did not return the created booking.");
  }
  return mapBookingRow(data as BookingRow);
}

export async function loadProviderBookings(): Promise<ProviderJob[]> {
  const { data, error } = await supabase.rpc(
    "get_provider_bookings_with_service",
  );
  if (error) {
    throw new Error(
      getFriendlyBackendError(
        error,
        "Provider booking requests could not be loaded.",
        "provider bookings RPC",
      ),
    );
  }
  if (!Array.isArray(data)) {
    throw new Error("Supabase returned an invalid provider booking list.");
  }
  return (data as BookingRow[])
    .map(mapProviderBookingRow)
    .filter((job): job is ProviderJob => job !== null);
}

export async function updateBookingStatus(
  bookingId: string,
  status: BookingStatus | ProviderJobStatus,
): Promise<Booking> {
  const { data, error } = await supabase.rpc("update_booking_status", {
    p_booking_id: bookingId,
    p_new_status: bookingStatusToDatabase(status),
  });
  if (error) {
    throw new Error(
      getFriendlyBackendError(
        error,
        "The booking status could not be updated.",
        "booking status RPC",
      ),
    );
  }
  if (!data || typeof data !== "object") {
    throw new Error("Supabase did not return the updated booking.");
  }
  return mapBookingRow(data as BookingRow);
}

