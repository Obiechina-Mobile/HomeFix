import {
  BadgeCheck,
  BriefcaseBusiness,
  CalendarDays,
  Clock3,
  MessageSquareText,
  ShieldCheck,
  Users,
} from "lucide-react";
import { useCallback, useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { EmptyState } from "../components/EmptyState";
import { PageTitle } from "../components/PageTitle";
import {
  loadAdminOverviewStats,
  subscribeToAdminOverview,
  type AdminOverviewStats,
} from "../lib/adminOverview";
import {
  loadAdminBookings,
  type AdminBooking,
} from "../lib/bookings";
import { supabase } from "../lib/supabase";

type Metric = {
  label: string;
  value: number;
  detail: string;
  icon: typeof Users;
  style: string;
};

function getErrorMessage(error: unknown) {
  return error instanceof Error
    ? error.message
    : "Dashboard statistics could not be loaded.";
}

function formatBookingTime(value: string) {
  const date = new Date(value);
  return Number.isNaN(date.getTime())
    ? "Date unavailable"
    : new Intl.DateTimeFormat("en-GB", {
        dateStyle: "medium",
        timeStyle: "short",
      }).format(date);
}

export function OverviewPage() {
  const [stats, setStats] = useState<AdminOverviewStats | null>(null);
  const [recentBookings, setRecentBookings] = useState<AdminBooking[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState("");
  const [refreshAttempt, setRefreshAttempt] = useState(0);

  const reload = useCallback(async () => {
    setError("");
    try {
      const [nextStats, bookings] = await Promise.all([
        loadAdminOverviewStats(),
        loadAdminBookings(),
      ]);
      setStats(nextStats);
      setRecentBookings(bookings.slice(0, 6));
    } catch (loadError) {
      setError(getErrorMessage(loadError));
    } finally {
      setIsLoading(false);
    }
  }, []);

  useEffect(() => {
    void reload();
  }, [reload, refreshAttempt]);

  useEffect(() => {
    const channel = subscribeToAdminOverview(() => {
      setRefreshAttempt((attempt) => attempt + 1);
    });
    return () => {
      void supabase.removeChannel(channel);
    };
  }, []);

  const metrics: Metric[] = stats
    ? [
        {
          label: "Customers",
          value: stats.customer_count,
          detail: "Registered customer accounts",
          icon: Users,
          style: "bg-blue-50 text-blue-700",
        },
        {
          label: "Providers",
          value: stats.provider_count,
          detail: `${stats.published_provider_count} published`,
          icon: BriefcaseBusiness,
          style: "bg-violet-50 text-violet-700",
        },
        {
          label: "Pending applications",
          value: stats.pending_verification_count,
          detail: "Awaiting admin review",
          icon: Clock3,
          style: "bg-amber-50 text-amber-700",
        },
        {
          label: "Approved providers",
          value: stats.approved_verification_count,
          detail: "Approved verification requests",
          icon: BadgeCheck,
          style: "bg-emerald-50 text-emerald-700",
        },
        {
          label: "Rejected applications",
          value: stats.rejected_verification_count,
          detail: "Rejected verification requests",
          icon: ShieldCheck,
          style: "bg-rose-50 text-rose-700",
        },
        {
          label: "Bookings",
          value: stats.booking_count,
          detail: `${stats.active_booking_count} active requests`,
          icon: CalendarDays,
          style: "bg-teal-50 text-teal-700",
        },
        ...(["pending", "accepted", "completed", "cancelled"] as const).map(
          (status) => ({
            label: `${status.replace("_", " ")} bookings`,
            value: stats.booking_status_counts[status] ?? 0,
            detail: "Scheduled customer requests",
            icon: CalendarDays,
            style: "bg-slate-50 text-slate-700",
          }),
        ),
        {
          label: "Conversations",
          value: stats.conversation_count,
          detail: `${stats.unread_notification_count} unread admin notifications`,
          icon: MessageSquareText,
          style: "bg-rose-50 text-rose-700",
        },
        {
          label: "Visible reviews",
          value: stats.visible_review_count,
          detail:
            stats.average_visible_rating === null
              ? "No ratings yet"
              : `${stats.average_visible_rating.toFixed(2)} average rating`,
          icon: BadgeCheck,
          style: "bg-indigo-50 text-indigo-700",
        },
        {
          label: "Complaints",
          value: Object.values(stats.complaint_status_counts).reduce(
            (total, count) => total + count,
            0,
          ),
          detail: `${stats.complaint_status_counts.pending ?? 0} pending`,
          icon: MessageSquareText,
          style: "bg-orange-50 text-orange-700",
        },
      ]
    : [];

  return (
    <div className="space-y-7">
      <PageTitle
        section="HomeFix / Overview"
        title="Dashboard overview"
        description="Live account, provider, verification, booking, and conversation totals."
        action={
          <button
            type="button"
            onClick={() => {
              setIsLoading(true);
              setRefreshAttempt((attempt) => attempt + 1);
            }}
            className="h-9 rounded-lg border border-slate-200 bg-white px-3 text-xs font-semibold text-slate-700 hover:bg-slate-50"
          >
            Refresh
          </button>
        }
      />

      {error ? (
        <div
          role="alert"
          className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-xs text-rose-900"
        >
          <span>{error}</span>
          <button
            type="button"
            onClick={() => setRefreshAttempt((attempt) => attempt + 1)}
            className="font-semibold underline"
          >
            Retry
          </button>
        </div>
      ) : null}

      {isLoading ? (
        <div role="status" className="rounded-xl border bg-white p-8 text-center text-sm text-slate-500">
          Loading live dashboard statistics...
        </div>
      ) : null}

      {!isLoading && !stats && !error ? (
        <EmptyState
          icon={CalendarDays}
          title="No dashboard statistics"
          description="The database returned no overview statistics."
        />
      ) : null}

      {stats ? (
        <section
          aria-label="Live marketplace statistics"
          className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3"
        >
          {metrics.map(({ label, value, detail, icon: Icon, style }) => (
            <article
              key={label}
              className="rounded-2xl border border-slate-200/80 bg-white p-5 shadow-[0_2px_8px_rgba(15,35,65,0.03)]"
            >
              <div className="flex items-start justify-between">
                <p className="text-[13px] font-medium text-slate-500">{label}</p>
                <span className={`flex h-9 w-9 items-center justify-center rounded-xl ${style}`}>
                  <Icon size={18} strokeWidth={1.8} />
                </span>
              </div>
              <p className="mt-5 text-[30px] font-semibold tracking-tight text-slate-900">
                {value.toLocaleString()}
              </p>
              <p className="mt-1 text-[11px] text-slate-400">{detail}</p>
            </article>
          ))}
        </section>
      ) : null}

      <section className="grid gap-5 xl:grid-cols-2">
        <article className="overflow-hidden rounded-2xl border border-slate-200/80 bg-white">
          <div className="flex items-center justify-between border-b border-slate-100 px-5 py-4">
            <div>
              <h2 className="text-sm font-semibold text-slate-900">Recent bookings</h2>
              <p className="mt-1 text-xs text-slate-500">Live records from HomeFix.</p>
            </div>
            <Link to="/admin/bookings" className="text-xs font-semibold text-blue-700">
              View all
            </Link>
          </div>
          <div className="divide-y divide-slate-100">
            {recentBookings.map((booking) => (
              <Link
                key={booking.id}
                to={`/admin/bookings/${booking.id}`}
                className="flex items-center justify-between gap-3 px-5 py-3 hover:bg-slate-50"
              >
                <span className="min-w-0">
                  <span className="block truncate text-xs font-semibold text-slate-800">
                    {booking.customerName} · {booking.providerName}
                  </span>
                  <span className="mt-1 block text-[10px] text-slate-500">
                    {booking.categoryId} · {booking.status}
                  </span>
                </span>
                <span className="shrink-0 text-[10px] text-slate-500">
                  {formatBookingTime(booking.createdAt)}
                </span>
              </Link>
            ))}
            {!isLoading && !recentBookings.length ? (
              <p className="px-5 py-8 text-center text-xs text-slate-500">
                No bookings have been created.
              </p>
            ) : null}
          </div>
        </article>

        <article className="rounded-2xl border border-slate-200/80 bg-white p-5">
          <div className="flex items-center justify-between">
            <div>
              <h2 className="text-sm font-semibold text-slate-900">
                Conversation records
              </h2>
              <p className="mt-1 text-xs text-slate-500">
                Admins can view participant and booking metadata, not private message bodies.
              </p>
            </div>
            <Link to="/admin/conversations" className="text-xs font-semibold text-blue-700">
              Open records
            </Link>
          </div>
          <p className="mt-6 text-3xl font-semibold text-slate-900">
            {stats?.conversation_count.toLocaleString() ?? "—"}
          </p>
          <p className="mt-1 text-xs text-slate-500">
            Persistent customer-provider conversations
          </p>
        </article>
      </section>
    </div>
  );
}
