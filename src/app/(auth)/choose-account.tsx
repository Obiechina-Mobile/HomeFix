import { useState } from "react";
import { router } from "expo-router";
import { Pressable, Text, View } from "react-native";
import { AuthScreen } from "../../components/common/AuthScreen";
import { PrimaryButton } from "../../components/common/PrimaryButton";
import type { AccountRole } from "../../types/auth";

export default function ChooseAccountScreen() {
  const [selectedRole, setSelectedRole] = useState<AccountRole | null>(null);

  return (
    <AuthScreen
      title="How will you use HomeFix?"
      subtitle="Choose the account type that best describes you."
      onBack={() => router.replace("/")}
    >
      <View className="mb-6 gap-3">
        <RoleOption
          selected={selectedRole === "customer"}
          title="I need a service"
          description="Find and book help for your home."
          symbol="C"
          onPress={() => setSelectedRole("customer")}
        />
        <RoleOption
          selected={selectedRole === "worker"}
          title="I offer services"
          description="Create a professional service-provider account."
          symbol="P"
          onPress={() => setSelectedRole("worker")}
        />
      </View>
      <PrimaryButton
        title="Continue to account creation"
        disabled={selectedRole === null}
        onPress={() => {
          if (selectedRole) {
            router.push({
              pathname: "/(auth)/create-account",
              params: { role: selectedRole },
            });
          }
        }}
      />
      <Text className="mt-4 text-center text-xs leading-[18px] text-homefix-muted">
        This demo only carries your selection to the next screen. It does not create an account.
      </Text>
    </AuthScreen>
  );
}

function RoleOption({
  selected,
  title,
  description,
  symbol,
  onPress,
}: {
  selected: boolean;
  title: string;
  description: string;
  symbol: string;
  onPress: () => void;
}) {
  return (
    <Pressable
      accessibilityRole="radio"
      accessibilityState={{ selected }}
      onPress={onPress}
      className={`min-h-[104px] flex-row items-center gap-3 rounded-homefix-lg border p-4 ${
        selected
          ? "border-homefix-primary bg-homefix-primary-soft"
          : "border-homefix-border bg-homefix-surface"
      }`}
    >
      <View
        className={`h-12 w-12 items-center justify-center rounded-homefix-md ${
          selected ? "bg-homefix-primary" : "bg-homefix-background"
        }`}
      >
        <Text
          className={`text-xl font-extrabold ${
            selected ? "text-homefix-surface" : "text-homefix-primary"
          }`}
        >
          {symbol}
        </Text>
      </View>
      <View className="flex-1 gap-1">
        <Text className="text-base font-bold text-homefix-navy">{title}</Text>
        <Text className="text-xs leading-[17px] text-homefix-muted">
          {description}
        </Text>
      </View>
      <View
        className={`h-[22px] w-[22px] items-center justify-center rounded-full border-2 ${
          selected ? "border-homefix-primary" : "border-homefix-border"
        }`}
      >
        {selected ? (
          <View className="h-2.5 w-2.5 rounded-full bg-homefix-primary" />
        ) : null}
      </View>
    </Pressable>
  );
}
