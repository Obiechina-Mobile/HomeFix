import { useEffect, useState, type FormEvent } from "react";
import { Link, useParams } from "react-router-dom";
import { PageTitle } from "../../components/PageTitle";
import {
  listCustomerComplaints,
  updateCustomerComplaint,
  type CustomerComplaint,
} from "../../lib/marketplace";

const statuses: CustomerComplaint["status"][] = ["pending", "under_review", "resolved"];

export function ComplaintDetailsPage() {
  const { complaintId = "" } = useParams();
  const [complaint, setComplaint] = useState<CustomerComplaint | null>(null);
  const [status, setStatus] = useState<CustomerComplaint["status"]>("pending");
  const [notes, setNotes] = useState("");
  const [error, setError] = useState("");
  const [saved, setSaved] = useState("");
  const [saving, setSaving] = useState(false);

  async function load() {
    try {
      const rows = await listCustomerComplaints();
      const match = rows.find((row) => row.id === complaintId) ?? null;
      setComplaint(match);
      if (match) { setStatus(match.status); setNotes(match.admin_notes); }
      setError("");
    } catch (loadError) {
      setError(loadError instanceof Error ? loadError.message : "Could not load complaint.");
    }
  }
  useEffect(() => { void load(); }, [complaintId]);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!complaint) return;
    setSaving(true); setError(""); setSaved("");
    try {
      await updateCustomerComplaint(complaint.id, status, notes);
      setSaved("Complaint update saved.");
      await load();
    } catch (saveError) {
      setError(saveError instanceof Error ? saveError.message : "Could not save complaint.");
    } finally { setSaving(false); }
  }

  return (
    <div className="space-y-5">
      <PageTitle section="Complaints / Details" title="Complaint details" description="Complaint status and private admin notes are persisted in Supabase." action={<Link to="/admin/reviews-complaints" className="text-sm font-semibold text-blue-700">Back to feedback</Link>} />
      {error && <p role="alert" className="rounded-lg bg-rose-50 p-3 text-sm text-rose-800">{error}</p>}
      {saved && <p role="status" className="rounded-lg bg-emerald-50 p-3 text-sm text-emerald-800">{saved}</p>}
      {!complaint ? <p className="rounded-xl bg-white p-5 text-sm text-slate-500">Complaint not found or loading…</p> : <form onSubmit={(event) => void submit(event)} className="space-y-4 rounded-xl border border-slate-200 bg-white p-6">
        <p className="whitespace-pre-wrap text-sm leading-6 text-slate-700">{complaint.reason}</p>
        <dl className="grid gap-2 text-xs text-slate-500"><div>Complaint: {complaint.id}</div><div>Booking: {complaint.booking_id}</div><div>Customer: {complaint.customer_id}</div><div>Provider: {complaint.provider_id}</div><div>Submitted: {new Date(complaint.created_at).toLocaleString()}</div></dl>
        <label className="block text-sm">Status<select value={status} onChange={(event) => setStatus(event.target.value as CustomerComplaint["status"])} className="mt-1 h-10 w-full rounded-lg border border-slate-200 px-3">{statuses.map((item) => <option key={item} value={item}>{item.replace("_", " ")}</option>)}</select></label>
        <label className="block text-sm">Private admin notes<textarea value={notes} onChange={(event) => setNotes(event.target.value)} maxLength={3000} rows={5} className="mt-1 w-full rounded-lg border border-slate-200 p-3" /></label>
        <button disabled={saving} className="rounded-lg bg-blue-600 px-4 py-2 text-sm font-semibold text-white disabled:opacity-50">{saving ? "Saving…" : "Save update"}</button>
      </form>}
    </div>
  );
}
