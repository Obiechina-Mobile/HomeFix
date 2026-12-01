import { Redirect, router } from "expo-router";
import { ActivityIndicator, Text, View } from "react-native";
import { AuthLink } from "../components/common/AuthLink";
import { AuthScreen } from "../components/common/AuthScreen";
import { BrandMark } from "../components/common/BrandMark";
import { PrimaryButton } from "../components/common/PrimaryButton";
import { colors } from "../constants/design-system";
import { useDemoSession } from "../features/demo-session/DemoSessionProvider";
import { getAuthenticatedHomeRoute } from "../utils/auth-navigation";

export default function WelcomeScreen() {
  const {
    authenticatedRole,
    isAuthReady,
    isSupabaseAuthenticated,
  } = useDemoSession();

  if (!isAuthReady) {
    return (
      <View className="flex-1 items-center justify-center bg-homefix-background">
        <ActivityIndicator color={colors.primary} />
        <Text className="mt-3 text-sm text-homefix-muted">
          Restoring your HomeFix session...
        </Text>
      </View>
    );
  }

  if (isSupabaseAuthenticated && authenticatedRole) {
    return <Redirect href={getAuthenticatedHomeRoute(authenticatedRole)} />;
  }

  if (isSupabaseAuthenticated) {
    return <Redirect href="/(auth)/login" />;
  }

  return (
    <AuthScreen>
      <View className="mb-6 mt-2">
        <BrandMark />
      </View>
      <View className="overflow-hidden rounded-homefix-xl bg-homefix-primary p-6">
        <View className="mb-5 h-[55px] w-[62px] items-center justify-end">
          <View className="absolute left-[5px] top-[12px] h-[5px] w-[35px] rotate-[-38deg] rounded-full bg-homefix-surface" />
          <View className="absolute right-0 top-[12px] h-[5px] w-[35px] rotate-[38deg] rounded-full bg-homefix-surface" />
          <View className="h-[29px] w-[38px] items-center justify-end border-[3px] border-b-0 border-homefix-surface">
            <View className="h-4 w-[9px] rounded-t-[4px] bg-homefix-surface" />
          </View>
        </View>
        <Text className="mb-2 text-xs font-bold tracking-[1.1px] text-[#DCEAFF]">
          HOME SERVICES, MADE SIMPLE
        </Text>
        <Text className="mb-2 max-w-[300px] text-[30px] font-extrabold leading-9 text-homefix-surface">
          Trusted help for your home.
        </Text>
        <Text className="text-sm leading-[21px] text-[#EAF2FF]">
          Find local professionals for repairs, installations, and everyday home
          projects.
        </Text>
      </View>
      <View className="mt-5 flex-row gap-2">
        <Feature title="Find" body="Explore home-service categories." />
        <Feature title="Choose" body="Compare local professionals." />
        <Feature title="Book" body="Keep your requests in one place." />
      </View>
      <View className="mt-6 gap-2">
        <PrimaryButton
          title="Get started"
          onPress={() => router.push("/(auth)/choose-account")}
        />
        <AuthLink
          label="Already have an account? Log in"
          align="center"
          onPress={() => router.push("/(auth)/login")}
        />
      </View>
      <View className="mt-3 flex-row items-center justify-center gap-2">
        <AuthLink
          label="Terms & Conditions"
          onPress={() => router.push("/(auth)/terms")}
        />
        <Text className="text-homefix-muted">·</Text>
        <AuthLink
          label="Privacy Policy"
          onPress={() => router.push("/(auth)/privacy")}
        />
      </View>
      <Text className="mt-2 text-center text-xs leading-[18px] text-homefix-muted">
        Registered customer and provider accounts use Supabase. Seeded demo
        data is only used for sample accounts.
      </Text>
    </AuthScreen>
  );
}

function Feature({ title, body }: { title: string; body: string }) {
  return (
    <View className="min-h-[86px] flex-1 rounded-homefix-md border border-homefix-border bg-homefix-surface p-2">
      <Text className="mb-1 text-sm font-bold text-homefix-navy">{title}</Text>
      <Text className="text-xs leading-4 text-homefix-muted">{body}</Text>
    </View>
  );
}
