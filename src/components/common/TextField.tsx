import { useState } from "react";
import {
  Pressable,
  Text,
  TextInput,
  View,
  type TextInputProps,
} from "react-native";
import { colors } from "../../constants/design-system";

type TextFieldProps = Omit<TextInputProps, "secureTextEntry" | "style"> & {
  label: string;
  error?: string;
  secure?: boolean;
};

export function TextField({ label, error, secure = false, ...inputProps }: TextFieldProps) {
  const [passwordVisible, setPasswordVisible] = useState(false);

  return (
    <View className="mb-3 gap-1">
      <Text className="text-sm font-semibold text-homefix-navy">{label}</Text>
      <View
        className={`min-h-[52px] flex-row items-center rounded-homefix-md border bg-homefix-surface px-3 ${
          error ? "border-homefix-error" : "border-homefix-border"
        }`}
      >
        <TextInput
          {...inputProps}
          accessibilityLabel={label}
          autoCapitalize={inputProps.autoCapitalize ?? (secure ? "none" : "sentences")}
          autoCorrect={inputProps.autoCorrect ?? !secure}
          placeholderTextColor={colors.muted}
          secureTextEntry={secure && !passwordVisible}
          className="min-h-[50px] flex-1 py-2 text-sm text-homefix-navy"
        />
        {secure ? (
          <Pressable
            accessibilityLabel={passwordVisible ? "Hide password" : "Show password"}
            accessibilityRole="button"
            onPress={() => setPasswordVisible((visible) => !visible)}
            className="min-h-11 justify-center pl-2"
            hitSlop={8}
          >
            <Text className="text-xs font-bold text-homefix-primary">
              {passwordVisible ? "Hide" : "Show"}
            </Text>
          </Pressable>
        ) : null}
      </View>
      {error ? <Text className="text-xs text-homefix-error">{error}</Text> : null}
    </View>
  );
}
