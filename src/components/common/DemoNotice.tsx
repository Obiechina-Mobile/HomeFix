import { Text, View } from "react-native";

type DemoNoticeProps = {
  title: string;
  message: string;
};

export function DemoNotice({ title, message }: DemoNoticeProps) {
  return (
    <View
      accessibilityRole="alert"
      className="mb-4 gap-1 rounded-homefix-md border border-homefix-border bg-homefix-surface p-3"
    >
      <Text className="text-sm font-bold text-homefix-navy">{title}</Text>
      <Text className="text-sm leading-5 text-homefix-muted">{message}</Text>
    </View>
  );
}
