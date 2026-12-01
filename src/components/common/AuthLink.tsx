import { Pressable, Text } from "react-native";

type AuthLinkProps = {
  label: string;
  onPress: () => void;
  align?: "left" | "center" | "right";
};

export function AuthLink({ label, onPress, align = "left" }: AuthLinkProps) {
  return (
    <Pressable
      accessibilityRole="button"
      onPress={onPress}
      className={`min-h-10 justify-center self-start py-1 ${
        align === "center"
          ? "self-center"
          : align === "right"
            ? "self-end"
            : ""
      }`}
      hitSlop={6}
    >
      <Text className="text-sm font-bold text-homefix-primary">{label}</Text>
    </Pressable>
  );
}
