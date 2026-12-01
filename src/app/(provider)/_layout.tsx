import { Redirect, router, Stack } from "expo-router";
import { ActivityIndicator, Pressable, Text, View } from "react-native";
import { colors } from "../../constants/design-system";
import { ProviderDemoProvider } from "../../features/provider/ProviderDemoProvider";
import { useDemoSession } from "../../features/demo-session/DemoSessionProvider";

export default function ProviderLayout() {
  const {
    account,
    authenticatedAccount,
    authenticatedRole,
    authRoleError,
    isAuthReady,
    isSupabaseAuthenticated,
  } = useDemoSession();
  if (!isAuthReady) {
    return (
      <View className="flex-1 items-center justify-center bg-homefix-background px-6">
        <ActivityIndicator color={colors.primary} />
        <Text className="mt-3 text-center text-sm text-homefix-muted">
          Verifying your provider account...
        </Text>
      </View>
    );
  }

  if (authRoleError) {
    return (
      <View className="flex-1 items-center justify-center bg-homefix-background px-6">
        <Text className="text-center text-sm text-homefix-error">{authRoleError}</Text>
        <Text className="mt-2 text-center text-sm text-homefix-muted">
          Return to login and try again.
        </Text>
        <Pressable
          accessibilityRole="button"
          onPress={() => router.replace("/(auth)/login")}
          className="mt-3 min-h-11 justify-center rounded-full bg-homefix-primary px-4"
        >
          <Text className="text-sm font-bold text-homefix-surface">Go to login</Text>
        </Pressable>
      </View>
    );
  }

  if (
    !isSupabaseAuthenticated ||
    authenticatedRole !== "worker" ||
    !authenticatedAccount ||
    !account ||
    account.role !== "worker" ||
    account.email !== authenticatedAccount.email
  ) {
    return (
      <Redirect
        href={
          isSupabaseAuthenticated && authenticatedRole === "customer"
            ? "/(customer)/(tabs)/home"
            : "/"
        }
      />
    );
  }

  const accountKey = `${account.role}:${account.email}:${account.isSampleAccount ? "sample" : "registered"}`;

  return (
    <ProviderDemoProvider key={accountKey}>
      <Stack screenOptions={{ headerShown: false }} />
    </ProviderDemoProvider>
  );
}
