import { router } from "expo-router";
import { Text, View } from "react-native";
import { ProviderScreen } from "../../components/provider/ProviderScreen";

export default function ProviderSupportScreen() {
  return (
    <ProviderScreen
      title="Help and support"
      subtitle="Help with your HomeFix provider account."
      onBack={() => router.back()}
    >
      <View className="mb-3 rounded-homefix-lg border border-homefix-border bg-homefix-surface p-4">
        <Text className="text-sm font-bold text-homefix-navy">Common topics</Text>
        <Text className="mt-2 text-xs leading-[18px] text-homefix-muted">
          Provider applications · Job requests · Profile and portfolio · Messages
        </Text>
      </View>
      <View className="rounded-homefix-lg border border-homefix-border bg-homefix-surface p-4">
        <Text className="text-sm font-bold text-homefix-navy">
          Support inbox unavailable
        </Text>
        <Text className="mt-2 text-xs leading-[18px] text-homefix-muted">
          A general support channel has not been configured. For booking issues,
          use your job details and in-app conversation. Identity verification
          decisions are handled by an authorized HomeFix administrator.
        </Text>
      </View>
    </ProviderScreen>
  );
}
