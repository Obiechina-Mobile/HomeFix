import {
  Activity,
  BriefcaseBusiness,
  CalendarDays,
  ChartNoAxesCombined,
  ChevronDown,
  House,
  LogOut,
  Menu,
  MessageSquareWarning,
  MessageSquareText,
  Shapes,
  ShieldCheck,
  SlidersHorizontal,
  Users,
  X,
} from "lucide-react";
import { useState } from "react";
import { NavLink, Outlet, useNavigate } from "react-router-dom";
import { useAdminAuth } from "../auth/DemoAuthContext";
import { AdminNotificationButton } from "../components/AdminNotificationButton";

const mainNavigation = [
  { label: "Overview", icon: House, to: "/admin", available: true },
  { label: "Customers", icon: Users, to: "/admin/customers", available: true },
  {
    label: "Service providers",
    icon: BriefcaseBusiness,
    to: "/admin/providers",
    available: true,
  },
  {
    label: "Verifications",
    icon: ShieldCheck,
    to: "/admin/verifications",
    available: true,
  },
  { label: "Bookings", icon: CalendarDays, to: "/admin/bookings", available: true },
  {
    label: "Conversations",
    icon: MessageSquareText,
    to: "/admin/conversations",
    available: true,
  },
  {
    label: "Service categories",
    icon: Shapes,
    to: "/admin/categories",
    available: true,
  },
  {
    label: "Reviews & complaints",
    icon: MessageSquareWarning,
    to: "/admin/reviews-complaints",
    available: true,
  },
  {
    label: "Reports & analytics",
    icon: ChartNoAxesCombined,
    to: "/admin/reports",
    available: true,
  },
  {
    label: "Settings",
    icon: SlidersHorizontal,
    to: "/admin/settings",
    available: true,
  },
];

export function AdminLayout() {
  const { admin, signOut } = useAdminAuth();
  const navigate = useNavigate();
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [logoutError, setLogoutError] = useState("");

  async function logOut() {
    setLogoutError("");
    const signedOut = await signOut();
    if (!signedOut) {
      setLogoutError("Unable to sign out. Please try again.");
      return;
    }
    navigate("/login", { replace: true });
  }

  function renderNavigation(onNavigate?: () => void) {
    return (
      <nav aria-label="Main navigation" className="space-y-1">
        {mainNavigation.map(({ label, icon: Icon, to, available }) =>
          available && to ? (
            <NavLink
              key={label}
              to={to}
              onClick={onNavigate}
              end={to === "/admin"}
              className={({ isActive }) =>
                `group flex min-h-11 items-center gap-3 rounded-xl px-3 text-sm font-medium transition ${
                  isActive
                    ? "bg-white/12 text-white shadow-sm"
                    : "text-slate-400 hover:bg-white/7 hover:text-slate-100"
                }`
              }
            >
              <Icon size={18} strokeWidth={1.8} />
              <span>{label}</span>
            </NavLink>
          ) : (
            <div
              key={label}
              aria-disabled="true"
              title="Planned for a later stage"
              className="flex min-h-11 cursor-not-allowed items-center gap-3 rounded-xl px-3 text-sm font-medium text-slate-500"
            >
              <Icon size={18} strokeWidth={1.8} />
              <span>{label}</span>
              <span className="ml-auto rounded-md border border-white/10 px-1.5 py-0.5 text-[9px] font-semibold uppercase tracking-wide text-slate-500">
                Soon
              </span>
            </div>
          ),
        )}
      </nav>
    );
  }

  const sidebarContents = (
    <>
      <div className="px-1">
        <img
          src="/brand/homefix-logo.png"
          alt="HomeFix"
          className="h-[124px] w-full rounded-xl bg-white p-2 object-contain"
        />
      </div>

      <div className="mt-10">
        <p className="mb-3 px-3 text-[10px] font-bold uppercase tracking-[0.16em] text-slate-500">
          Workspace
        </p>
        {renderNavigation(() => setMobileMenuOpen(false))}
      </div>

      <div className="mt-auto">
        <div className="mb-5 rounded-xl border border-white/8 bg-white/5 p-3.5">
          <div className="mb-2 flex items-center gap-2 text-xs font-semibold text-slate-200">
            <span className="h-2 w-2 rounded-full bg-emerald-400" />
            Supabase-backed admin
          </div>
          <p className="text-[11px] leading-5 text-slate-400">
            Admin pages load marketplace records through Supabase and require an authorized administrator account.
          </p>
        </div>
        <button
          type="button"
          onClick={logOut}
          className="flex min-h-11 w-full items-center gap-3 rounded-xl px-3 text-sm font-medium text-slate-400 transition hover:bg-white/7 hover:text-white focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-400"
        >
          <LogOut size={18} strokeWidth={1.8} />
          Log out
        </button>
      </div>
    </>
  );

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900">
      <aside className="fixed inset-y-0 left-0 z-30 hidden w-[258px] flex-col bg-[#101d32] px-5 py-6 lg:flex">
        {sidebarContents}
      </aside>

      {mobileMenuOpen ? (
        <div className="fixed inset-0 z-50 lg:hidden">
          <button
            type="button"
            aria-label="Close navigation"
            onClick={() => setMobileMenuOpen(false)}
            className="absolute inset-0 bg-slate-950/50"
          />
          <aside className="relative flex h-full w-[min(290px,85vw)] flex-col bg-[#101d32] px-5 py-6 shadow-2xl">
            <button
              type="button"
              onClick={() => setMobileMenuOpen(false)}
              aria-label="Close menu"
              className="absolute right-4 top-5 rounded-lg p-2 text-slate-300 hover:bg-white/10"
            >
              <X size={19} />
            </button>
            {sidebarContents}
          </aside>
        </div>
      ) : null}

      <div className="min-h-screen lg:pl-[258px]">
        <header className="sticky top-0 z-20 flex h-[72px] items-center justify-between border-b border-slate-200/80 bg-white/95 px-4 backdrop-blur sm:px-7 lg:px-9">
          <div className="flex items-center gap-3">
            <button
              type="button"
              aria-label="Open navigation"
              onClick={() => setMobileMenuOpen(true)}
              className="rounded-lg p-2 text-slate-600 hover:bg-slate-100 lg:hidden"
            >
              <Menu size={20} />
            </button>
            <div>
              <p className="text-sm font-semibold text-slate-800">
                Administration
              </p>
              <p className="hidden text-xs text-slate-500 sm:block">
                Home services marketplace
              </p>
            </div>
          </div>
          <div className="flex items-center gap-2 sm:gap-4">
            <div className="hidden items-center gap-2 rounded-full bg-amber-50 px-3 py-1.5 text-[11px] font-semibold text-amber-800 sm:flex">
              <Activity size={14} />
              Admin session
            </div>
            <AdminNotificationButton />
            <div className="hidden h-8 w-px bg-slate-200 sm:block" />
            <div className="flex items-center gap-2.5">
              <div className="flex h-9 w-9 items-center justify-center rounded-full bg-blue-100 text-xs font-bold text-blue-800">
                AD
              </div>
              <div className="hidden max-w-[190px] sm:block">
                <p className="truncate text-xs font-semibold text-slate-800">
                  {admin?.email}
                </p>
                <p className="text-[11px] text-slate-500">Admin session</p>
              </div>
              <ChevronDown
                size={15}
                className="hidden text-slate-400 sm:block"
              />
            </div>
          </div>
        </header>

        <main className="mx-auto w-full max-w-[1480px] px-4 py-7 sm:px-7 sm:py-9 lg:px-9">
          {logoutError ? (
            <div
              role="alert"
              className="mb-5 rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-xs text-rose-900"
            >
              {logoutError}
            </div>
          ) : null}
          <Outlet />
        </main>
      </div>
    </div>
  );
}
