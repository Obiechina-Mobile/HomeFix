import {
  CalendarDays,
  ChevronDown,
  Eye,
  RefreshCw,
  Search,
} from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { BookingStatusBadge } from "../../components/BookingStatusBadge";
import { EmptyState } from "../../components/EmptyState";
import { PageTitle } from "../../components/PageTitle";
import {
  formatBookingCategory,
  loadAdminBookings,
  subscribeToAdminBookings,
  type AdminBooking,
  type AdminBookingStatus,
} from "../../lib/bookings";
import { supabase } from "../../lib/supabase";

type StatusFilter = "all" | AdminBookingStatus;

const statusOptions: { value: StatusFilter; label: string }[] = [
  { value: "all", label: "All statuses" },
  { value: "pending", label: "Pending" },
  { value: "accepted", label: "Accepted" },
  { value: "rejected", label: "Rejected" },
  { value: "in_progress", label: "In progress" },
  { value: "completed", label: "Completed" },
  { value: "cancelled", label: "Cancelled" },
];

function formatDate(value: string) {
  const date = new Date(`${value}T00:00:00Z`);
  return Number.isNaN(date.getTime())
    ? "Date unavailable"
    : new Intl.DateTimeFormat("en-GB", {
        dateStyle: "medium",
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

export function BookingsPage() {
  const [bookings, setBookings] = useState<AdminBooking[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [loadError, setLoadError] = useState("");
  const [refreshAttempt, setRefreshAttempt] = useState(0);
  const [search, setSearch] = useState("");
  const [status, setStatus] = useState<StatusFilter>("all");
  const [category, setCategory] = useState("all");
  const [realtimeError, setRealtimeError] = useState("");

  useEffect(() => {
    let active = true;
    setIsLoading(true);
    setLoadError("");
    void loadAdminBookings()
      .then((result) => {
        if (active) setBookings(result);
      })
      .catch((error: unknown) => {
        if (active) {
          setLoadError(
            error instanceof Error
              ? error.message
              : "Bookings could not be loaded.",
          );
        }
      })
      .finally(() => {
        if (active) setIsLoading(false);
      });
    return () => {
      active = false;
    };
  }, [refreshAttempt]);

  useEffect(() => {
    const channel = subscribeToAdminBookings(() => {
      setRefreshAttempt((attempt) => attempt + 1);
    });
    channel.subscribe((state) => {
      if (state === "CHANNEL_ERROR" || state === "TIMED_OUT") {
        setRealtimeError(
          "Live booking updates are unavailable. Use Refresh to check for changes.",
        );
      } else if (state === "SUBSCRIBED") {
        setRealtimeError("");
      }
    });
    return () => {
      void supabase.removeChannel(channel);
    };
  }, []);

  const categories = useMemo(
    () => [...new Set(bookings.map((booking) => booking.categoryId))].sort(),
    [bookings],
  );
  const filteredBookings = useMemo(() => {
    const query = search.trim().toLocaleLowerCase();
    return bookings.filter((booking) => {
      const matchesSearch =
        !query ||
        booking.id.toLocaleLowerCase().includes(query) ||
        booking.customerName.toLocaleLowerCase().includes(query) ||
        booking.providerName.toLocaleLowerCase().includes(query) ||
        booking.providerBusinessName.toLocaleLowerCase().includes(query) ||
        booking.categoryName.toLocaleLowerCase().includes(query) ||
        booking.serviceName.toLocaleLowerCase().includes(query) ||
        booking.serviceAddress.toLocaleLowerCase().includes(query);
      return (
        matchesSearch &&
        (status === "all" || booking.status === status) &&
        (category === "all" || booking.categoryId === category)
      );
    });
  }, [bookings, category, search, status]);
  const activeCount = bookings.filter((booking) =>
    booking.status === "pending" ||
    booking.status === "accepted" ||
    booking.status === "in_progress",
  ).length;

  function clearFilters() {
    setSearch("");
    setStatus("all");
    setCategory("all");
  }

  return (
    <div className="space-y-6">
      <PageTitle
        section="Bookings"
        title="Bookings"
        description="Review real customer requests and their current status."
        action={
          <div className="flex items-center gap-2">
            <span className="inline-flex w-fit items-center gap-2 rounded-full border border-blue-200 bg-blue-50 px-3 py-1.5 text-[11px] font-semibold text-blue-800">
              <CalendarDays size={14} />
              {activeCount} active · {bookings.length} total
            </span>
            <button
              type="button"
              onClick={() => setRefreshAttempt((attempt) => attempt + 1)}
              className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 text-xs font-semibold text-slate-700 hover:bg-slate-50"
            >
              <RefreshCw size={14} />
              Refresh
            </button>
          </div>
        }
      />

      {realtimeError ? (
        <div
          role="status"
          className="rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-xs text-amber-900"
        >
          {realtimeError}
        </div>
      ) : null}
      {loadError ? (
        <div
          role="alert"
          className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-xs text-rose-900"
        >
          <span>{loadError}</span>
          <button
            type="button"
            onClick={() => setRefreshAttempt((attempt) => attempt + 1)}
            className="rounded-lg border border-rose-200 bg-white px-3 py-2 font-semibold hover:bg-rose-50"
          >
            Retry
          </button>
        </div>
      ) : null}

      <section className="overflow-hidden rounded-2xl border border-slate-200/80 bg-white shadow-[0_2px_8px_rgba(15,35,65,0.03)]">
        <div className="flex flex-col gap-3 border-b border-slate-100 p-4 sm:flex-row sm:items-center sm:px-5">
          <label className="relative min-w-0 flex-1">
            <span className="sr-only">Search bookings</span>
            <Search
              size={17}
              className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-slate-400"
            />
            <input
              type="search"
              value={search}
              onChange={(event) => setSearch(event.target.value)}
              placeholder="Search booking, customer, provider or address"
              className="h-10 w-full rounded-lg border border-slate-200 bg-white pl-9 pr-3 text-sm text-slate-800 outline-none placeholder:text-slate-400 focus:border-blue-400 focus:ring-4 focus:ring-blue-50"
            />
          </label>
          <label className="relative min-w-0 sm:w-48">
            <span className="sr-only">Filter by booking status</span>
            <select
              value={status}
              onChange={(event) =>
                setStatus(event.target.value as StatusFilter)
              }
              className="h-10 w-full appearance-none rounded-lg border border-slate-200 bg-white pl-3 pr-8 text-sm text-slate-700 outline-none focus:border-blue-400 focus:ring-4 focus:ring-blue-50"
            >
              {statusOptions.map((option) => (
                <option key={option.value} value={option.value}>
                  {option.label}
                </option>
              ))}
            </select>
            <ChevronDown
              size={15}
              className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-slate-400"
            />
          </label>
          <label className="relative min-w-0 sm:w-48">
            <span className="sr-only">Filter by service category</span>
            <select
              value={category}
              onChange={(event) => setCategory(event.target.value)}
              className="h-10 w-full appearance-none rounded-lg border border-slate-200 bg-white pl-3 pr-8 text-sm text-slate-700 outline-none focus:border-blue-400 focus:ring-4 focus:ring-blue-50"
            >
              <option value="all">All categories</option>
              {categories.map((item) => (
                <option key={item} value={item}>
                  {formatBookingCategory(item)}
                </option>
              ))}
            </select>
            <ChevronDown
              size={15}
              className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-slate-400"
            />
          </label>
        </div>

        {isLoading ? (
          <div role="status" className="px-5 py-12 text-center text-sm text-slate-500">
            Loading bookings…
          </div>
        ) : loadError ? null : filteredBookings.length ? (
          <>
            <div className="overflow-x-auto">
              <table className="w-full min-w-[1180px] border-collapse text-left">
                <thead>
                  <tr className="bg-slate-50/80 text-[10px] font-semibold uppercase tracking-[0.08em] text-slate-500">
                    <th className="px-5 py-3.5">Booking</th>
                    <th className="px-4 py-3.5">Customer</th>
                    <th className="px-4 py-3.5">Provider</th>
                    <th className="px-4 py-3.5">Category</th>
                    <th className="px-4 py-3.5">Service</th>
                    <th className="px-4 py-3.5">Location</th>
                    <th className="px-4 py-3.5">Preferred slot</th>
                    <th className="px-4 py-3.5">Status</th>
                    <th className="px-5 py-3.5 text-right">Details</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {filteredBookings.map((booking) => (
                    <tr key={booking.id} className="transition hover:bg-slate-50/70">
                      <td className="px-5 py-4">
                        <span className="whitespace-nowrap font-mono text-xs font-semibold text-slate-900">
                          {booking.id.slice(0, 8).toUpperCase()}
                        </span>
                      </td>
                      <td className="px-4 py-4 text-xs font-medium text-slate-700">
                        {booking.customerName}
                      </td>
                      <td className="px-4 py-4">
                        <p className="text-xs font-medium text-slate-700">
                          {booking.providerName}
                        </p>
                        {booking.providerBusinessName ? (
                          <p className="mt-1 text-[10px] text-slate-500">
                            {booking.providerBusinessName}
                          </p>
                        ) : null}
                      </td>
                      <td className="px-4 py-4 text-xs text-slate-600">
                        {booking.categoryName}
                      </td>
                      <td className="px-4 py-4 text-xs text-slate-600">
                        {booking.serviceName}
                      </td>
                      <td className="max-w-48 truncate px-4 py-4 text-xs text-slate-600" title={booking.serviceAddress}>
                        {booking.serviceAddress}
                      </td>
                      <td className="px-4 py-4 text-xs text-slate-600">
                        {formatDate(booking.preferredDate)} ·{" "}
                        {formatTime(booking.preferredTime)}
                      </td>
                      <td className="px-4 py-4">
                        <BookingStatusBadge status={booking.status} />
                      </td>
                      <td className="px-5 py-4 text-right">
                        <Link
                          to={`/admin/bookings/${booking.id}`}
                          aria-label={`View booking ${booking.id}`}
                          className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-slate-200 px-2.5 text-[11px] font-semibold text-slate-700 transition hover:border-blue-200 hover:bg-blue-50 hover:text-blue-800"
                        >
                          <Eye size={14} />
                          View details
                        </Link>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <div className="border-t border-slate-100 px-5 py-3 text-[11px] text-slate-500">
              Showing {filteredBookings.length} of {bookings.length} bookings.
            </div>
          </>
        ) : (
          <EmptyState
            icon={CalendarDays}
            title={bookings.length ? "No bookings found" : "No bookings yet"}
            description={
              bookings.length
                ? "Try another search, or adjust the selected status and category."
                : "Customer booking requests will appear here."
            }
            action={
              bookings.length ? (
                <button
                  type="button"
                  onClick={clearFilters}
                  className="rounded-lg border border-slate-200 px-3 py-2 text-xs font-semibold text-slate-700 transition hover:bg-slate-50"
                >
                  Clear search and filters
                </button>
              ) : null
            }
          />
        )}
      </section>
    </div>
  );
}
