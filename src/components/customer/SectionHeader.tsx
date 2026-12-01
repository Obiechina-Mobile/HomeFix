import { Pressable, Text, View } from "react-native";

type SectionHeaderProps = {
  title: string;
  actionLabel?: string;
  onAction?: () => void;
};

export function SectionHeader({ title, actionLabel, onAction }: SectionHeaderProps) {
  return (
    <View className="mb-2 min-h-[38px] flex-row items-center justify-between">
      <Text className="text-xl font-extrabold text-homefix-navy">{title}</Text>
      {actionLabel && onAction ? (
        <Pressable
          accessibilityRole="button"
          onPress={onAction}
          className="min-h-9 justify-center"
          hitSlop={6}
        >
          <Text className="text-xs font-bold text-homefix-primary">{actionLabel}</Text>
        </Pressable>
      ) : null}
    </View>
  );
}
