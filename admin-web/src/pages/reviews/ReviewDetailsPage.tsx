import { useEffect, useState } from "react";
import { Link, useParams } from "react-router-dom";
import { PageTitle } from "../../components/PageTitle";
import {
  listProviderReviews,
  setProviderReviewVisibility,
  type ProviderReview,
} from "../../lib/marketplace";

export function ReviewDetailsPage() {
  const { reviewId = "" } = useParams();
  const [review, setReview] = useState<ProviderReview | null>(null);
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);

  async function load() {
    try {
      const rows = await listProviderReviews();
      setReview(rows.find((row) => row.id === reviewId) ?? null);
      setError("");
    } catch (loadError) {
      setError(loadError instanceof Error ? loadError.message : "Could not load review.");
    }
  }
  useEffect(() => { void load(); }, [reviewId]);

  async function toggleVisibility() {
    if (!review) return;
    setSaving(true); setError("");
    try {
      await setProviderReviewVisibility(review.id, !review.is_visible);
      await load();
    } catch (saveError) {
      setError(saveError instanceof Error ? saveError.message : "Could not update review visibility.");
    } finally { setSaving(false); }
  }

  return (
    <div className="space-y-5">
      <PageTitle section="Reviews / Details" title="Review details" description="Review content and visibility from Supabase." action={<Link to="/admin/reviews-complaints" className="text-sm font-semibold text-blue-700">Back to feedback</Link>} />
      {error && <p role="alert" className="rounded-lg bg-rose-50 p-3 text-sm text-rose-800">{error}</p>}
      {!review ? <p className="rounded-xl bg-white p-5 text-sm text-slate-500">Review not found or loading…</p> : <article className="space-y-4 rounded-xl border border-slate-200 bg-white p-6">
        <p className="text-sm font-semibold">{review.rating} / 5 · {review.is_visible ? "Public" : "Hidden"}</p>
        <p className="whitespace-pre-wrap text-sm leading-6 text-slate-700">{review.comment}</p>
        <dl className="grid gap-2 text-xs text-slate-500"><div>Review: {review.id}</div><div>Booking: {review.booking_id}</div><div>Customer: {review.customer_id}</div><div>Provider: {review.provider_id}</div></dl>
        <button type="button" disabled={saving} onClick={() => void toggleVisibility()} className="rounded-lg bg-blue-600 px-4 py-2 text-sm font-semibold text-white disabled:opacity-50">{saving ? "Saving…" : review.is_visible ? "Hide review" : "Restore review"}</button>
      </article>}
    </div>
  );
}
