import { Text, View } from "react-native";
import { PrimaryButton } from "../common/PrimaryButton";

type EmptyStateProps = {
  title: string;
  message: string;
  actionLabel?: string;
  onAction?: () => void;
};

export function EmptyState({ title, message, actionLabel, onAction }: EmptyStateProps) {
  return (
    <View className="items-center rounded-homefix-lg border border-homefix-border bg-homefix-surface p-6">
      <View className="mb-3 h-[54px] w-[54px] items-center justify-center rounded-full bg-homefix-primary-soft">
        <Text className="text-[28px] font-bold text-homefix-primary">⌂</Text>
      </View>
      <Text className="mb-1 text-center text-base font-bold text-homefix-navy">
        {title}
      </Text>
      <Text className="text-center text-sm leading-5 text-homefix-muted">
        {message}
      </Text>
      {actionLabel && onAction ? (
        <View className="mt-4 w-full">
          <PrimaryButton title={actionLabel} onPress={onAction} variant="outline" />
        </View>
      ) : null}
    </View>
  );
}
