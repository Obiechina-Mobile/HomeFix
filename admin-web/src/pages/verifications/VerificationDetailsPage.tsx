import {
  ArrowLeft,
  BriefcaseBusiness,
  Building2,
  CalendarDays,
  Check,
  FileImage,
  FileText,
  MapPin,
  Phone,
  ShieldCheck,
  UserRound,
  X,
} from "lucide-react";
import { useEffect, useState } from "react";
import { Link, useParams } from "react-router-dom";
import { EmptyState } from "../../components/EmptyState";
import { PageTitle } from "../../components/PageTitle";
import { VerificationStatusBadge } from "../../components/VerificationStatusBadge";
import {
  createVerificationDocumentUrl,
  decideAdminVerification,
  loadAdminVerificationRequest,
  signedDocumentUrlLifetimeSeconds,
  type AdminVerificationRequest,
  type ProviderProfileSummary,
} from "../../lib/providerVerifications";

type Feedback = {
  type: "success" | "error";
  message: string;
};

function formatDate(value: string) {
  const date = new Date(value);
  return Number.isNaN(date.getTime())
    ? "Date unavailable"
    : new Intl.DateTimeFormat("en-GB", {
        dateStyle: "long",
        timeStyle: "short",
      }).format(date);
}

function getErrorMessage(error: unknown, fallback: string) {
  return error instanceof Error ? error.message : fallback;
}

export function VerificationDetailsPage() {
  const { requestId } = useParams();
  const [request, setRequest] = useState<AdminVerificationRequest | null>(null);
  const [provider, setProvider] = useState<ProviderProfileSummary | null>(null);
  const [providerDetailsError, setProviderDetailsError] = useState("");
  const [isLoading, setIsLoading] = useState(true);
  const [loadError, setLoadError] = useState("");
  const [refreshAttempt, setRefreshAttempt] = useState(0);
  const [adminNotes, setAdminNotes] = useState("");
  const [feedback, setFeedback] = useState<Feedback | null>(null);
  const [decisionInProgress, setDecisionInProgress] = useState<
    "approved" | "rejected" | null
  >(null);
  const [signedUrl, setSignedUrl] = useState("");
  const [signedUrlError, setSignedUrlError] = useState("");
  const [isCreatingSignedUrl, setIsCreatingSignedUrl] = useState(false);

  useEffect(() => {
    let active = true;
    setIsLoading(true);
    setLoadError("");
    if (!requestId) {
      setLoadError("A verification request ID was not provided.");
      setIsLoading(false);
      return () => {
        active = false;
      };
    }

    void loadAdminVerificationRequest(requestId)
      .then((result) => {
        if (!active) return;
        setRequest(result.request);
        setProvider(result.provider);
        setProviderDetailsError(result.providerDetailsError ?? "");
      })
      .catch((error: unknown) => {
        if (active) {
          setLoadError(
            getErrorMessage(error, "Verification request could not be loaded."),
          );
        }
      })
      .finally(() => {
        if (active) {
          setIsLoading(false);
        }
      });

    return () => {
      active = false;
    };
  }, [requestId, refreshAttempt]);

  async function openDocument() {
    if (!request) return;
    setIsCreatingSignedUrl(true);
    setSignedUrlError("");
    try {
      const url = await createVerificationDocumentUrl(request.storage_file_path);
      setSignedUrl(url);
    } catch (error: unknown) {
      setSignedUrl("");
      setSignedUrlError(
        getErrorMessage(error, "The verification document could not be opened."),
      );
    } finally {
      setIsCreatingSignedUrl(false);
    }
  }

  async function submitDecision(decision: "approved" | "rejected") {
    if (!request || decisionInProgress) return;
    setFeedback(null);
    setDecisionInProgress(decision);
    try {
      await decideAdminVerification(request.id, decision, adminNotes);
      setFeedback({
        type: "success",
        message:
          decision === "approved"
            ? "Verification request approved. The profile remains unpublished until an administrator publishes it."
            : "Verification request rejected.",
      });
      setAdminNotes("");
      setRefreshAttempt((attempt) => attempt + 1);
    } catch (error: unknown) {
      setFeedback({
        type: "error",
        message: getErrorMessage(
          error,
          "The verification decision could not be saved.",
        ),
      });
    } finally {
      setDecisionInProgress(null);
    }
  }

  if (isLoading) {
    return (
      <div role="status" className="rounded-2xl border border-slate-200 bg-white px-5 py-12 text-center text-sm text-slate-500">
        Loading verification request...
      </div>
    );
  }

  if (loadError || !request) {
    return (
      <section className="rounded-2xl border border-slate-200/80 bg-white">
        <EmptyState
          icon={FileText}
          title={loadError ? "Unable to load verification request" : "Verification request not found"}
          description={loadError || "This request is not available in the admin verification queue."}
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
                to="/admin/verifications"
                className="inline-flex items-center gap-2 rounded-lg bg-blue-600 px-3 py-2 text-xs font-semibold text-white hover:bg-blue-700"
              >
                <ArrowLeft size={14} />
                Back to verification requests
              </Link>
            </div>
          }
        />
      </section>
    );
  }

  const fileExtension = request.storage_file_path.split(".").pop()?.toLowerCase();
  const isImage = fileExtension === "jpg" || fileExtension === "jpeg" || fileExtension === "png";
  const isPdf = fileExtension === "pdf";
  const isPending = request.status === "pending";

  return (
    <div className="space-y-6">
      <PageTitle
        section="Provider verification / Request"
        title="Verification request"
        description={
          provider
            ? `${provider.full_name}${provider.business_name ? ` · ${provider.business_name}` : ""}`
            : "Provider profile details are unavailable."
        }
        action={
          <Link
            to="/admin/verifications"
            className="inline-flex h-10 items-center justify-center gap-2 rounded-lg border border-slate-200 bg-white px-3 text-xs font-semibold text-slate-700 transition hover:bg-slate-50"
          >
            <ArrowLeft size={15} />
            All requests
          </Link>
        }
      />

      {providerDetailsError ? (
        <div
          role="alert"
          className="rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-xs leading-5 text-amber-900"
        >
          {providerDetailsError} The request remains available by provider
          account ID.
        </div>
      ) : null}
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
      {request.status === "approved" ? (
        <section className="flex flex-col gap-3 rounded-xl border border-blue-200 bg-blue-50 px-4 py-3 sm:flex-row sm:items-center sm:justify-between">
          <p className="text-xs leading-5 text-blue-900">
            Verification is approved. To make this provider visible to customers,
            review and publish the profile using the admin-only publication control.
          </p>
          <Link
            to={`/admin/providers/${request.provider_user_id}`}
            className="inline-flex h-9 shrink-0 items-center justify-center gap-2 rounded-lg bg-blue-600 px-3 text-xs font-semibold text-white transition hover:bg-blue-700"
          >
            <BriefcaseBusiness size={14} />
            Open publication controls
          </Link>
        </section>
      ) : null}

      <div className="grid gap-5 xl:grid-cols-[1fr_0.9fr]">
        <div className="space-y-5">
          <section className="rounded-2xl border border-slate-200/80 bg-white p-5 shadow-[0_2px_8px_rgba(15,35,65,0.03)] sm:p-6">
            <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-start">
              <div className="flex items-center gap-3">
                <span className="flex h-12 w-12 items-center justify-center rounded-xl bg-blue-100 text-sm font-bold text-blue-800">
                  {provider?.full_name
                    ? provider.full_name
                        .split(" ")
                        .map((part) => part[0])
                        .join("")
                    : <UserRound size={20} />}
                </span>
                <div>
                  <h2 className="text-sm font-semibold text-slate-900">
                    {provider?.full_name || "Provider profile unavailable"}
                  </h2>
                  <p className="mt-1 text-xs text-slate-500">
                    {provider?.business_name || `Provider account ${request.provider_user_id}`}
                  </p>
                </div>
              </div>
              <VerificationStatusBadge status={request.status} />
            </div>
            <dl className="mt-5 grid gap-4 border-t border-slate-100 pt-5 sm:grid-cols-2">
              <div>
                <dt className="text-[10px] font-medium uppercase tracking-wide text-slate-400">
                  Submitted
                </dt>
                <dd className="mt-1.5 flex items-center gap-1.5 text-xs font-semibold text-slate-800">
                  <CalendarDays size={14} className="text-slate-400" />
                  {formatDate(request.submitted_at)}
                </dd>
              </div>
              <div>
                <dt className="text-[10px] font-medium uppercase tracking-wide text-slate-400">
                  Requested document type
                </dt>
                <dd className="mt-1.5 flex items-center gap-1.5 text-xs font-semibold text-slate-800">
                  <FileText size={14} className="text-slate-400" />
                  {request.document_type}
                </dd>
              </div>
              {provider?.location ? (
                <div>
                  <dt className="text-[10px] font-medium uppercase tracking-wide text-slate-400">
                    Business location
                  </dt>
                  <dd className="mt-1.5 flex items-center gap-1.5 text-xs font-semibold text-slate-800">
                    <MapPin size={14} className="text-slate-400" />
                    {provider.location}
                  </dd>
                </div>
              ) : null}
              {provider?.phone ? (
                <div>
                  <dt className="text-[10px] font-medium uppercase tracking-wide text-slate-400">
                    Provider phone
                  </dt>
                  <dd className="mt-1.5 flex items-center gap-1.5 text-xs font-semibold text-slate-800">
                    <Phone size={14} className="text-slate-400" />
                    {provider.phone}
                  </dd>
                </div>
              ) : null}
            </dl>
            {request.admin_review_notes ? (
              <div className="mt-5 rounded-xl border border-slate-200 bg-slate-50 p-3.5">
                <p className="text-[10px] font-semibold uppercase tracking-wide text-slate-600">
                  Admin review notes
                </p>
                <p className="mt-1.5 text-xs leading-5 text-slate-800">
                  {request.admin_review_notes}
                </p>
              </div>
            ) : null}
          </section>

          <section className="rounded-2xl border border-slate-200/80 bg-white p-5 shadow-[0_2px_8px_rgba(15,35,65,0.03)] sm:p-6">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-2.5">
                <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-blue-50 text-blue-700">
                  <FileImage size={18} />
                </span>
                <div>
                  <h2 className="text-sm font-semibold text-slate-900">
                    Submitted identity document
                  </h2>
                  <p className="mt-0.5 text-[10px] text-slate-500">
                    Private storage · signed preview expires after{" "}
                    {signedDocumentUrlLifetimeSeconds} seconds
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => void openDocument()}
                disabled={isCreatingSignedUrl}
                className="inline-flex h-9 items-center justify-center gap-2 rounded-lg border border-slate-200 px-3 text-xs font-semibold text-slate-700 transition hover:bg-slate-50 disabled:cursor-wait disabled:opacity-60"
              >
                <ShieldCheck size={14} />
                {isCreatingSignedUrl
                  ? "Preparing secure preview..."
                  : signedUrl
                    ? "Refresh secure preview"
                    : "View submitted document"}
              </button>
            </div>
            {signedUrlError ? (
              <p role="alert" className="mt-3 text-xs text-rose-700">
                {signedUrlError}
              </p>
            ) : null}
            {signedUrl ? (
              isImage ? (
                <img
                  src={signedUrl}
                  alt="Submitted provider identity document"
                  className="mt-4 max-h-[600px] w-full rounded-xl border border-slate-200 bg-slate-50 object-contain"
                />
              ) : isPdf ? (
                <iframe
                  title="Submitted provider identity document"
                  src={signedUrl}
                  className="mt-4 h-[600px] w-full rounded-xl border border-slate-200 bg-slate-50"
                />
              ) : (
                <p role="alert" className="mt-3 text-xs text-rose-700">
                  This document type cannot be previewed in the browser.
                </p>
              )
            ) : (
              <div className="mt-4 flex min-h-[180px] flex-col items-center justify-center rounded-xl border border-dashed border-slate-300 bg-slate-50 px-5 py-8 text-center">
                <FileImage size={25} className="text-slate-400" />
                <p className="mt-3 text-xs text-slate-600">
                  Generate a short-lived link to securely view this private document.
                </p>
              </div>
            )}
          </section>
        </div>

        <div className="space-y-5">
          <section className="rounded-2xl border border-slate-200/80 bg-white p-5 shadow-[0_2px_8px_rgba(15,35,65,0.03)] sm:p-6">
            <div className="flex items-center gap-2.5">
              <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-violet-50 text-violet-700">
                <Building2 size={18} />
              </span>
              <div>
                <h2 className="text-sm font-semibold text-slate-900">
                  Provider details
                </h2>
                <p className="mt-0.5 text-[10px] text-slate-500">
                  From the provider profile
                </p>
              </div>
            </div>
            <div className="mt-4 space-y-3">
              <div className="flex items-center gap-3 rounded-xl bg-slate-50 p-3">
                <UserRound size={16} className="text-slate-400" />
                <div>
                  <p className="text-[10px] text-slate-500">Provider</p>
                  <p className="mt-0.5 text-xs font-semibold text-slate-800">
                    {provider?.full_name || "Profile details unavailable"}
                  </p>
                </div>
              </div>
              <div className="flex items-center gap-3 rounded-xl bg-slate-50 p-3">
                <Building2 size={16} className="text-slate-400" />
                <div>
                  <p className="text-[10px] text-slate-500">Business</p>
                  <p className="mt-0.5 text-xs font-semibold text-slate-800">
                    {provider?.business_name || "Not provided"}
                  </p>
                </div>
              </div>
              <div className="flex items-center gap-3 rounded-xl bg-slate-50 p-3">
                <MapPin size={16} className="text-slate-400" />
                <div>
                  <p className="text-[10px] text-slate-500">Location</p>
                  <p className="mt-0.5 text-xs font-semibold text-slate-800">
                    {provider?.location || "Not provided"}
                  </p>
                </div>
              </div>
            </div>
          </section>

          <section className="rounded-2xl border border-slate-200/80 bg-white p-5 shadow-[0_2px_8px_rgba(15,35,65,0.03)] sm:p-6">
            <div className="flex items-center gap-2.5">
              <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-amber-50 text-amber-700">
                <ShieldCheck size={18} />
              </span>
              <div>
                <h2 className="text-sm font-semibold text-slate-900">
                  Administrator review
                </h2>
                <p className="mt-0.5 text-[10px] text-slate-500">
                  Decisions are recorded by the secured Supabase function.
                </p>
              </div>
            </div>

            {isPending ? (
              <div className="mt-5 space-y-3">
                <label
                  htmlFor="admin-review-notes"
                  className="block text-xs font-semibold text-slate-700"
                >
                  Admin notes <span className="font-normal text-slate-500">(optional)</span>
                </label>
                <textarea
                  id="admin-review-notes"
                  value={adminNotes}
                  onChange={(event) => setAdminNotes(event.target.value)}
                  rows={4}
                  maxLength={2000}
                  placeholder="Add notes for this decision"
                  disabled={Boolean(decisionInProgress)}
                  className="w-full resize-y rounded-xl border border-slate-200 bg-white px-3 py-2.5 text-xs leading-5 text-slate-800 outline-none placeholder:text-slate-400 focus:border-blue-400 focus:ring-4 focus:ring-blue-50 disabled:bg-slate-50"
                />
                <div className="flex flex-col gap-2">
                  <button
                    type="button"
                    onClick={() => void submitDecision("approved")}
                    disabled={Boolean(decisionInProgress)}
                    className="inline-flex h-10 items-center justify-center gap-2 rounded-lg bg-emerald-600 px-3.5 text-xs font-semibold text-white transition hover:bg-emerald-700 disabled:cursor-wait disabled:opacity-60"
                  >
                    <Check size={15} />
                    {decisionInProgress === "approved" ? "Approving..." : "Approve request"}
                  </button>
                  <button
                    type="button"
                    onClick={() => void submitDecision("rejected")}
                    disabled={Boolean(decisionInProgress)}
                    className="inline-flex h-10 items-center justify-center gap-2 rounded-lg border border-rose-200 bg-white px-3.5 text-xs font-semibold text-rose-700 transition hover:bg-rose-50 disabled:cursor-wait disabled:opacity-60"
                  >
                    <X size={15} />
                    {decisionInProgress === "rejected" ? "Rejecting..." : "Reject request"}
                  </button>
                </div>
              </div>
            ) : (
              <div className="mt-4 rounded-xl border border-slate-200 bg-slate-50 p-3.5">
                <p className="text-xs font-semibold text-slate-800">
                  This verification request has already been reviewed.
                </p>
                {request.reviewed_at ? (
                  <p className="mt-1 text-[11px] leading-5 text-slate-500">
                    Reviewed {formatDate(request.reviewed_at)}.
                  </p>
                ) : null}
              </div>
            )}
          </section>
        </div>
      </div>
    </div>
  );
}
