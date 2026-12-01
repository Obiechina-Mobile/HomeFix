import { Text, View } from "react-native";
import type { BookingStatus } from "../../types/customer";
import type { ProviderJobStatus } from "../../types/provider";

type StatusBadgeStatus = BookingStatus | ProviderJobStatus;

const statusClasses: Record<
  StatusBadgeStatus,
  { badge: string; label: string }
> = {
  Pending: { badge: "bg-[#FFF4D6]", label: "text-[#9A6700]" },
  "New request": { badge: "bg-[#FFF4D6]", label: "text-[#9A6700]" },
  Accepted: { badge: "bg-[#E8F7EF]", label: "text-homefix-success" },
  Rejected: { badge: "bg-[#FDECEC]", label: "text-homefix-error" },
  "In Progress": {
    badge: "bg-homefix-primary-soft",
    label: "text-homefix-primary",
  },
  Completed: { badge: "bg-[#E8F7EF]", label: "text-homefix-success" },
  Cancelled: { badge: "bg-[#EEF1F5]", label: "text-homefix-muted" },
};

export function StatusBadge({ status }: { status: StatusBadgeStatus }) {
  const classes = statusClasses[status];
  return (
    <View className={`shrink-0 self-start rounded-full px-2 py-1 ${classes.badge}`}>
      <Text className={`text-xs font-bold ${classes.label}`}>
        {status}
      </Text>
    </View>
  );
}
