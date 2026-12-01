import { router } from "expo-router";
import { NotificationInbox } from "../../components/common/NotificationInbox";
import { ProviderScreen } from "../../components/provider/ProviderScreen";

export default function ProviderNotificationsScreen() {
  return (
    <ProviderScreen
      title="Notifications"
      subtitle="Real-time updates for your bookings and messages."
      onBack={() => router.back()}
    >
      <NotificationInbox role="provider" />
    </ProviderScreen>
  );
}
