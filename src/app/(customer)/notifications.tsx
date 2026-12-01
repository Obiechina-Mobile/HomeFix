import { router } from "expo-router";
import { CustomerScreen } from "../../components/customer/CustomerScreen";
import { NotificationInbox } from "../../components/common/NotificationInbox";

export default function CustomerNotificationsScreen() {
  return (
    <CustomerScreen
      title="Notifications"
      subtitle="Real-time updates for your bookings and messages."
      onBack={() => router.back()}
    >
      <NotificationInbox role="customer" />
    </CustomerScreen>
  );
}
