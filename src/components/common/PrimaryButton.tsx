import { ActivityIndicator, Pressable, Text } from "react-native";
import { colors } from "../../constants/design-system";

type PrimaryButtonProps = {
  title: string;
  onPress: () => void;
  disabled?: boolean;
  loading?: boolean;
  variant?: "primary" | "outline";
};

export function PrimaryButton({
  title,
  onPress,
  disabled = false,
  loading = false,
  variant = "primary",
}: PrimaryButtonProps) {
  const isDisabled = disabled || loading;
  const isPrimary = variant === "primary";

  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ disabled: isDisabled, busy: loading }}
      disabled={isDisabled}
      onPress={onPress}
      className={`min-h-[52px] items-center justify-center rounded-homefix-md px-4 ${
        isPrimary
          ? "bg-homefix-primary"
          : "border border-homefix-border bg-homefix-surface"
      } ${isDisabled ? "opacity-[0.55]" : ""}`}
      style={({ pressed }) =>
        pressed && !isDisabled ? { opacity: 0.82 } : undefined
      }
    >
      {loading ? (
        <ActivityIndicator color={isPrimary ? colors.surface : colors.primary} />
      ) : (
        <Text
          className={`text-base font-bold ${
            isPrimary ? "text-homefix-surface" : "text-homefix-primary"
          }`}
        >
          {title}
        </Text>
      )}
    </Pressable>
  );
}
