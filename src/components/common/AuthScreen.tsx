import type { ReactNode } from "react";
import {
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  Text,
  View,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { BrandMark } from "./BrandMark";

type AuthScreenProps = {
  children: ReactNode;
  title?: string;
  subtitle?: string;
  onBack?: () => void;
};

export function AuthScreen({ children, title, subtitle, onBack }: AuthScreenProps) {
  return (
    <SafeAreaView
      className="flex-1 bg-homefix-background"
      edges={["top", "right", "bottom", "left"]}
    >
      <KeyboardAvoidingView
        className="flex-1"
        behavior={Platform.OS === "ios" ? "padding" : "height"}
      >
        <ScrollView
          className="flex-1"
          contentContainerClassName="mx-auto w-full max-w-[520px] flex-grow px-4 pt-3 pb-8"
          keyboardShouldPersistTaps="handled"
        >
          {onBack ? (
            <Pressable
              accessibilityLabel="Go back"
              accessibilityRole="button"
              onPress={onBack}
              className="mb-4 min-h-11 flex-row items-center gap-1 self-start"
              hitSlop={8}
            >
              <Text className="text-[30px] leading-[34px] text-homefix-navy">‹</Text>
              <Text className="text-sm font-semibold text-homefix-navy">Back</Text>
            </Pressable>
          ) : null}
          {title ? (
            <View className="mb-5 items-center">
              <BrandMark compact />
            </View>
          ) : null}
          {title ? (
            <View className="mb-6 gap-1">
              <Text className="text-2xl font-extrabold leading-[31px] text-homefix-navy">
                {title}
              </Text>
              {subtitle ? (
                <Text className="text-sm leading-[21px] text-homefix-muted">
                  {subtitle}
                </Text>
              ) : null}
            </View>
          ) : null}
          {children}
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}
