import {
  BriefcaseBusiness,
  CalendarDays,
  Mail,
  MapPin,
  Phone,
  Search,
  UserRound,
  Users,
} from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { EmptyState } from "../../components/EmptyState";
import { PageTitle } from "../../components/PageTitle";
import { VerificationStatusBadge } from "../../components/VerificationStatusBadge";
import {
  loadAdminProviders,
  type AdminProviderAccounts,
} from "../../lib/adminAccounts";

function formatAccountDate(value: string | null) {
  if (!value) return "Unavailable";
  const date = new Date(value);
  return Number.isNaN(date.getTime())
    ? "Unavailable"
    : new Intl.DateTimeFormat("en-GB", {
        dateStyle: "medium",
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

export function ProvidersPage() {
  const [result, setResult] = useState<AdminProviderAccounts>({
    providers: [],
    verificationError: null,
    authDetailsError: null,
  });
  const [search, setSearch] = useState("");
  const [isLoading, setIsLoading] = useState(true);
  const [loadError, setLoadError] = useState("");
  const [reloadAttempt, setReloadAttempt] = useState(0);

  useEffect(() => {
    let active = true;
    setIsLoading(true);
    setLoadError("");

    void loadAdminProviders()
      .then((accounts) => {
        if (active) setResult(accounts);
      })
      .catch((error: unknown) => {
        if (active) {
          setLoadError(
            error instanceof Error
              ? error.message
              : "Provider profiles could not be loaded. Please retry.",
          );
        }
      })
      .finally(() => {
        if (active) setIsLoading(false);
      });

    return () => {
      active = false;
    };
  }, [reloadAttempt]);

  const filteredProviders = useMemo(() => {
    const query = search.trim().toLocaleLowerCase();
    return result.providers.filter(({ profile }) => {
      return (
        !query ||
        profile.full_name?.toLocaleLowerCase().includes(query) ||
        profile.business_name?.toLocaleLowerCase().includes(query) ||
        profile.email?.toLocaleLowerCase().includes(query) ||
        profile.phone?.toLocaleLowerCase().includes(query) ||
        profile.location?.toLocaleLowerCase().includes(query)
      );
    });
  }, [result.providers, search]);

  return (
    <div className="space-y-6">
      <PageTitle
        section="Service providers"
        title="Service providers"
        description="Review provider profiles and account publication status from Supabase."
        action={
          <span className="inline-flex w-fit items-center gap-2 rounded-full border border-blue-200 bg-blue-50 px-3 py-1.5 text-[11px] font-semibold text-blue-800">
            <Users size={14} />
            {result.providers.length} providers
          </span>
        }
      />

      {loadError ? (
        <div
          role="alert"
          className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-xs text-rose-900"
        >
          <span>{loadError}</span>
          <button
            type="button"
            onClick={() => setReloadAttempt((attempt) => attempt + 1)}
            className="rounded-lg border border-rose-200 bg-white px-3 py-2 font-semibold hover:bg-rose-50"
          >
            Retry
          </button>
        </div>
      ) : null}
      {result.verificationError ? (
        <div
          role="alert"
          className="rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-xs leading-5 text-amber-900"
        >
          {result.verificationError} Provider profiles are still shown, but
          verification status is unavailable.
        </div>
      ) : null}
      {result.authDetailsError ? (
        <div
          role="alert"
          className="rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-xs leading-5 text-amber-900"
        >
          {result.authDetailsError} Provider profiles are shown, but registered
          email and account creation date are unavailable.
        </div>
      ) : null}

      <section className="overflow-hidden rounded-2xl border border-slate-200/80 bg-white shadow-[0_2px_8px_rgba(15,35,65,0.03)]">
        <div className="border-b border-slate-100 p-4 sm:px-5">
          <label className="relative block sm:max-w-sm">
            <span className="sr-only">Search providers</span>
            <Search
              size={17}
              className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-slate-400"
            />
            <input
              type="search"
              value={search}
              onChange={(event) => setSearch(event.target.value)}
              placeholder="Search name, email, business, phone or location"
              className="h-10 w-full rounded-lg border border-slate-200 bg-white pl-9 pr-3 text-sm text-slate-800 outline-none placeholder:text-slate-400 focus:border-blue-400 focus:ring-4 focus:ring-blue-50"
            />
          </label>
        </div>

        {isLoading ? (
          <div
            role="status"
            className="px-5 py-10 text-center text-sm text-slate-500"
          >
            Loading provider profiles...
          </div>
        ) : loadError ? (
          <div
            role="status"
            className="px-5 py-10 text-center text-sm text-slate-500"
          >
            Provider results are unavailable until the query succeeds.
          </div>
        ) : filteredProviders.length ? (
          <>
            <div className="overflow-x-auto">
              <table className="w-full min-w-[1480px] border-collapse text-left">
                <thead>
                  <tr className="bg-slate-50/80 text-[10px] font-semibold uppercase tracking-[0.08em] text-slate-500">
                    <th className="px-5 py-3.5">Provider</th>
                    <th className="px-4 py-3.5">Registered email</th>
                    <th className="px-4 py-3.5">Phone</th>
                    <th className="px-4 py-3.5">Location</th>
                    <th className="px-4 py-3.5">Account created</th>
                    <th className="px-4 py-3.5">Experience</th>
                    <th className="px-4 py-3.5">Availability</th>
                    <th className="px-4 py-3.5">Publication</th>
                    <th className="px-4 py-3.5">Verification</th>
                    <th className="px-5 py-3.5 text-right">Profile</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {filteredProviders.map((provider) => {
                    const profile = provider.profile;
                    const verification = provider.verification;
                    return (
                      <tr
                        key={profile.user_id}
                        className="transition hover:bg-slate-50/70"
                      >
                        <td className="px-5 py-4">
                          <div className="flex items-center gap-3">
                            <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-blue-100 text-xs font-bold text-blue-800">
                              {profile.full_name
                                ?.split(" ")
                                .map((part) => part[0])
                                .join("") || <UserRound size={16} />}
                            </span>
                            <div className="min-w-0">
                              <p className="whitespace-nowrap text-xs font-semibold text-slate-900">
                                {profile.full_name || "Name not provided"}
                              </p>
                              <p className="mt-1 whitespace-nowrap text-[11px] text-slate-500">
                                {profile.business_name || "Business name not provided"}
                              </p>
                            </div>
                          </div>
                        </td>
                        <td className="px-4 py-4 text-xs text-slate-600">
                          <span className="inline-flex items-center gap-1.5">
                            <Mail size={13} className="text-slate-400" />
                            {profile.email || "Not available"}
                          </span>
                        </td>
                        <td className="px-4 py-4 whitespace-nowrap text-xs text-slate-600">
                          <span className="inline-flex items-center gap-1.5">
                            <Phone size={13} className="text-slate-400" />
                            {profile.phone || "Not provided"}
                          </span>
                        </td>
                        <td className="px-4 py-4 text-xs text-slate-600">
                          <span className="inline-flex items-center gap-1.5 whitespace-nowrap">
                            <MapPin size={13} className="text-slate-400" />
                            {profile.location || "Not provided"}
                          </span>
                        </td>
                        <td className="px-4 py-4 whitespace-nowrap text-xs text-slate-600">
                          <span className="inline-flex items-center gap-1.5">
                            <CalendarDays size={13} className="text-slate-400" />
                            {formatAccountDate(profile.account_created_at)}
                          </span>
                        </td>
                        <td className="px-4 py-4 whitespace-nowrap text-xs text-slate-600">
                          {profile.years_experience === null
                            ? "Not provided"
                            : `${profile.years_experience} years`}
                        </td>
                        <td className="px-4 py-4 whitespace-nowrap text-xs text-slate-600">
                          {profile.availability || "Not set"}
                        </td>
                        <td className="px-4 py-4">
                          <PublicationStatus published={profile.is_published} />
                        </td>
                        <td className="px-4 py-4">
                          {result.verificationError ? (
                            <span className="text-xs text-slate-500">
                              Unavailable
                            </span>
                          ) : verification ? (
                            <VerificationStatusBadge status={verification.status} />
                          ) : (
                            <span className="inline-flex rounded-full border border-slate-200 bg-slate-100 px-2.5 py-1 text-[10px] font-semibold text-slate-700">
                              Not submitted
                            </span>
                          )}
                        </td>
                        <td className="px-5 py-4 text-right">
                          <Link
                            to={`/admin/providers/${profile.user_id}`}
                            aria-label={`View ${profile.full_name || "provider"} profile`}
                            className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-slate-200 px-2.5 text-[11px] font-semibold text-slate-700 transition hover:border-blue-200 hover:bg-blue-50 hover:text-blue-800"
                          >
                            <BriefcaseBusiness size={14} />
                            View profile
                          </Link>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
            <div className="border-t border-slate-100 px-5 py-3 text-[11px] text-slate-500">
              Showing {filteredProviders.length} of {result.providers.length}{" "}
              provider profiles
            </div>
          </>
        ) : (
          <EmptyState
            icon={UserRound}
            title={result.providers.length ? "No providers found" : "No provider profiles"}
            description={
              result.providers.length
                ? "Try another name, business, phone or location search."
                : "No Supabase profiles are associated with provider accounts."
            }
            action={
              search ? (
                <button
                  type="button"
                  onClick={() => setSearch("")}
                  className="rounded-lg border border-slate-200 px-3 py-2 text-xs font-semibold text-slate-700 transition hover:bg-slate-50"
                >
                  Clear search
                </button>
              ) : undefined
            }
          />
        )}
      </section>
    </div>
  );
}
