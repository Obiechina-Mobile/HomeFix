import {
  ArrowLeft,
  CalendarDays,
  Check,
  Clock3,
  MapPin,
  UserRound,
  Wrench,
  X,
} from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import { Link, useParams } from "react-router-dom";
import { BookingStatusBadge } from "../../components/BookingStatusBadge";
import { EmptyState } from "../../components/EmptyState";
import { PageTitle } from "../../components/PageTitle";
import {
  bookingStatusTransitions,
  loadAdminBooking,
  subscribeToAdminBookings,
  updateAdminBookingStatus,
  type AdminBooking,
  type AdminBookingStatus,
} from "../../lib/bookings";
import { supabase } from "../../lib/supabase";

type Feedback = { type: "success" | "error"; message: string };

function formatDate(value: string) {
  const date = new Date(`${value}T00:00:00Z`);
  return Number.isNaN(date.getTime())
    ? "Date unavailable"
    : new Intl.DateTimeFormat("en-GB", {
        dateStyle: "long",
        timeZone: "UTC",
      }).format(date);
}

function formatTime(value: string) {
  const match = /^(\d{2}):(\d{2})/.exec(value);
  if (!match) return value;
  const date = new Date(Date.UTC(1970, 0, 1, Number(match[1]), Number(match[2])));
  return new Intl.DateTimeFormat("en-GB", {
    hour: "2-digit",
    minute: "2-digit",
    hour12: true,
    timeZone: "UTC",
  }).format(date);
}

function statusLabel(status: AdminBookingStatus) {
  return status.replace("_", " ");
}

export function BookingDetailsPage() {
  const { bookingId } = useParams();
  const [booking, setBooking] = useState<AdminBooking | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [loadError, setLoadError] = useState("");
  const [refreshAttempt, setRefreshAttempt] = useState(0);
  const [selectedStatus, setSelectedStatus] =
    useState<AdminBookingStatus | "">("");
  const [pendingStatus, setPendingStatus] =
    useState<AdminBookingStatus | null>(null);
  const [isSaving, setIsSaving] = useState(false);
  const [feedback, setFeedback] = useState<Feedback | null>(null);
  const availableStatuses = useMemo(
    () => (booking ? bookingStatusTransitions[booking.status] : []),
    [booking],
  );

  useEffect(() => {
    let active = true;
    setBooking(null);
    setIsLoading(true);
    setLoadError("");
    if (!bookingId) {
      setLoadError("A booking ID was not provided.");
      setIsLoading(false);
      return () => {
        active = false;
      };
    }

    void loadAdminBooking(bookingId)
      .then((result) => {
        if (active) {
          setBooking(result);
          setSelectedStatus("");
        }
      })
      .catch((error: unknown) => {
        if (active) {
          setLoadError(
            error instanceof Error
              ? error.message
              : "Booking details could not be loaded.",
          );
        }
      })
      .finally(() => {
        if (active) setIsLoading(false);
      });

    return () => {
      active = false;
    };
  }, [bookingId, refreshAttempt]);

  useEffect(() => {
    const channel = subscribeToAdminBookings(() => {
      setRefreshAttempt((attempt) => attempt + 1);
    });
    channel.subscribe();
    return () => {
      void supabase.removeChannel(channel);
    };
  }, []);

  async function saveStatus() {
    if (!booking || !pendingStatus || isSaving) return;
    setIsSaving(true);
    setFeedback(null);
    try {
      await updateAdminBookingStatus(booking.id, pendingStatus);
      setFeedback({
        type: "success",
        message: `Booking status updated to ${statusLabel(pendingStatus)}.`,
      });
      setPendingStatus(null);
      setSelectedStatus("");
      setRefreshAttempt((attempt) => attempt + 1);
    } catch (error: unknown) {
      setFeedback({
        type: "error",
        message:
          error instanceof Error
            ? error.message
            : "Booking status could not be updated.",
      });
      setPendingStatus(null);
    } finally {
      setIsSaving(false);
    }
  }

  if (isLoading) {
    return (
      <div role="status" className="rounded-2xl border border-slate-200 bg-white px-5 py-12 text-center text-sm text-slate-500">
        Loading booking…
      </div>
    );
  }

  if (loadError || !booking) {
    return (
      <section className="rounded-2xl border border-slate-200/80 bg-white">
        <EmptyState
          icon={CalendarDays}
          title={loadError ? "Unable to load booking" : "Booking not found"}
          description={loadError || "This booking is not available in the admin view."}
          action={
            <div className="flex flex-wrap justify-center gap-2">
              <button
                type="button"
                onClick={() => setRefreshAttempt((attempt) => attempt + 1)}
                className="rounded-lg border border-slate-200 px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
              >
                Retry
              </button>
              <Link
                to="/admin/bookings"
                className="inline-flex items-center gap-2 rounded-lg bg-blue-600 px-3 py-2 text-xs font-semibold text-white hover:bg-blue-700"
              >
                <ArrowLeft size={14} />
                Back to bookings
              </Link>
            </div>
          }
        />
      </section>
    );
  }

  return (
    <div className="space-y-6">
      <PageTitle
        section="Bookings / Details"
        title={`Booking ${booking.id.slice(0, 8).toUpperCase()}`}
        description={booking.categoryName}
        action={
          <Link
            to="/admin/bookings"
            className="inline-flex h-10 items-center justify-center gap-2 rounded-lg border border-slate-200 bg-white px-3 text-xs font-semibold text-slate-700 transition hover:bg-slate-50"
          >
            <ArrowLeft size={15} />
            All bookings
          </Link>
        }
      />

      {feedback ? (
        <div
          role={feedback.type === "error" ? "alert" : "status"}
          className={`rounded-xl border px-4 py-3 text-xs leading-5 ${
            feedback.type === "success"
              ? "border-emerald-200 bg-emerald-50 text-emerald-900"
              : "border-rose-200 bg-rose-50 text-rose-900"
          }`}
        >
          {feedback.message}
        </div>
      ) : null}

      <div className="grid gap-5 xl:grid-cols-[1.2fr_0.8fr]">
        <div className="space-y-5">
          <section className="rounded-2xl border border-slate-200/80 bg-white p-5 shadow-[0_2px_8px_rgba(15,35,65,0.03)] sm:p-6">
            <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-start">
              <div>
                <p className="font-mono text-[10px] font-semibold uppercase tracking-wide text-slate-400">
                  Booking ID
                </p>
                <h2 className="mt-1 break-all font-mono text-sm font-semibold text-slate-900">
                  {booking.id}
                </h2>
                <p className="mt-2 text-xs text-slate-500">
                  Created {new Date(booking.createdAt).toLocaleString("en-GB")}
                </p>
              </div>
              <BookingStatusBadge status={booking.status} />
            </div>

            <dl className="mt-5 grid gap-4 border-t border-slate-100 pt-5 sm:grid-cols-2">
              <Detail label="Service category" value={booking.categoryName} />
              <Detail label="Service" value={booking.serviceName} />
              {booking.quotedPriceAmount !== null ? (
                <Detail
                  label="Quoted price"
                  value={`${booking.quotedCurrency ?? ""} ${booking.quotedPriceAmount.toLocaleString()}`.trim()}
                />
              ) : null}
              <Detail
                label="Preferred service slot"
                value={`${formatDate(booking.preferredDate)} · ${formatTime(booking.preferredTime)}`}
              />
              <Detail label="Description" value={booking.description} />
              <Detail label="Customer instructions" value={booking.instructions || "None"} />
              <div className="sm:col-span-2">
                <Detail label="Service address" value={booking.serviceAddress} />
              </div>
            </dl>
          </section>

          <section className="rounded-2xl border border-slate-200/80 bg-white p-5 shadow-[0_2px_8px_rgba(15,35,65,0.03)] sm:p-6">
            <div className="flex items-center gap-2.5">
              <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-blue-50 text-blue-700">
                <UserRound size={18} />
              </span>
              <div>
                <h2 className="text-sm font-semibold text-slate-900">
                  Customer and provider
                </h2>
                <p className="mt-0.5 text-[10px] text-slate-500">
                  Accounts linked by their Supabase UUIDs
                </p>
              </div>
            </div>

            <div className="mt-4 grid gap-3 sm:grid-cols-2">
              <Link
                to={`/admin/customers/${booking.customerId}`}
                className="rounded-xl border border-slate-100 bg-slate-50 p-4 transition hover:border-blue-200 hover:bg-blue-50/50"
              >
                <p className="text-[10px] font-semibold uppercase tracking-wide text-slate-400">
                  Customer
                </p>
                <p className="mt-2 text-xs font-semibold text-slate-800">
                  {booking.customerName}
                </p>
                {booking.customerPhone ? (
                  <p className="mt-1 text-[11px] text-slate-500">
                    {booking.customerPhone}
                  </p>
                ) : null}
                <span className="mt-3 inline-flex items-center gap-1.5 text-[10px] font-semibold text-blue-700">
                  <UserRound size={12} />
                  View customer profile
                </span>
              </Link>
              <Link
                to={`/admin/providers/${booking.providerId}`}
                className="rounded-xl border border-slate-100 bg-slate-50 p-4 transition hover:border-blue-200 hover:bg-blue-50/50"
              >
                <p className="text-[10px] font-semibold uppercase tracking-wide text-slate-400">
                  Service provider
                </p>
                <p className="mt-2 text-xs font-semibold text-slate-800">
                  {booking.providerName}
                </p>
                <p className="mt-1 text-[11px] text-slate-500">
                  {booking.providerBusinessName || "Business name not provided"}
                </p>
                <span className="mt-3 inline-flex items-center gap-1.5 text-[10px] font-semibold text-blue-700">
                  <Wrench size={12} />
                  View provider profile
                </span>
              </Link>
            </div>
          </section>
        </div>

        <section className="rounded-2xl border border-slate-200/80 bg-white p-5 shadow-[0_2px_8px_rgba(15,35,65,0.03)] sm:p-6">
          <div className="flex items-center gap-2.5">
            <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-amber-50 text-amber-700">
              <Clock3 size={18} />
            </span>
            <div>
              <h2 className="text-sm font-semibold text-slate-900">
                Booking status
              </h2>
              <p className="mt-0.5 text-[10px] text-slate-500">
                Status changes are checked by the database RPC.
              </p>
            </div>
          </div>

          <div className="mt-4 flex items-center justify-between gap-3 rounded-xl bg-slate-50 p-3.5">
            <span className="text-xs text-slate-600">Current status</span>
            <BookingStatusBadge status={booking.status} />
          </div>

          {availableStatuses.length ? (
            <div className="mt-5 space-y-3">
              <label className="block">
                <span className="mb-1.5 block text-[11px] font-medium text-slate-600">
                  Select next status
                </span>
                <select
                  value={selectedStatus}
                  onChange={(event) =>
                    setSelectedStatus(event.target.value as AdminBookingStatus | "")
                  }
                  className="h-10 w-full rounded-lg border border-slate-200 bg-white px-3 text-sm text-slate-700 outline-none focus:border-blue-400 focus:ring-4 focus:ring-blue-50"
                >
                  <option value="">Choose a status</option>
                  {availableStatuses.map((nextStatus) => (
                    <option key={nextStatus} value={nextStatus}>
                      {statusLabel(nextStatus)}
                    </option>
                  ))}
                </select>
              </label>
              <button
                type="button"
                onClick={() => {
                  if (selectedStatus && availableStatuses.includes(selectedStatus)) {
                    setPendingStatus(selectedStatus);
                  }
                }}
                disabled={!selectedStatus || isSaving}
                className="inline-flex h-10 w-full items-center justify-center gap-2 rounded-lg bg-blue-600 px-3 text-xs font-semibold text-white transition hover:bg-blue-700 disabled:cursor-not-allowed disabled:opacity-50"
              >
                <Check size={14} />
                Review status change
              </button>
              <p className="text-[11px] leading-5 text-slate-500">
                Admin transitions are limited to the allowed booking lifecycle.
              </p>
            </div>
          ) : (
            <p className="mt-4 rounded-xl border border-slate-100 bg-slate-50 p-3 text-[11px] leading-5 text-slate-500">
              This booking has a final status and cannot be changed further.
            </p>
          )}
        </section>
      </div>

      {pendingStatus ? (
        <div className="fixed inset-0 z-[60] flex items-center justify-center bg-slate-950/45 p-4">
          <section
            role="alertdialog"
            aria-modal="true"
            aria-labelledby="booking-status-title"
            aria-describedby="booking-status-description"
            className="w-full max-w-md rounded-2xl border border-slate-200 bg-white p-5 shadow-2xl sm:p-6"
          >
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-amber-50 text-amber-700">
              <Clock3 size={19} />
            </div>
            <h2
              id="booking-status-title"
              className="mt-4 text-base font-semibold text-slate-900"
            >
              Change booking status?
            </h2>
            <p
              id="booking-status-description"
              className="mt-2 text-sm leading-6 text-slate-500"
            >
              Change booking {booking.id.slice(0, 8)} to {statusLabel(pendingStatus)}?
            </p>
            <div className="mt-6 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setPendingStatus(null)}
                disabled={isSaving}
                className="inline-flex h-10 items-center gap-1.5 rounded-lg border border-slate-200 px-3.5 text-xs font-semibold text-slate-700 transition hover:bg-slate-50 disabled:opacity-50"
              >
                <X size={14} />
                Cancel
              </button>
              <button
                type="button"
                onClick={() => void saveStatus()}
                disabled={isSaving}
                className="inline-flex h-10 items-center gap-1.5 rounded-lg bg-blue-600 px-3.5 text-xs font-semibold text-white transition hover:bg-blue-700 disabled:opacity-50"
              >
                <Check size={14} />
                {isSaving ? "Saving…" : "Confirm update"}
              </button>
            </div>
          </section>
        </div>
      ) : null}
    </div>
  );
}

function Detail({ label, value }: { label: string; value: string }) {
  return (
    <div>
      <dt className="text-[10px] font-medium uppercase tracking-wide text-slate-400">
        {label}
      </dt>
      <dd className="mt-1.5 flex items-center gap-1.5 text-xs leading-5 text-slate-800">
        {label === "Service address" ? (
          <MapPin size={14} className="shrink-0 text-slate-400" />
        ) : label === "Preferred service slot" ? (
          <CalendarDays size={14} className="shrink-0 text-slate-400" />
        ) : null}
        <span>{value}</span>
      </dd>
    </div>
  );
}
