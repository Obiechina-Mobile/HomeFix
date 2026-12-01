import {
  ArrowLeft,
  CalendarDays,
  Phone,
  UserRound,
} from "lucide-react";
import { useEffect, useState } from "react";
import { Link, useParams } from "react-router-dom";
import { EmptyState } from "../../components/EmptyState";
import { PageTitle } from "../../components/PageTitle";
import {
  loadAdminCustomer,
  type AdminCustomerProfile,
} from "../../lib/adminAccounts";

function formatDate(value: string | null) {
  if (!value) return "Unavailable";
  const date = new Date(value);
  return Number.isNaN(date.getTime())
    ? "Unavailable"
    : new Intl.DateTimeFormat("en-GB", {
        dateStyle: "long",
        timeZone: "UTC",
      }).format(date);
}

function getErrorMessage(error: unknown) {
  return error instanceof Error
    ? error.message
    : "Customer profile could not be loaded. Please retry.";
}

export function CustomerDetailsPage() {
  const { customerId } = useParams();
  const [customer, setCustomer] = useState<AdminCustomerProfile | null>(null);
  const [authDetailsError, setAuthDetailsError] = useState("");
  const [isLoading, setIsLoading] = useState(true);
  const [loadError, setLoadError] = useState("");
  const [reloadAttempt, setReloadAttempt] = useState(0);

  useEffect(() => {
    let active = true;
    setIsLoading(true);
    setLoadError("");

    if (!customerId) {
      setLoadError("A customer ID was not provided.");
      setIsLoading(false);
      return () => {
        active = false;
      };
    }

    void loadAdminCustomer(customerId)
      .then((result) => {
        if (active) {
          setCustomer(result.customer);
          setAuthDetailsError(result.authDetailsError ?? "");
        }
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
  }, [customerId, reloadAttempt]);

  if (isLoading) {
    return (
      <div
        role="status"
        className="rounded-2xl border border-slate-200 bg-white px-5 py-12 text-center text-sm text-slate-500"
      >
        Loading customer profile...
      </div>
    );
  }

  if (loadError || !customer) {
    return (
      <section className="rounded-2xl border border-slate-200/80 bg-white">
        <EmptyState
          icon={UserRound}
          title={loadError ? "Unable to load customer profile" : "Customer not found"}
          description={
            loadError ||
            "This ID is not associated with a customer account profile."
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
                to="/admin/customers"
                className="inline-flex items-center gap-2 rounded-lg bg-blue-600 px-3 py-2 text-xs font-semibold text-white hover:bg-blue-700"
              >
                <ArrowLeft size={14} />
                Back to customers
              </Link>
            </div>
          }
        />
      </section>
    );
  }

  const initials =
    customer.full_name
      ?.split(" ")
      .map((part) => part[0])
      .join("") || null;

  return (
    <div className="space-y-6">
      <PageTitle
        section="Customers / Profile"
        title={customer.full_name || "Customer profile"}
        description="Customer profile loaded from Supabase."
        action={
          <Link
            to="/admin/customers"
            className="inline-flex h-10 items-center justify-center gap-2 rounded-lg border border-slate-200 bg-white px-3 text-xs font-semibold text-slate-700 transition hover:bg-slate-50"
          >
            <ArrowLeft size={15} />
            All customers
          </Link>
        }
      />

      {authDetailsError ? (
        <div
          role="alert"
          className="rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-xs leading-5 text-amber-900"
        >
          {authDetailsError} Registered email and account creation date are
          unavailable.
        </div>
      ) : null}

      <section className="rounded-2xl border border-slate-200/80 bg-white p-5 shadow-[0_2px_8px_rgba(15,35,65,0.03)] sm:p-6">
        <div className="flex flex-col gap-5 sm:flex-row sm:items-center">
          <div className="flex h-20 w-20 shrink-0 items-center justify-center rounded-2xl bg-blue-100 text-xl font-bold text-blue-800">
            {initials || <UserRound size={25} />}
          </div>
          <div className="min-w-0 flex-1">
            <h2 className="text-xl font-semibold tracking-tight text-slate-900">
              {customer.full_name || "Name not provided"}
            </h2>
            <p className="mt-1 text-xs text-slate-500">
              Customer profile · {customer.id}
            </p>
          </div>
          <span className="inline-flex items-center gap-1.5 rounded-lg bg-slate-100 px-3 py-2 text-xs font-medium text-slate-700">
            <CalendarDays size={14} />
            Registered {formatDate(customer.created_at)}
          </span>
        </div>
      </section>

      <section className="rounded-2xl border border-slate-200/80 bg-white p-5 shadow-[0_2px_8px_rgba(15,35,65,0.03)] sm:p-6">
        <h2 className="text-sm font-semibold text-slate-900">
          Customer information
        </h2>
        <dl className="mt-5 grid gap-x-6 gap-y-5 border-t border-slate-100 pt-5 sm:grid-cols-2">
          <div>
            <dt className="text-[11px] font-medium text-slate-500">Full name</dt>
            <dd className="mt-1.5 text-xs font-semibold text-slate-800">
              {customer.full_name || "Not provided"}
            </dd>
          </div>
          <div>
            <dt className="text-[11px] font-medium text-slate-500">
              Registered email
            </dt>
            <dd className="mt-1.5 break-all text-xs font-semibold text-slate-800">
              {customer.email || "Not available"}
            </dd>
          </div>
          <div>
            <dt className="text-[11px] font-medium text-slate-500">
              Phone number
            </dt>
            <dd className="mt-1.5 inline-flex items-center gap-1.5 text-xs font-semibold text-slate-800">
              <Phone size={13} className="text-slate-400" />
              {customer.phone || "Not provided"}
            </dd>
          </div>
          <div>
            <dt className="text-[11px] font-medium text-slate-500">
              Customer location
            </dt>
            <dd className="mt-1.5 text-xs font-semibold text-slate-800">
              {customer.location || "Not provided"}
            </dd>
          </div>
          <div>
            <dt className="text-[11px] font-medium text-slate-500">
              Account created
            </dt>
            <dd className="mt-1.5 text-xs font-semibold text-slate-800">
              {formatDate(customer.created_at)}
            </dd>
          </div>
        </dl>
      </section>
    </div>
  );
}
