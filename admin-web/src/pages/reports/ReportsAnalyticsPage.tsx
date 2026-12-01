import { useCallback, useEffect, useState } from "react";
import { PageTitle } from "../../components/PageTitle";
import {
  getMarketplaceAnalytics,
  type MarketplaceAnalytics,
} from "../../lib/marketplace";
import { loadAdminBookings, type AdminBooking } from "../../lib/bookings";

function today() { return new Date().toISOString().slice(0, 10); }
function exportCsv(analytics: MarketplaceAnalytics, bookings: AdminBooking[]) {
  const rows: (string | number)[][] = [
    ["Metric", "Value"],
    ["Customers", analytics.customer_count],
    ["Providers", analytics.provider_count],
    ["Published providers", analytics.published_provider_count],
    ["Bookings in selected date range", analytics.booking_count],
    ["Completed bookings", analytics.completed_booking_count],
    ["Active bookings", analytics.active_booking_count],
    ["Visible reviews", analytics.visible_review_count],
    ["Average visible rating", analytics.average_visible_rating ?? "n/a"],
    ...Object.entries(analytics.booking_status_counts).map(([status, count]) => [`Booking status: ${status}`, count]),
    ...Object.entries(analytics.complaint_status_counts).map(([status, count]) => [`Complaint status: ${status}`, count]),
    [],
    ["Booking ID", "Customer ID", "Provider ID", "Category", "Service", "Scheduled date", "Scheduled time", "Status"],
    ...bookings.map((booking) => [
      booking.id,
      booking.customerId,
      booking.providerId,
      booking.categoryName,
      booking.serviceName,
      booking.preferredDate,
      booking.preferredTime,
      booking.status,
    ]),
  ];
  const csv = rows.map((row) => row.map((cell) => `"${String(cell).replace(/"/g, '""')}"`).join(",")).join("\r\n");
  const url = URL.createObjectURL(new Blob([csv], { type: "text/csv;charset=utf-8" }));
  const link = document.createElement("a");
  link.href = url; link.download = `homefix-marketplace-report-${today()}.csv`; link.click();
  URL.revokeObjectURL(url);
}

export function ReportsAnalyticsPage() {
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const [analytics, setAnalytics] = useState<MarketplaceAnalytics | null>(null);
  const [bookings, setBookings] = useState<AdminBooking[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  const load = useCallback(async () => {
    if (from && to && from > to) {
      setError("The start date must be on or before the end date.");
      return;
    }
    setLoading(true); setError("");
    try {
      const [nextAnalytics, nextBookings] = await Promise.all([
        getMarketplaceAnalytics(from || undefined, to || undefined),
        loadAdminBookings(),
      ]);
      setAnalytics(nextAnalytics);
      setBookings(
        nextBookings.filter(
          (booking) =>
            (!from || booking.preferredDate >= from) &&
            (!to || booking.preferredDate <= to),
        ),
      );
    }
    catch (loadError) { setError(loadError instanceof Error ? loadError.message : "Could not load reports."); }
    finally { setLoading(false); }
  }, [from, to]);

  useEffect(() => { void load(); }, [load]);
  const cards = analytics ? [
    ["Customers", analytics.customer_count],
    ["Providers", analytics.provider_count],
    ["Published providers", analytics.published_provider_count],
    ["Bookings", analytics.booking_count],
    ["Completed bookings", analytics.completed_booking_count],
    ["Active bookings", analytics.active_booking_count],
    ["Visible reviews", analytics.visible_review_count],
    ["Average rating", analytics.average_visible_rating ?? "—"],
  ] as const : [];

  return (
    <div className="space-y-6">
      <PageTitle section="Reports" title="Marketplace analytics" description="Live counts from Supabase; bookings use scheduled date while reviews and complaints use submission date." action={<button type="button" disabled={!analytics || loading} onClick={() => analytics && exportCsv(analytics, bookings)} className="rounded-lg border border-slate-200 bg-white px-4 py-2.5 text-sm font-semibold text-slate-700 disabled:opacity-50">Export CSV</button>} />
      <section className="flex flex-wrap items-end gap-3 rounded-xl border border-slate-200 bg-white p-4">
        <label className="text-xs font-medium text-slate-600">From<input type="date" value={from} onChange={(event) => setFrom(event.target.value)} className="mt-1 block h-10 rounded-lg border border-slate-200 px-3 text-sm" /></label>
        <label className="text-xs font-medium text-slate-600">To<input type="date" value={to} onChange={(event) => setTo(event.target.value)} className="mt-1 block h-10 rounded-lg border border-slate-200 px-3 text-sm" /></label>
        <button type="button" onClick={() => { setFrom(""); setTo(""); }} className="h-10 rounded-lg border border-slate-200 px-3 text-sm">All dates</button>
        <button type="button" onClick={() => void load()} className="h-10 rounded-lg bg-blue-600 px-4 text-sm font-semibold text-white">Refresh</button>
      </section>
      {error && <p role="alert" className="rounded-lg bg-rose-50 p-3 text-sm text-rose-800">{error}</p>}
      {loading ? <p className="rounded-xl bg-white p-6 text-sm text-slate-500">Loading live analytics…</p> : analytics ? <>
        <section className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
          {cards.map(([label, value]) => <article key={label} className="rounded-xl border border-slate-200 bg-white p-5"><p className="text-xs font-medium text-slate-500">{label}</p><p className="mt-2 text-2xl font-bold text-slate-900">{value}</p></article>)}
        </section>
        <section className="grid gap-5 lg:grid-cols-2">
          <div className="rounded-xl border border-slate-200 bg-white p-5"><h2 className="font-semibold">Booking statuses</h2><dl className="mt-4 space-y-3">{Object.entries(analytics.booking_status_counts).length ? Object.entries(analytics.booking_status_counts).map(([status, count]) => <div key={status} className="flex justify-between border-b border-slate-100 pb-2 text-sm"><dt className="capitalize text-slate-600">{status.replace("_", " ")}</dt><dd className="font-semibold">{count}</dd></div>) : <p className="text-sm text-slate-500">No bookings in this range.</p>}</dl></div>
          <div className="rounded-xl border border-slate-200 bg-white p-5"><h2 className="font-semibold">Complaint statuses</h2><dl className="mt-4 space-y-3">{Object.entries(analytics.complaint_status_counts).length ? Object.entries(analytics.complaint_status_counts).map(([status, count]) => <div key={status} className="flex justify-between border-b border-slate-100 pb-2 text-sm"><dt className="capitalize text-slate-600">{status.replace("_", " ")}</dt><dd className="font-semibold">{count}</dd></div>) : <p className="text-sm text-slate-500">No complaints in this range.</p>}</dl></div>
        </section>
        <section className="grid gap-5 lg:grid-cols-2">
          <div className="overflow-hidden rounded-xl border border-slate-200 bg-white">
            <div className="border-b border-slate-100 p-5">
              <h2 className="font-semibold">Provider performance</h2>
              <p className="mt-1 text-xs text-slate-500">Booking totals and completion counts for the selected scheduled-date range.</p>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full min-w-[420px] text-left text-xs">
                <thead className="bg-slate-50 text-slate-500"><tr><th className="px-4 py-3">Provider</th><th className="px-4 py-3">Bookings</th><th className="px-4 py-3">Completed</th><th className="px-4 py-3">Cancelled</th></tr></thead>
                <tbody className="divide-y divide-slate-100">
                  {[...new Map(bookings.map((booking) => [booking.providerId, booking])).values()].map((provider) => {
                    const providerBookings = bookings.filter((booking) => booking.providerId === provider.providerId);
                    return <tr key={provider.providerId}><td className="px-4 py-3">{provider.providerName}<span className="mt-1 block font-mono text-[10px] text-slate-500">{provider.providerId}</span></td><td className="px-4 py-3">{providerBookings.length}</td><td className="px-4 py-3">{providerBookings.filter((booking) => booking.status === "completed").length}</td><td className="px-4 py-3">{providerBookings.filter((booking) => booking.status === "cancelled").length}</td></tr>;
                  })}
                  {!bookings.length ? <tr><td colSpan={4} className="px-4 py-5 text-center text-slate-500">No bookings in this date range.</td></tr> : null}
                </tbody>
              </table>
            </div>
          </div>
          <div className="overflow-hidden rounded-xl border border-slate-200 bg-white">
            <div className="border-b border-slate-100 p-5">
              <h2 className="font-semibold">Customer activity</h2>
              <p className="mt-1 text-xs text-slate-500">Customers with requests in the selected scheduled-date range.</p>
            </div>
            <div className="max-h-72 overflow-auto">
              <table className="w-full text-left text-xs">
                <thead className="sticky top-0 bg-slate-50 text-slate-500"><tr><th className="px-4 py-3">Customer</th><th className="px-4 py-3">Bookings</th></tr></thead>
                <tbody className="divide-y divide-slate-100">
                  {[...new Map(bookings.map((booking) => [booking.customerId, booking])).values()].map((customer) => <tr key={customer.customerId}><td className="px-4 py-3">{customer.customerName}<span className="mt-1 block font-mono text-[10px] text-slate-500">{customer.customerId}</span></td><td className="px-4 py-3">{bookings.filter((booking) => booking.customerId === customer.customerId).length}</td></tr>)}
                  {!bookings.length ? <tr><td colSpan={2} className="px-4 py-5 text-center text-slate-500">No customer activity in this date range.</td></tr> : null}
                </tbody>
              </table>
            </div>
          </div>
        </section>
        <p className="rounded-lg border border-amber-200 bg-amber-50 p-3 text-xs leading-5 text-amber-900">Payment processing is not implemented. Revenue, payout, and transaction analytics are intentionally unavailable and are not inferred from booking records.</p>
      </> : null}
    </div>
  );
}
