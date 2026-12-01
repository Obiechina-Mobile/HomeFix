import {
  CalendarDays,
  ChevronRight,
  Clock3,
  Search,
  ShieldCheck,
} from "lucide-react";
import { useCallback, useEffect, useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { EmptyState } from "../../components/EmptyState";
import { PageTitle } from "../../components/PageTitle";
import { VerificationStatusBadge } from "../../components/VerificationStatusBadge";
import {
  loadAdminVerificationQueue,
  type AdminVerificationQueue,
  type VerificationStatus,
} from "../../lib/providerVerifications";

type FilterStatus = "all" | VerificationStatus;

const filterOptions: { label: string; value: FilterStatus }[] = [
  { label: "All requests", value: "all" },
  { label: "Pending", value: "pending" },
  { label: "Approved", value: "approved" },
  { label: "Rejected", value: "rejected" },
];

function formatDate(value: string) {
  const date = new Date(value);
  return Number.isNaN(date.getTime())
    ? "Date unavailable"
    : new Intl.DateTimeFormat("en-GB", {
        dateStyle: "medium",
        timeStyle: "short",
      }).format(date);
}

export function VerificationsPage() {
  const [queue, setQueue] = useState<AdminVerificationQueue | null>(null);
  const [status, setStatus] = useState<FilterStatus>("all");
  const [search, setSearch] = useState("");
  const [isLoading, setIsLoading] = useState(true);
  const [loadError, setLoadError] = useState("");
  const [refreshAttempt, setRefreshAttempt] = useState(0);

  const retryLoad = useCallback(() => {
    setRefreshAttempt((attempt) => attempt + 1);
  }, []);

  useEffect(() => {
    let active = true;
    setIsLoading(true);
    setLoadError("");
    void loadAdminVerificationQueue()
      .then((result) => {
        if (active) {
          setQueue(result);
        }
      })
      .catch((error: unknown) => {
        if (active) {
          setLoadError(
            error instanceof Error
              ? error.message
              : "Verification requests could not be loaded. Please retry.",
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
  }, [refreshAttempt]);

  const requests = queue?.requests ?? [];
  const filteredRequests = useMemo(() => {
    const query = search.trim().toLocaleLowerCase();
    return requests.filter((request) => {
      const provider = queue?.providers.get(request.provider_user_id);
      const matchesStatus = status === "all" || request.status === status;
      const matchesSearch =
        !query ||
        provider?.full_name.toLocaleLowerCase().includes(query) ||
        provider?.business_name?.toLocaleLowerCase().includes(query) ||
        request.provider_user_id.toLocaleLowerCase().includes(query);
      return matchesStatus && matchesSearch;
    });
  }, [queue, requests, search, status]);

  const pendingCount = requests.filter(
    (request) => request.status === "pending",
  ).length;

  return (
    <div className="space-y-6">
      <PageTitle
        section="Provider verification"
        title="Provider verification"
        description="Review submitted provider identity verification requests."
        action={
          <span className="inline-flex w-fit items-center gap-2 rounded-full border border-amber-200 bg-amber-50 px-3 py-1.5 text-[11px] font-semibold text-amber-800">
            <Clock3 size={14} />
            {pendingCount} pending
          </span>
        }
      />

      {queue?.providerDetailsError ? (
        <div
          role="alert"
          className="rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-xs leading-5 text-amber-900"
        >
          {queue.providerDetailsError} Request records are still available by
          provider account ID.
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
            onClick={retryLoad}
            className="rounded-lg border border-rose-200 bg-white px-3 py-2 font-semibold hover:bg-rose-50"
          >
            Retry
          </button>
        </div>
      ) : null}

      <section className="overflow-hidden rounded-2xl border border-slate-200/80 bg-white shadow-[0_2px_8px_rgba(15,35,65,0.03)]">
        <div className="flex flex-col gap-4 border-b border-slate-100 p-4 sm:px-5 sm:py-4">
          <label className="relative block sm:max-w-sm">
            <span className="sr-only">Search verification requests</span>
            <Search
              size={17}
              className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-slate-400"
            />
            <input
              type="search"
              value={search}
              onChange={(event) => setSearch(event.target.value)}
              placeholder="Search provider or business"
              className="h-10 w-full rounded-lg border border-slate-200 bg-white pl-9 pr-3 text-sm text-slate-800 outline-none placeholder:text-slate-400 focus:border-blue-400 focus:ring-4 focus:ring-blue-50"
            />
          </label>
          <div
            role="group"
            aria-label="Filter by verification status"
            className="flex flex-wrap gap-2"
          >
            {filterOptions.map((option) => (
              <button
                key={option.value}
                type="button"
                onClick={() => setStatus(option.value)}
                aria-pressed={status === option.value}
                className={`rounded-lg px-3 py-2 text-xs font-semibold transition ${
                  status === option.value
                    ? "bg-blue-600 text-white shadow-sm shadow-blue-600/15"
                    : "border border-slate-200 bg-white text-slate-600 hover:bg-slate-50"
                }`}
              >
                {option.label}
              </button>
            ))}
          </div>
        </div>

        {isLoading ? (
          <div role="status" className="px-5 py-10 text-center text-sm text-slate-500">
            Loading verification requests...
          </div>
        ) : filteredRequests.length ? (
          <>
            <div className="overflow-x-auto">
              <table className="w-full min-w-[780px] border-collapse text-left">
                <thead>
                  <tr className="bg-slate-50/80 text-[10px] font-semibold uppercase tracking-[0.08em] text-slate-500">
                    <th className="px-5 py-3.5">Provider</th>
                    <th className="px-4 py-3.5">Submission date</th>
                    <th className="px-4 py-3.5">Requested document</th>
                    <th className="px-4 py-3.5">Verification status</th>
                    <th className="px-5 py-3.5 text-right">Request</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {filteredRequests.map((request) => {
                    const provider = queue?.providers.get(
                      request.provider_user_id,
                    );
                    return (
                      <tr
                        key={request.id}
                        className="transition hover:bg-slate-50/70"
                      >
                        <td className="px-5 py-4">
                          <div className="min-w-0">
                            <p className="whitespace-nowrap text-xs font-semibold text-slate-900">
                              {provider?.full_name || "Provider profile unavailable"}
                            </p>
                            <p className="mt-1 whitespace-nowrap text-[11px] text-slate-500">
                              {provider?.business_name ||
                                `Provider account ${request.provider_user_id}`}
                            </p>
                          </div>
                        </td>
                        <td className="px-4 py-4">
                          <span className="inline-flex items-center gap-1.5 whitespace-nowrap text-xs text-slate-600">
                            <CalendarDays size={14} className="text-slate-400" />
                            {formatDate(request.submitted_at)}
                          </span>
                        </td>
                        <td className="px-4 py-4 text-xs text-slate-600">
                          {request.document_type}
                        </td>
                        <td className="px-4 py-4">
                          <VerificationStatusBadge status={request.status} />
                        </td>
                        <td className="px-5 py-4 text-right">
                          <Link
                            to={`/admin/verifications/${request.id}`}
                            className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-slate-200 px-2.5 text-[11px] font-semibold text-slate-700 transition hover:border-blue-200 hover:bg-blue-50 hover:text-blue-800"
                          >
                            {request.status === "pending" ? "Review" : "View details"}
                            <ChevronRight size={14} />
                          </Link>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
            <div className="flex items-center justify-between border-t border-slate-100 px-5 py-3 text-[11px] text-slate-500">
              <span>
                Showing {filteredRequests.length} of {requests.length} requests
              </span>
              <span className="hidden items-center gap-1 sm:inline-flex">
                <ShieldCheck size={13} />
                Live Supabase verification queue
              </span>
            </div>
          </>
        ) : (
          <EmptyState
            icon={ShieldCheck}
            title={requests.length ? "No verification requests found" : "No verification requests"}
            description={
              requests.length
                ? "No requests match this status and search."
                : "There are no submitted provider verification requests."
            }
            action={
              status !== "all" || search ? (
                <button
                  type="button"
                  onClick={() => {
                    setStatus("all");
                    setSearch("");
                  }}
                  className="rounded-lg border border-slate-200 px-3 py-2 text-xs font-semibold text-slate-700 transition hover:bg-slate-50"
                >
                  Clear filters
                </button>
              ) : undefined
            }
          />
        )}
      </section>
    </div>
  );
}
