import type { ReactNode } from "react";
import {
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  Text,
  View,
} from "react-native";
import { SafeAreaView, type Edge } from "react-native-safe-area-context";
import { useSegments } from "expo-router";

type CustomerScreenProps = {
  children: ReactNode;
  title?: string;
  subtitle?: string;
  onBack?: () => void;
  scroll?: boolean;
};

export function CustomerScreen({
  children,
  title,
  subtitle,
  onBack,
  scroll = true,
}: CustomerScreenProps) {
  const segments = useSegments();
  const inTabNavigator = segments.join("/").includes("(tabs)");
  const safeAreaEdges: Edge[] = inTabNavigator
    ? ["top", "left", "right"]
    : ["top", "left", "right", "bottom"];

  const content = (
    <>
      {onBack ? (
        <Pressable
          accessibilityLabel="Go back"
          accessibilityRole="button"
          onPress={onBack}
          className="mb-2 min-h-10 flex-row items-center gap-1 self-start"
          hitSlop={8}
        >
          <Text className="text-[28px] leading-8 text-homefix-navy">‹</Text>
          <Text className="text-sm font-semibold text-homefix-navy">Back</Text>
        </Pressable>
      ) : null}
      {title ? (
        <View className="mb-4 gap-1">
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
    </>
  );

  return (
    <SafeAreaView
      className="flex-1 bg-homefix-background"
      edges={safeAreaEdges}
    >
      <KeyboardAvoidingView
        className="flex-1"
        behavior={Platform.OS === "ios" ? "padding" : "height"}
      >
        {scroll ? (
          <ScrollView
            className="flex-1"
            contentContainerClassName="mx-auto w-full max-w-[760px] flex-grow px-4 pt-2 pb-8"
            keyboardShouldPersistTaps="handled"
          >
            {content}
          </ScrollView>
        ) : (
          <View className="mx-auto w-full max-w-[760px] flex-1 px-4 pt-2 pb-8">
            {content}
          </View>
        )}
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}
