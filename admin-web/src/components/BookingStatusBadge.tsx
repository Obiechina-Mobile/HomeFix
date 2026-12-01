import type { AdminBookingStatus } from "../lib/bookings";

const statusPresentation: Record<
  AdminBookingStatus,
  { label: string; className: string }
> = {
  pending: {
    label: "Pending",
    className: "border-amber-200 bg-amber-50 text-amber-800",
  },
  accepted: {
    label: "Accepted",
    className: "border-blue-200 bg-blue-50 text-blue-800",
  },
  rejected: {
    label: "Rejected",
    className: "border-rose-200 bg-rose-50 text-rose-800",
  },
  in_progress: {
    label: "In progress",
    className: "border-violet-200 bg-violet-50 text-violet-800",
  },
  completed: {
    label: "Completed",
    className: "border-emerald-200 bg-emerald-50 text-emerald-800",
  },
  cancelled: {
    label: "Cancelled",
    className: "border-slate-200 bg-slate-100 text-slate-700",
  },
};

export function BookingStatusBadge({ status }: { status: AdminBookingStatus }) {
  const presentation = statusPresentation[status];
  return (
    <span
      className={`inline-flex items-center gap-1.5 whitespace-nowrap rounded-full border px-2.5 py-1 text-[10px] font-semibold ${presentation.className}`}
    >
      <span className="h-1.5 w-1.5 rounded-full bg-current opacity-70" />
      {presentation.label}
    </span>
  );
}
