import { useCallback, useEffect, useMemo, useState } from "react";
import { PageTitle } from "../../components/PageTitle";
import {
  listCustomerComplaints,
  listProviderReviews,
  setProviderReviewVisibility,
  updateCustomerComplaint,
  type CustomerComplaint,
  type ProviderReview,
} from "../../lib/marketplace";

type Tab = "reviews" | "complaints";
const statusOptions: CustomerComplaint["status"][] = ["pending", "under_review", "resolved"];

function shortId(id: string) { return id.slice(0, 8); }
function dateLabel(value: string) { return new Date(value).toLocaleDateString(); }

export function ReviewsComplaintsPage() {
  const [tab, setTab] = useState<Tab>("reviews");
  const [reviews, setReviews] = useState<ProviderReview[]>([]);
  const [complaints, setComplaints] = useState<CustomerComplaint[]>([]);
  const [query, setQuery] = useState("");
  const [loading, setLoading] = useState(true);
  const [busyId, setBusyId] = useState("");
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  const load = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const [nextReviews, nextComplaints] = await Promise.all([
        listProviderReviews(), listCustomerComplaints(),
      ]);
      setReviews(nextReviews);
      setComplaints(nextComplaints);
    } catch (loadError) {
      setError(loadError instanceof Error ? loadError.message : "Could not load feedback records.");
    } finally {
      setLoading(false);
    }
  }, []);
  useEffect(() => { void load(); }, [load]);

  const matchingReviews = useMemo(() => reviews.filter((row) =>
    `${row.id} ${row.customer_id} ${row.provider_id} ${row.booking_id} ${row.comment}`.toLowerCase().includes(query.trim().toLowerCase())
  ), [query, reviews]);
  const matchingComplaints = useMemo(() => complaints.filter((row) =>
    `${row.id} ${row.customer_id} ${row.provider_id} ${row.booking_id} ${row.reason} ${row.admin_notes} ${row.status}`.toLowerCase().includes(query.trim().toLowerCase())
  ), [complaints, query]);

  async function toggleReview(row: ProviderReview) {
    if (
      row.is_visible &&
      !window.confirm(
        "Hide this review from customers? The review record will be preserved and can be restored.",
      )
    ) {
      return;
    }
    setBusyId(row.id); setError(""); setNotice("");
    try {
      await setProviderReviewVisibility(row.id, !row.is_visible);
      setNotice(`Review ${row.is_visible ? "hidden" : "restored"}.`);
      await load();
    } catch (saveError) {
      setError(saveError instanceof Error ? saveError.message : "Could not update review visibility.");
    } finally { setBusyId(""); }
  }

  async function saveComplaint(row: CustomerComplaint, form: HTMLFormElement) {
    const data = new FormData(form);
    const status = String(data.get("status")) as CustomerComplaint["status"];
    const notes = String(data.get("notes") ?? "");
    if (
      status === "resolved" &&
      row.status !== "resolved" &&
      !window.confirm("Mark this complaint as resolved?")
    ) {
      return;
    }
    setBusyId(row.id); setError(""); setNotice("");
    try {
      await updateCustomerComplaint(row.id, status, notes);
      setNotice("Complaint status and private admin notes saved.");
      await load();
    } catch (saveError) {
      setError(saveError instanceof Error ? saveError.message : "Could not update complaint.");
    } finally { setBusyId(""); }
  }

  return (
    <div className="space-y-6">
      <PageTitle section="Reviews & complaints" title="Reviews & complaints" description="Moderate customer feedback and manage complaints stored in Supabase." />
      {notice && <p role="status" className="rounded-lg bg-emerald-50 p-3 text-sm text-emerald-800">{notice}</p>}
      {error && <p role="alert" className="rounded-lg bg-rose-50 p-3 text-sm text-rose-800">{error}</p>}
      <div className="flex flex-col gap-3 sm:flex-row">
        <div className="flex gap-2 rounded-xl border border-slate-200 bg-white p-1">
          <button type="button" onClick={() => setTab("reviews")} className={`rounded-lg px-4 py-2 text-sm font-medium ${tab === "reviews" ? "bg-blue-600 text-white" : "text-slate-600"}`}>Reviews ({reviews.length})</button>
          <button type="button" onClick={() => setTab("complaints")} className={`rounded-lg px-4 py-2 text-sm font-medium ${tab === "complaints" ? "bg-blue-600 text-white" : "text-slate-600"}`}>Complaints ({complaints.filter((row) => row.status !== "resolved").length} open)</button>
        </div>
        <input aria-label="Search feedback" value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Search text or record IDs" className="h-10 flex-1 rounded-lg border border-slate-200 bg-white px-3 text-sm" />
      </div>
      {loading ? <p className="rounded-xl bg-white p-6 text-sm text-slate-500">Loading feedback…</p> : tab === "reviews" ? (
        <div className="space-y-3">
          {matchingReviews.length === 0 && <p className="rounded-xl bg-white p-6 text-sm text-slate-500">No reviews found.</p>}
          {matchingReviews.map((row) => <article key={row.id} className="rounded-xl border border-slate-200 bg-white p-5">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div><p className="font-semibold text-slate-900">{row.rating} / 5 stars · {row.is_visible ? "Public" : "Hidden"}</p><p className="mt-1 text-xs text-slate-500">{dateLabel(row.created_at)} · Review {shortId(row.id)}</p></div>
              <button type="button" disabled={busyId === row.id} onClick={() => void toggleReview(row)} className="rounded-lg border border-slate-200 px-3 py-2 text-xs font-semibold text-slate-700 disabled:opacity-50">{busyId === row.id ? "Saving…" : row.is_visible ? "Hide review" : "Restore review"}</button>
            </div>
            <p className="mt-3 whitespace-pre-wrap text-sm leading-6 text-slate-700">{row.comment}</p>
            <p className="mt-3 text-xs text-slate-600">
              Customer: {row.customer_name} · Provider: {row.provider_name}
              {row.provider_business_name ? ` (${row.provider_business_name})` : ""}
            </p>
            <p className="mt-1 break-all text-[10px] text-slate-500">
              Customer {shortId(row.customer_id)} · Provider {shortId(row.provider_id)} · Booking {shortId(row.booking_id)}
            </p>
          </article>)}
        </div>
      ) : (
        <div className="space-y-3">
          {matchingComplaints.length === 0 && <p className="rounded-xl bg-white p-6 text-sm text-slate-500">No complaints found.</p>}
          {matchingComplaints.map((row) => <form key={row.id} onSubmit={(event) => { event.preventDefault(); void saveComplaint(row, event.currentTarget); }} className="space-y-3 rounded-xl border border-slate-200 bg-white p-5">
            <div className="flex flex-wrap justify-between gap-2"><div><p className="font-semibold text-slate-900">Complaint {shortId(row.id)}</p><p className="mt-1 text-xs text-slate-500">{dateLabel(row.created_at)} · Booking {shortId(row.booking_id)}</p><p className="mt-1 text-xs text-slate-600">Customer: {row.customer_name} · Provider: {row.provider_name}{row.provider_business_name ? ` (${row.provider_business_name})` : ""}</p></div><span className="rounded-full bg-amber-50 px-3 py-1 text-xs font-semibold text-amber-800">{row.status.replace("_", " ")}</span></div>
            <p className="whitespace-pre-wrap text-sm leading-6 text-slate-700">{row.reason}</p>
            <p className="break-all text-[11px] text-slate-500">Customer {shortId(row.customer_id)} · Provider {shortId(row.provider_id)}</p>
            <div className="grid gap-3 sm:grid-cols-[200px_1fr]">
              <label className="text-xs font-medium text-slate-600">Status<select name="status" defaultValue={row.status} className="mt-1 h-10 w-full rounded-lg border border-slate-200 px-3 text-sm">{statusOptions.map((status) => <option key={status} value={status}>{status.replace("_", " ")}</option>)}</select></label>
              <label className="text-xs font-medium text-slate-600">Private admin notes<textarea name="notes" defaultValue={row.admin_notes} maxLength={3000} rows={2} className="mt-1 w-full rounded-lg border border-slate-200 p-3 text-sm" /></label>
            </div>
            <button type="submit" disabled={busyId === row.id} className="rounded-lg bg-blue-600 px-4 py-2 text-xs font-semibold text-white disabled:opacity-50">{busyId === row.id ? "Saving…" : "Save complaint update"}</button>
          </form>)}
        </div>
      )}
    </div>
  );
}
