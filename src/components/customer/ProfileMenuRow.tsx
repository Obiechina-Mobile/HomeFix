import { Pressable, Text, View } from "react-native";

type ProfileMenuRowProps = {
  icon: string;
  title: string;
  subtitle?: string;
  onPress: () => void;
};

export function ProfileMenuRow({
  icon,
  title,
  subtitle,
  onPress,
}: ProfileMenuRowProps) {
  return (
    <Pressable
      accessibilityRole="button"
      onPress={onPress}
      className="min-h-[68px] flex-row items-center gap-3 border-b border-homefix-border bg-homefix-surface px-3"
    >
      <View className="h-[38px] w-[38px] items-center justify-center rounded-homefix-md bg-homefix-primary-soft">
        <Text className="text-lg text-homefix-primary">{icon}</Text>
      </View>
      <View className="flex-1 gap-0.5">
        <Text className="text-sm font-semibold text-homefix-navy">{title}</Text>
        {subtitle ? (
          <Text className="text-xs text-homefix-muted">{subtitle}</Text>
        ) : null}
      </View>
      <Text className="text-2xl text-homefix-muted">›</Text>
    </Pressable>
  );
}
