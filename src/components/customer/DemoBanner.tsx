import { Text, View } from "react-native";

export function DemoBanner({ message }: { message: string }) {
  return (
    <View className="mb-4 gap-1 rounded-homefix-md border border-homefix-soft-border bg-homefix-primary-soft p-3">
      <Text className="text-xs font-extrabold tracking-[0.6px] text-homefix-primary">
        DEMO PREVIEW
      </Text>
      <Text className="text-xs leading-[18px] text-homefix-navy">{message}</Text>
    </View>
  );
}
