import {
  ArrowLeft,
  BriefcaseBusiness,
  CalendarDays,
  Mail,
  MapPin,
  Phone,
  ShieldCheck,
  UserRound,
} from "lucide-react";
import { useEffect, useState } from "react";
import { Link, useParams } from "react-router-dom";
import { EmptyState } from "../../components/EmptyState";
import { PageTitle } from "../../components/PageTitle";
import { VerificationStatusBadge } from "../../components/VerificationStatusBadge";
import {
  loadAdminProvider,
  setAdminProviderPublication,
  type AdminProviderAccount,
} from "../../lib/adminAccounts";

function getErrorMessage(error: unknown) {
  return error instanceof Error
    ? error.message
    : "Provider profile could not be loaded. Please retry.";
}

function formatAccountDate(value: string | null) {
  if (!value) return "Unavailable";
  const date = new Date(value);
  return Number.isNaN(date.getTime())
    ? "Unavailable"
    : new Intl.DateTimeFormat("en-GB", {
        dateStyle: "long",
        timeZone: "UTC",
      }).format(date);
}

function PublicationStatus({ published }: { published: boolean | null }) {
  const label =
    published === null
      ? "Unavailable"
      : published
        ? "Published"
        : "Not published";
  const styles =
    published === true
      ? "border-emerald-200 bg-emerald-50 text-emerald-800"
      : published === false
        ? "border-slate-200 bg-slate-100 text-slate-700"
        : "border-amber-200 bg-amber-50 text-amber-800";

  return (
    <span className={`inline-flex rounded-full border px-2.5 py-1 text-[10px] font-semibold ${styles}`}>
      {label}
    </span>
  );
}

export function ProviderDetailsPage() {
  const { providerId } = useParams();
  const [provider, setProvider] = useState<AdminProviderAccount | null>(null);
  const [verificationError, setVerificationError] = useState("");
  const [authDetailsError, setAuthDetailsError] = useState("");
  const [publicationError, setPublicationError] = useState("");
  const [publicationSuccess, setPublicationSuccess] = useState("");
  const [isUpdatingPublication, setIsUpdatingPublication] = useState(false);
  const [isLoading, setIsLoading] = useState(true);
  const [loadError, setLoadError] = useState("");
  const [reloadAttempt, setReloadAttempt] = useState(0);

  useEffect(() => {
    let active = true;
    setIsLoading(true);
    setLoadError("");
    setVerificationError("");
    setAuthDetailsError("");

    if (!providerId) {
      setLoadError("A provider ID was not provided.");
      setIsLoading(false);
      return () => {
        active = false;
      };
    }

    void loadAdminProvider(providerId)
      .then((result) => {
        if (!active) return;
        setProvider(result.provider);
        setVerificationError(result.verificationError ?? "");
        setAuthDetailsError(result.authDetailsError ?? "");
      })
      .catch((error: unknown) => {
        if (active) setLoadError(getErrorMessage(error));
      })
      .finally(() => {
        if (active) setIsLoading(false);
      });

    return () => {
      active = false;
    };
  }, [providerId, reloadAttempt]);

  if (isLoading) {
    return (
      <div
        role="status"
        className="rounded-2xl border border-slate-200 bg-white px-5 py-12 text-center text-sm text-slate-500"
      >
        Loading provider profile...
      </div>
    );
  }

  if (loadError || !provider) {
    return (
      <section className="rounded-2xl border border-slate-200/80 bg-white">
        <EmptyState
          icon={UserRound}
          title={loadError ? "Unable to load provider profile" : "Provider not found"}
          description={
            loadError ||
            "This ID is not associated with a provider account profile."
          }
          action={
            <div className="flex flex-wrap justify-center gap-2">
              {loadError ? (
                <button
                  type="button"
                  onClick={() => setReloadAttempt((attempt) => attempt + 1)}
                  className="rounded-lg border border-slate-200 px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                >
                  Retry
                </button>
              ) : null}
              <Link
                to="/admin/providers"
                className="inline-flex items-center gap-2 rounded-lg bg-blue-600 px-3 py-2 text-xs font-semibold text-white hover:bg-blue-700"
              >
                <ArrowLeft size={14} />
                Back to providers
              </Link>
            </div>
          }
        />
      </section>
    );
  }

  const profile = provider.profile;
  const canPublish =
    provider.verification?.status === "approved" &&
    profile.is_published !== true;

  async function togglePublication() {
    if (!providerId || profile.is_published === null) return;
    const nextValue = profile.is_published !== true;
    setPublicationError("");
    setPublicationSuccess("");
    setIsUpdatingPublication(true);
    try {
      await setAdminProviderPublication(providerId, nextValue);
      setPublicationSuccess(
        nextValue
          ? "Provider profile published. Verification approval remains a separate decision."
          : "Provider profile unpublished.",
      );
      setReloadAttempt((attempt) => attempt + 1);
    } catch (error) {
      setPublicationError(getErrorMessage(error));
    } finally {
      setIsUpdatingPublication(false);
    }
  }

  const initials =
    profile.full_name
      ?.split(" ")
      .map((part) => part[0])
      .join("") || null;

  return (
    <div className="space-y-6">
      <PageTitle
        section="Service providers / Profile"
        title={profile.full_name || "Provider profile"}
        description={profile.business_name || "Provider business name not provided"}
        action={
          <Link
            to="/admin/providers"
            className="inline-flex h-10 items-center justify-center gap-2 rounded-lg border border-slate-200 bg-white px-3 text-xs font-semibold text-slate-700 transition hover:bg-slate-50"
          >
            <ArrowLeft size={15} />
            All providers
          </Link>
        }
      />

      {verificationError ? (
        <div
          role="alert"
          className="rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-xs leading-5 text-amber-900"
        >
          {verificationError} Provider profile details are available, but
          verification status is not.
        </div>
      ) : null}
      {authDetailsError ? (
        <div
          role="alert"
          className="rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-xs leading-5 text-amber-900"
        >
          {authDetailsError} Provider profile details are available, but
          registered email and account creation date are not.
        </div>
      ) : null}
      {publicationError ? (
        <div
          role="alert"
          className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-xs leading-5 text-rose-900"
        >
          {publicationError}
        </div>
      ) : null}
      {publicationSuccess ? (
        <div
          role="status"
          className="rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-xs leading-5 text-emerald-900"
        >
          {publicationSuccess}
        </div>
      ) : null}

      <section className="rounded-2xl border border-slate-200/80 bg-white p-5 shadow-[0_2px_8px_rgba(15,35,65,0.03)] sm:p-6">
        <div className="flex flex-col gap-5 sm:flex-row sm:items-center">
          <div className="flex h-20 w-20 shrink-0 items-center justify-center rounded-2xl bg-blue-100 text-xl font-bold text-blue-800">
            {initials || <UserRound size={25} />}
          </div>
          <div className="min-w-0 flex-1">
            <h2 className="text-xl font-semibold tracking-tight text-slate-900">
              {profile.full_name || "Name not provided"}
            </h2>
            <p className="mt-1 text-sm text-slate-500">
              {profile.business_name || "Business name not provided"}
            </p>
            <p className="mt-1 text-xs text-slate-500">
              Provider account · {profile.user_id}
            </p>
            <div className="mt-3 flex flex-wrap gap-2">
              <PublicationStatus published={profile.is_published} />
              {verificationError ? (
                <span className="inline-flex rounded-full border border-amber-200 bg-amber-50 px-2.5 py-1 text-[10px] font-semibold text-amber-800">
                  Verification unavailable
                </span>
              ) : provider.verification ? (
                <VerificationStatusBadge
                  status={provider.verification.status}
                />
              ) : (
                <span className="inline-flex rounded-full border border-slate-200 bg-slate-100 px-2.5 py-1 text-[10px] font-semibold text-slate-700">
                  Not submitted
                </span>
              )}
            </div>
            <p className="mt-3 max-w-2xl text-[11px] leading-5 text-slate-500">
              Verification approval does not publish a profile automatically. Publication is a separate admin action, and only the latest approved verification request is eligible.
            </p>
            <button
              type="button"
              disabled={
                isUpdatingPublication ||
                profile.is_published === null ||
                (!profile.is_published && !canPublish)
              }
              onClick={() => void togglePublication()}
              className="mt-3 h-9 rounded-lg bg-blue-600 px-3 text-xs font-semibold text-white transition hover:bg-blue-700 disabled:cursor-not-allowed disabled:opacity-50"
            >
              {isUpdatingPublication
                ? "Saving..."
                : profile.is_published
                  ? "Unpublish profile"
                  : "Publish profile"}
            </button>
            {!profile.is_published && !canPublish ? (
              <p className="mt-2 text-[10px] text-amber-700">
                Approve the provider&apos;s latest verification request before publishing.
              </p>
            ) : null}
          </div>
        </div>
      </section>

      <div className="grid gap-5 xl:grid-cols-[1.15fr_0.85fr]">
        <section className="rounded-2xl border border-slate-200/80 bg-white p-5 shadow-[0_2px_8px_rgba(15,35,65,0.03)] sm:p-6">
          <h2 className="text-sm font-semibold text-slate-900">
            Provider information
          </h2>
          <dl className="mt-5 grid gap-x-6 gap-y-5 border-t border-slate-100 pt-5 sm:grid-cols-2">
            <div>
              <dt className="text-[11px] font-medium text-slate-500">
                Full name
              </dt>
              <dd className="mt-1.5 text-xs font-semibold text-slate-800">
                {profile.full_name || "Not provided"}
              </dd>
            </div>
            <div>
              <dt className="text-[11px] font-medium text-slate-500">
                Business name
              </dt>
              <dd className="mt-1.5 inline-flex items-center gap-1.5 text-xs font-semibold text-slate-800">
                <BriefcaseBusiness size={13} className="text-slate-400" />
                {profile.business_name || "Not provided"}
              </dd>
            </div>
            <div>
              <dt className="text-[11px] font-medium text-slate-500">
                Registered email
              </dt>
              <dd className="mt-1.5 inline-flex items-center gap-1.5 break-all text-xs font-semibold text-slate-800">
                <Mail size={13} className="text-slate-400" />
                {profile.email || "Not available"}
              </dd>
            </div>
            <div>
              <dt className="text-[11px] font-medium text-slate-500">
                Phone number
              </dt>
              <dd className="mt-1.5 inline-flex items-center gap-1.5 text-xs font-semibold text-slate-800">
                <Phone size={13} className="text-slate-400" />
                {profile.phone || "Not provided"}
              </dd>
            </div>
            <div>
              <dt className="text-[11px] font-medium text-slate-500">
                Location
              </dt>
              <dd className="mt-1.5 inline-flex items-center gap-1.5 text-xs font-semibold text-slate-800">
                <MapPin size={13} className="text-slate-400" />
                {profile.location || "Not provided"}
              </dd>
            </div>
            <div>
              <dt className="text-[11px] font-medium text-slate-500">
                Account created
              </dt>
              <dd className="mt-1.5 inline-flex items-center gap-1.5 text-xs font-semibold text-slate-800">
                <CalendarDays size={13} className="text-slate-400" />
                {formatAccountDate(profile.account_created_at)}
              </dd>
            </div>
            <div>
              <dt className="text-[11px] font-medium text-slate-500">
                Experience
              </dt>
              <dd className="mt-1.5 text-xs font-semibold text-slate-800">
                {profile.years_experience === null
                  ? "Not provided"
                  : `${profile.years_experience} years`}
              </dd>
            </div>
            <div>
              <dt className="text-[11px] font-medium text-slate-500">
                Availability
              </dt>
              <dd className="mt-1.5 text-xs font-semibold text-slate-800">
                {profile.availability || "Not set"}
              </dd>
            </div>
            <div>
              <dt className="text-[11px] font-medium text-slate-500">
                Working hours
              </dt>
              <dd className="mt-1.5 text-xs font-semibold text-slate-800">
                {profile.working_hours || "Not provided"}
              </dd>
            </div>
            <div>
              <dt className="text-[11px] font-medium text-slate-500">
                Publication status
              </dt>
              <dd className="mt-1.5">
                <PublicationStatus published={profile.is_published} />
              </dd>
            </div>
          </dl>
        </section>

        <section className="rounded-2xl border border-slate-200/80 bg-white p-5 shadow-[0_2px_8px_rgba(15,35,65,0.03)] sm:p-6">
          <div className="flex items-center gap-2.5">
            <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-amber-50 text-amber-700">
              <ShieldCheck size={18} />
            </span>
            <div>
              <h2 className="text-sm font-semibold text-slate-900">
                Verification status
              </h2>
              <p className="mt-0.5 text-[10px] text-slate-500">
                From the admin verification queue
              </p>
            </div>
          </div>
          <div className="mt-4 flex items-center justify-between gap-3 rounded-xl bg-slate-50 p-3.5">
            <span className="text-xs text-slate-600">Current status</span>
            {verificationError ? (
              <span className="text-xs text-slate-500">Unavailable</span>
            ) : provider.verification ? (
              <VerificationStatusBadge status={provider.verification.status} />
            ) : (
              <span className="inline-flex rounded-full border border-slate-200 bg-slate-100 px-2.5 py-1 text-[10px] font-semibold text-slate-700">
                Not submitted
              </span>
            )}
          </div>
          {provider.verification ? (
            <div className="mt-4">
              <p className="text-[11px] text-slate-500">
                Submitted{" "}
                {new Intl.DateTimeFormat("en-GB", {
                  dateStyle: "medium",
                  timeStyle: "short",
                }).format(new Date(provider.verification.submittedAt))}
              </p>
              <Link
                to={`/admin/verifications/${provider.verification.requestId}`}
                className="mt-3 inline-flex h-9 items-center justify-center gap-2 rounded-lg border border-slate-200 px-3 text-xs font-semibold text-slate-700 transition hover:bg-slate-50"
              >
                View verification request
              </Link>
            </div>
          ) : !verificationError ? (
            <p className="mt-3 text-[11px] leading-5 text-slate-500">
              No request is present in the admin verification queue.
            </p>
          ) : null}
        </section>
      </div>
    </div>
  );
}
