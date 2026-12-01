import { Redirect, router, Stack } from "expo-router";
import { ActivityIndicator, Pressable, Text, View } from "react-native";
import { colors } from "../../constants/design-system";
import { CustomerDemoProvider } from "../../features/customer/CustomerDemoProvider";
import { useDemoSession } from "../../features/demo-session/DemoSessionProvider";

export default function CustomerLayout() {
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
          Restoring your account...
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
    authenticatedRole !== "customer" ||
    !authenticatedAccount ||
    !account ||
    account.role !== "customer" ||
    account.email !== authenticatedAccount.email
  ) {
    return (
      <Redirect
        href={
          isSupabaseAuthenticated && authenticatedRole === "worker"
            ? "/(provider)/(tabs)/dashboard"
            : "/"
        }
      />
    );
  }

  return (
    <CustomerDemoProvider key={`${account.role}:${account.email}`}>
      <Stack screenOptions={{ headerShown: false }} />
    </CustomerDemoProvider>
  );
}
