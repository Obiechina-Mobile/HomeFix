import { supabase } from "./supabase";

export type AdminBookingStatus =
  | "pending"
  | "accepted"
  | "rejected"
  | "in_progress"
  | "completed"
  | "cancelled";

export type AdminBooking = {
  id: string;
  customerId: string;
  customerName: string;
  customerPhone: string;
  providerId: string;
  providerName: string;
  providerBusinessName: string;
  categoryId: string;
  categoryName: string;
  serviceName: string;
  quotedPriceAmount: number | null;
  quotedCurrency: string | null;
  description: string;
  instructions: string;
  serviceAddress: string;
  preferredDate: string;
  preferredTime: string;
  status: AdminBookingStatus;
  createdAt: string;
  updatedAt: string;
};

type BookingRow = {
  id: string;
  customer_id: string;
  provider_id: string;
  category_id: string;
  provider_service_id: string | null;
  quoted_price_amount: number | string | null;
  quoted_currency: string | null;
  description: string;
  instructions: string | null;
  service_address: string;
  preferred_date: string;
  preferred_time: string;
  status: string;
  created_at: string;
  updated_at: string;
};

type CustomerRow = {
  id: string;
  full_name: string | null;
  phone: string | null;
};

type ProviderRow = {
  user_id: string;
  full_name: string | null;
  business_name: string | null;
};

type CategoryRow = { id: string; name: string };
type ServiceRow = {
  id: string;
  description: string;
  price_amount: number | string;
  currency: string;
};

const bookingColumns =
  "id,customer_id,provider_id,provider_service_id,quoted_price_amount,quoted_currency,category_id,description,instructions,service_address,preferred_date,preferred_time,status,created_at,updated_at";
const lookupBatchSize = 100;
const bookingPageSize = 500;

export const bookingStatusTransitions: Record<
  AdminBookingStatus,
  readonly AdminBookingStatus[]
> = {
  pending: ["accepted", "rejected", "cancelled"],
  accepted: ["in_progress", "cancelled"],
  rejected: [],
  in_progress: ["completed", "cancelled"],
  completed: [],
  cancelled: [],
};

function isAdminBookingStatus(value: string): value is AdminBookingStatus {
  return (
    value === "pending" ||
    value === "accepted" ||
    value === "rejected" ||
    value === "in_progress" ||
    value === "completed" ||
    value === "cancelled"
  );
}

function assertBookingStatus(value: string): AdminBookingStatus {
  if (!isAdminBookingStatus(value)) {
    throw new Error(`Supabase returned an unsupported booking status: ${value}`);
  }
  return value;
}

function throwQueryError(prefix: string, error: { message: string }): never {
  throw new Error(`${prefix} ${error.message}`);
}

async function loadRelatedProfiles(rows: BookingRow[]) {
  const customerIds = [...new Set(rows.map((row) => row.customer_id))];
  const providerIds = [...new Set(rows.map((row) => row.provider_id))];
  const categoryIds = [...new Set(rows.map((row) => row.category_id))];
  const serviceIds = [...new Set(rows.flatMap((row) => row.provider_service_id ? [row.provider_service_id] : []))];
  const customers = new Map<string, CustomerRow>();
  const providers = new Map<string, ProviderRow>();
  const categories = new Map<string, CategoryRow>();
  const services = new Map<string, ServiceRow>();

  for (let offset = 0; offset < customerIds.length; offset += lookupBatchSize) {
    const batch = customerIds.slice(offset, offset + lookupBatchSize);
    const { data, error } = await supabase
      .from("profiles")
      .select("id,full_name,phone")
      .in("id", batch);
    if (error) throwQueryError("Customer booking details could not be loaded.", error);
    for (const row of data ?? []) customers.set(row.id, row);
  }

  for (let offset = 0; offset < providerIds.length; offset += lookupBatchSize) {
    const batch = providerIds.slice(offset, offset + lookupBatchSize);
    const { data, error } = await supabase
      .from("provider_profiles")
      .select("user_id,full_name,business_name")
      .in("user_id", batch);
    if (error) throwQueryError("Provider booking details could not be loaded.", error);
    for (const row of data ?? []) providers.set(row.user_id, row);
  }

  if (categoryIds.length) {
    const { data, error } = await supabase
      .from("service_categories")
      .select("id,name")
      .in("id", categoryIds);
    if (error) throwQueryError("Booking service categories could not be loaded.", error);
    for (const row of data ?? []) categories.set(row.id, row);
  }

  for (let offset = 0; offset < serviceIds.length; offset += lookupBatchSize) {
    const batch = serviceIds.slice(offset, offset + lookupBatchSize);
    const { data, error } = await supabase
      .from("provider_services")
      .select("id,description,price_amount,currency")
      .in("id", batch);
    if (error) throwQueryError("Booking service details could not be loaded.", error);
    for (const row of data ?? []) services.set(row.id, row);
  }

  return { customers, providers, categories, services };
}

async function mapAdminBookings(rows: BookingRow[]): Promise<AdminBooking[]> {
  const { customers, providers, categories, services } = await loadRelatedProfiles(rows);
  return rows.map((row) => {
    const customer = customers.get(row.customer_id);
    const provider = providers.get(row.provider_id);
    const service = row.provider_service_id
      ? services.get(row.provider_service_id)
      : undefined;
    return {
      id: row.id,
      customerId: row.customer_id,
      customerName: customer?.full_name?.trim() || "Customer profile unavailable",
      customerPhone: customer?.phone ?? "",
      providerId: row.provider_id,
      providerName: provider?.full_name?.trim() || "Provider profile unavailable",
      providerBusinessName: provider?.business_name ?? "",
      categoryId: row.category_id,
      categoryName: categories.get(row.category_id)?.name ?? formatBookingCategory(row.category_id),
      serviceName: service?.description?.trim() || categories.get(row.category_id)?.name || formatBookingCategory(row.category_id),
      quotedPriceAmount:
        row.quoted_price_amount === null ? null : Number(row.quoted_price_amount),
      quotedCurrency: row.quoted_currency,
      description: row.description,
      instructions: row.instructions ?? "",
      serviceAddress: row.service_address,
      preferredDate: row.preferred_date,
      preferredTime: row.preferred_time,
      status: assertBookingStatus(row.status),
      createdAt: row.created_at,
      updatedAt: row.updated_at,
    };
  });
}

export async function loadAdminBookings(): Promise<AdminBooking[]> {
  const rows: BookingRow[] = [];
  for (let offset = 0; ; offset += bookingPageSize) {
    const { data, error } = await supabase
      .from("bookings")
      .select(bookingColumns)
      .order("created_at", { ascending: false })
      .range(offset, offset + bookingPageSize - 1);
    if (error) throwQueryError("Bookings could not be loaded.", error);
    const page = (data ?? []) as BookingRow[];
    rows.push(...page);
    if (page.length < bookingPageSize) break;
  }
  return mapAdminBookings(rows);
}

export async function loadAdminBooking(
  bookingId: string,
): Promise<AdminBooking | null> {
  const { data, error } = await supabase
    .from("bookings")
    .select(bookingColumns)
    .eq("id", bookingId)
    .maybeSingle();
  if (error) throwQueryError("Booking details could not be loaded.", error);
  if (!data) return null;
  const [booking] = await mapAdminBookings([data as BookingRow]);
  return booking;
}

export async function updateAdminBookingStatus(
  bookingId: string,
  status: AdminBookingStatus,
): Promise<void> {
  const { error } = await supabase.rpc("update_booking_status", {
    p_booking_id: bookingId,
    p_new_status: status,
  });
  if (error) throwQueryError("Booking status could not be updated.", error);
}

export function subscribeToAdminBookings(onChange: () => void) {
  return supabase
    .channel("admin-bookings")
    .on(
      "postgres_changes",
      { event: "*", schema: "public", table: "bookings" },
      onChange,
    );
}

export function formatBookingCategory(categoryId: string): string {
  return categoryId
    .split(/[-_]/)
    .filter(Boolean)
    .map((part) => part.charAt(0).toLocaleUpperCase() + part.slice(1))
    .join(" ");
}
