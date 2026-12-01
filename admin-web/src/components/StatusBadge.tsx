import type {
  AccountStatus,
  BookingStatus,
  VerificationStatus,
} from "../data/demoMarketplace";

type StatusBadgeProps = {
  status:
    | AccountStatus
    | VerificationStatus
    | BookingStatus
    | "inactive"
    | "visible"
    | "hidden"
    | "under_review"
    | "resolved";
};

const statusPresentation: Record<
  StatusBadgeProps["status"],
  { label: string; className: string }
> = {
  active: {
    label: "Active",
    className: "border-emerald-200 bg-emerald-50 text-emerald-800",
  },
  suspended: {
    label: "Suspended",
    className: "border-rose-200 bg-rose-50 text-rose-800",
  },
  inactive: {
    label: "Inactive",
    className: "border-slate-200 bg-slate-100 text-slate-600",
  },
  visible: {
    label: "Visible",
    className: "border-emerald-200 bg-emerald-50 text-emerald-800",
  },
  hidden: {
    label: "Hidden",
    className: "border-slate-200 bg-slate-100 text-slate-600",
  },
  pending: {
    label: "Pending",
    className: "border-amber-200 bg-amber-50 text-amber-800",
  },
  confirmed: {
    label: "Confirmed",
    className: "border-blue-200 bg-blue-50 text-blue-800",
  },
  in_progress: {
    label: "In progress",
    className: "border-violet-200 bg-violet-50 text-violet-800",
  },
  under_review: {
    label: "Under review",
    className: "border-blue-200 bg-blue-50 text-blue-800",
  },
  resolved: {
    label: "Resolved",
    className: "border-teal-200 bg-teal-50 text-teal-800",
  },
  completed: {
    label: "Completed",
    className: "border-emerald-200 bg-emerald-50 text-emerald-800",
  },
  cancelled: {
    label: "Cancelled",
    className: "border-slate-200 bg-slate-100 text-slate-700",
  },
  approved: {
    label: "Approved · demo",
    className: "border-emerald-200 bg-emerald-50 text-emerald-800",
  },
  rejected: {
    label: "Rejected · demo",
    className: "border-rose-200 bg-rose-50 text-rose-800",
  },
  not_submitted: {
    label: "Not submitted",
    className: "border-slate-200 bg-slate-100 text-slate-600",
  },
};

export function StatusBadge({ status }: StatusBadgeProps) {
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
