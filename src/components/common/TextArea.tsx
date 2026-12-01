import { Text, TextInput, View, type TextInputProps } from "react-native";
import { colors } from "../../constants/design-system";

type TextAreaProps = Omit<TextInputProps, "style"> & {
  label: string;
  error?: string;
};

export function TextArea({ label, error, ...inputProps }: TextAreaProps) {
  return (
    <View className="mb-3 gap-1">
      <Text className="text-sm font-semibold text-homefix-navy">{label}</Text>
      <TextInput
        {...inputProps}
        accessibilityLabel={label}
        autoCapitalize={inputProps.autoCapitalize ?? "sentences"}
        autoCorrect={inputProps.autoCorrect ?? true}
        multiline
        numberOfLines={inputProps.numberOfLines ?? 4}
        placeholderTextColor={colors.muted}
        className={`min-h-[112px] rounded-homefix-md border bg-homefix-surface p-3 text-sm text-homefix-navy ${
          error ? "border-homefix-error" : "border-homefix-border"
        }`}
        textAlignVertical="top"
      />
      {error ? <Text className="text-xs text-homefix-error">{error}</Text> : null}
    </View>
  );
}
