import {
  CalendarDays,
  Eye,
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
import {
  loadAdminCustomers,
  type AdminCustomerProfile,
} from "../../lib/adminAccounts";
import { matchesAdminCustomerSearch } from "../../lib/adminCustomerSearch";

function formatDate(value: string | null) {
  if (!value) return "Unavailable";
  const date = new Date(value);
  return Number.isNaN(date.getTime())
    ? "Unavailable"
    : new Intl.DateTimeFormat("en-GB", {
        dateStyle: "medium",
        timeZone: "UTC",
      }).format(date);
}

export function CustomersPage() {
  const [customers, setCustomers] = useState<AdminCustomerProfile[]>([]);
  const [authDetailsError, setAuthDetailsError] = useState("");
  const [search, setSearch] = useState("");
  const [isLoading, setIsLoading] = useState(true);
  const [loadError, setLoadError] = useState("");
  const [reloadAttempt, setReloadAttempt] = useState(0);

  useEffect(() => {
    let active = true;
    setIsLoading(true);
    setLoadError("");

    void loadAdminCustomers()
      .then((result) => {
        if (active) {
          setCustomers(result.customers);
          setAuthDetailsError(result.authDetailsError ?? "");
        }
      })
      .catch((error: unknown) => {
        if (active) {
          setLoadError(
            error instanceof Error
              ? error.message
              : "Customer profiles could not be loaded. Please retry.",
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

  const filteredCustomers = useMemo(() => {
    const query = search.trim().toLocaleLowerCase();
    return customers.filter((customer) =>
      matchesAdminCustomerSearch(customer, query),
    );
  }, [customers, search]);

  return (
    <div className="space-y-6">
      <PageTitle
        section="Customers"
        title="Customers"
        description="Review customer profiles from Supabase."
        action={
          <span className="inline-flex w-fit items-center gap-2 rounded-full border border-blue-200 bg-blue-50 px-3 py-1.5 text-[11px] font-semibold text-blue-800">
            <Users size={14} />
            {customers.length} customers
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
      {authDetailsError ? (
        <div
          role="alert"
          className="rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-xs leading-5 text-amber-900"
        >
          {authDetailsError} Profiles are shown, but registered email and
          account creation date are unavailable.
        </div>
      ) : null}

      <section className="overflow-hidden rounded-2xl border border-slate-200/80 bg-white shadow-[0_2px_8px_rgba(15,35,65,0.03)]">
        <div className="border-b border-slate-100 p-4 sm:px-5">
          <label className="relative block sm:max-w-sm">
            <span className="sr-only">Search customers</span>
            <Search
              size={17}
              className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-slate-400"
            />
            <input
              type="search"
              value={search}
              onChange={(event) => setSearch(event.target.value)}
              placeholder="Search name, email or phone"
              className="h-10 w-full rounded-lg border border-slate-200 bg-white pl-9 pr-3 text-sm text-slate-800 outline-none placeholder:text-slate-400 focus:border-blue-400 focus:ring-4 focus:ring-blue-50"
            />
          </label>
        </div>

        {isLoading ? (
          <div
            role="status"
            className="px-5 py-10 text-center text-sm text-slate-500"
          >
            Loading customer profiles...
          </div>
        ) : loadError ? (
          <div
            role="status"
            className="px-5 py-10 text-center text-sm text-slate-500"
          >
            Customer results are unavailable until the query succeeds.
          </div>
        ) : filteredCustomers.length ? (
          <>
            <div className="overflow-x-auto">
              <table className="w-full min-w-[760px] border-collapse text-left">
                <thead>
                  <tr className="bg-slate-50/80 text-[10px] font-semibold uppercase tracking-[0.08em] text-slate-500">
                    <th className="px-5 py-3.5">Customer</th>
                    <th className="px-4 py-3.5">Registered email</th>
                    <th className="px-4 py-3.5">Phone number</th>
                    <th className="px-4 py-3.5">Location</th>
                    <th className="px-4 py-3.5">Registered</th>
                    <th className="px-5 py-3.5 text-right">Profile</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {filteredCustomers.map((customer) => (
                    <tr
                      key={customer.id}
                      className="transition hover:bg-slate-50/70"
                    >
                      <td className="px-5 py-4">
                        <div className="flex items-center gap-3">
                          <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-blue-100 text-xs font-bold text-blue-800">
                            {customer.full_name
                              ?.split(" ")
                              .map((part) => part[0])
                              .join("") || <UserRound size={16} />}
                          </span>
                          <span className="whitespace-nowrap text-xs font-semibold text-slate-900">
                            {customer.full_name || "Name not provided"}
                          </span>
                        </div>
                      </td>
                      <td className="px-4 py-4 text-xs text-slate-600">
                        {customer.email || "Not available"}
                      </td>
                      <td className="px-4 py-4 whitespace-nowrap text-xs text-slate-600">
                        <span className="inline-flex items-center gap-1.5">
                          <Phone size={13} className="text-slate-400" />
                          {customer.phone || "Not provided"}
                        </span>
                      </td>
                      <td className="px-4 py-4 whitespace-nowrap text-xs text-slate-600">
                        {customer.location || "Not provided"}
                      </td>
                      <td className="px-4 py-4">
                        <span className="inline-flex items-center gap-1.5 whitespace-nowrap text-xs text-slate-600">
                          <CalendarDays size={13} className="text-slate-400" />
                          {formatDate(customer.created_at)}
                        </span>
                      </td>
                      <td className="px-5 py-4 text-right">
                        <Link
                          to={`/admin/customers/${customer.id}`}
                          aria-label={`View ${customer.full_name || "customer"} profile`}
                          className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-slate-200 px-2.5 text-[11px] font-semibold text-slate-700 transition hover:border-blue-200 hover:bg-blue-50 hover:text-blue-800"
                        >
                          <Eye size={14} />
                          View profile
                        </Link>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <div className="border-t border-slate-100 px-5 py-3 text-[11px] text-slate-500">
              Showing {filteredCustomers.length} of {customers.length} customer
              profiles
            </div>
          </>
        ) : (
          <EmptyState
            icon={MapPin}
            title={customers.length ? "No customers found" : "No customer profiles"}
            description={
              customers.length
                ? "Try another name or phone search."
                : "No Supabase profiles are associated with customer accounts."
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
