import type { Booking, BookingStatus } from "../../types/customer";
import type { ProviderJob, ProviderJobStatus } from "../../types/provider";

export type DatabaseBookingStatus =
  | "pending"
  | "accepted"
  | "rejected"
  | "in_progress"
  | "completed"
  | "cancelled";

export type BookingRow = {
  id: string;
  customer_id: string;
  provider_id: string;
  category_id: string;
  description: string;
  instructions: string | null;
  service_address: string;
  preferred_date: string;
  preferred_time: string;
  status: string;
  created_at: string;
  updated_at: string;
  provider_service_id?: string | null;
  quoted_price_amount?: number | string | null;
  quoted_currency?: string | null;
  customer_name?: string | null;
  customer_phone?: string | null;
};

const databaseToAppStatus: Record<DatabaseBookingStatus, BookingStatus> = {
  pending: "Pending",
  accepted: "Accepted",
  rejected: "Rejected",
  in_progress: "In Progress",
  completed: "Completed",
  cancelled: "Cancelled",
};

const databaseToProviderStatus: Partial<
  Record<DatabaseBookingStatus, ProviderJobStatus>
> = {
  pending: "New request",
  accepted: "Accepted",
  rejected: "Rejected",
  in_progress: "In Progress",
  completed: "Completed",
  cancelled: "Cancelled",
};

export function isDatabaseBookingStatus(
  status: string,
): status is DatabaseBookingStatus {
  return Object.prototype.hasOwnProperty.call(databaseToAppStatus, status);
}

export function toAppBookingStatus(status: string): BookingStatus {
  if (!isDatabaseBookingStatus(status)) {
    throw new Error(`Unsupported booking status returned by Supabase: ${status}`);
  }
  return databaseToAppStatus[status];
}

export function toProviderJobStatus(
  status: string,
): ProviderJobStatus | null {
  if (!isDatabaseBookingStatus(status)) {
    throw new Error(`Unsupported booking status returned by Supabase: ${status}`);
  }
  return databaseToProviderStatus[status] ?? null;
}

export function mapBookingRow(row: BookingRow): Booking {
  return {
    id: row.id,
    reference: `HF-${row.id.slice(0, 8).toUpperCase()}`,
    providerId: row.provider_id,
    serviceId: row.provider_service_id ?? null,
    quotedPriceAmount:
      row.quoted_price_amount === null || row.quoted_price_amount === undefined
        ? null
        : Number(row.quoted_price_amount),
    quotedCurrency: row.quoted_currency ?? null,
    categoryId: row.category_id,
    description: row.description,
    serviceAddress: row.service_address,
    preferredDate: row.preferred_date,
    preferredTime: formatBookingTime(row.preferred_time),
    instructions: row.instructions ?? "",
    status: toAppBookingStatus(row.status),
    createdAt: row.created_at,
  };
}

export function mapProviderBookingRow(row: BookingRow): ProviderJob | null {
  const status = toProviderJobStatus(row.status);
  if (!status) return null;

  return {
    id: row.id,
    reference: `HF-${row.id.slice(0, 8).toUpperCase()}`,
    customerName: row.customer_name?.trim() || "Customer",
    customerPhone: row.customer_phone ?? "",
    customerEmail: "",
    quotedPriceAmount:
      row.quoted_price_amount === null || row.quoted_price_amount === undefined
        ? null
        : Number(row.quoted_price_amount),
    quotedCurrency: row.quoted_currency ?? null,
    categoryId: row.category_id,
    description: row.description,
    serviceAddress: row.service_address,
    preferredDate: row.preferred_date,
    preferredTime: formatBookingTime(row.preferred_time),
    instructions: row.instructions ?? "",
    status,
    createdAt: row.created_at,
  };
}

export function formatBookingTime(value: string): string {
  const match = /^(\d{2}):(\d{2})(?::\d{2}(?:\.\d+)?)?$/.exec(value);
  if (!match) return value;
  const hour = Number(match[1]);
  const minute = Number(match[2]);
  if (hour > 23 || minute > 59) return value;
  const date = new Date(Date.UTC(1970, 0, 1, hour, minute));
  return new Intl.DateTimeFormat("en-US", {
    hour: "2-digit",
    minute: "2-digit",
    hour12: true,
    timeZone: "UTC",
  }).format(date);
}

export function formatBookingCategoryId(value: string): string {
  return value
    .split(/[-_]/)
    .filter(Boolean)
    .map((part) => part.charAt(0).toLocaleUpperCase() + part.slice(1))
    .join(" ");
}

export function toDatabaseTime(value: string): string | null {
  const twelveHour = /^(\d{1,2}):(\d{2})\s*(AM|PM)$/i.exec(value.trim());
  if (twelveHour) {
    const hour = Number(twelveHour[1]);
    const minute = Number(twelveHour[2]);
    if (hour < 1 || hour > 12 || minute > 59) return null;
    const hour24 = (hour % 12) + (twelveHour[3].toUpperCase() === "PM" ? 12 : 0);
    return `${String(hour24).padStart(2, "0")}:${String(minute).padStart(2, "0")}:00`;
  }

  const twentyFourHour = /^([01]\d|2[0-3]):([0-5]\d)(?::([0-5]\d))?$/.exec(
    value.trim(),
  );
  if (!twentyFourHour) return null;
  return `${twentyFourHour[1]}:${twentyFourHour[2]}:${twentyFourHour[3] ?? "00"}`;
}

export function isValidBookingDate(value: string, today = new Date()): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const parsed = new Date(`${value}T00:00:00Z`);
  if (
    Number.isNaN(parsed.getTime()) ||
    parsed.toISOString().slice(0, 10) !== value
  ) {
    return false;
  }
  return value >= today.toISOString().slice(0, 10);
}

export function createBookingRequestId(): string {
  return "xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx".replace(/[xy]/g, (token) => {
    const random = Math.floor(Math.random() * 16);
    return (token === "x" ? random : (random & 0x3) | 0x8).toString(16);
  });
}

export function bookingStatusToDatabase(
  status: BookingStatus | ProviderJobStatus,
): DatabaseBookingStatus {
  switch (status) {
    case "Pending":
    case "New request":
      return "pending";
    case "Accepted":
      return "accepted";
    case "Rejected":
      return "rejected";
    case "In Progress":
      return "in_progress";
    case "Completed":
      return "completed";
    case "Cancelled":
      return "cancelled";
    default:
      throw new Error("Unsupported booking status supplied by the app.");
  }
}
