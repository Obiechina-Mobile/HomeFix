import { useState } from "react";
import { router } from "expo-router";
import { Pressable, Text, View } from "react-native";
import { AuthLink } from "../../components/common/AuthLink";
import { AuthScreen } from "../../components/common/AuthScreen";
import { DemoNotice } from "../../components/common/DemoNotice";
import { PrimaryButton } from "../../components/common/PrimaryButton";
import { TextField } from "../../components/common/TextField";
import { validateEmail } from "../../utils/auth-validation";
import type { AccountRole } from "../../types/auth";
import {
  getAuthenticatedAccountRole,
  useDemoSession,
} from "../../features/demo-session/DemoSessionProvider";
import { supabase } from "../../lib/supabase";

export default function LoginScreen() {
  const {
    account,
    authRoleError,
    isSupabaseAuthenticated,
    setAccount,
  } = useDemoSession();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [emailError, setEmailError] = useState<string>();
  const [passwordError, setPasswordError] = useState<string>();
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [message, setMessage] = useState<string | undefined>(() =>
    isSupabaseAuthenticated ? authRoleError ?? undefined : undefined,
  );
  const [selectedRole, setSelectedRole] = useState<AccountRole>(
    account?.role ?? "customer",
  );

  async function handleLogin() {
    const nextEmailError = validateEmail(email);
    const nextPasswordError =
      password.length > 0 ? undefined : "Enter your password.";
    setEmailError(nextEmailError);
    setPasswordError(nextPasswordError);
    setMessage(undefined);
    if (nextEmailError || nextPasswordError) {
      return;
    }

    setIsSubmitting(true);
    try {
      const { data, error } = await supabase.auth.signInWithPassword({
        email: email.trim(),
        password,
      });

      if (error) {
        setMessage(
          error.code === "invalid_credentials" ||
            /invalid login credentials/i.test(error.message)
            ? "We couldn't find an account with those credentials. Check your email and password, or create an account."
            : error.message,
        );
        return;
      }

      if (!data.user || !data.session) {
        setMessage("Supabase did not return an authenticated session. Please try again.");
        return;
      }

      let actualRole: AccountRole | null;
      try {
        actualRole = await getAuthenticatedAccountRole(data.user.id);
      } catch (error) {
        const { error: signOutError } = await supabase.auth.signOut();
        setMessage(
          signOutError
            ? `Unable to verify your account type. Sign-out also failed: ${signOutError.message}`
            : error instanceof Error
              ? `Unable to verify your account type: ${error.message}`
              : "Unable to verify your account type. Please try again.",
        );
        return;
      }

      if (actualRole !== selectedRole) {
        const { error: signOutError } = await supabase.auth.signOut();
        const message = actualRole
          ? `This account is registered as a ${
              actualRole === "worker" ? "service provider" : "customer"
            }. Use the ${actualRole === "worker" ? "Service Provider" : "Customer"} login instead.`
          : "This account does not have a registered customer or provider role.";
        setMessage(
          signOutError
            ? `${message} We couldn't end the session: ${signOutError.message}`
            : message,
        );
        return;
      }

      const fullName = data.user.user_metadata.full_name;
      const phone = data.user.user_metadata.phone;
      setAccount({
        role: actualRole,
        fullName: typeof fullName === "string" ? fullName : "",
        email: data.user.email ?? email.trim(),
        phone: typeof phone === "string" ? phone : "",
      });
      router.replace(
        actualRole === "customer"
          ? "/(customer)/(tabs)/home"
          : "/(provider)/(tabs)/dashboard",
      );
    } catch (error) {
      setMessage(
        error instanceof Error
          ? error.message
          : "Unable to sign in. Please check your connection and try again.",
      );
    } finally {
      setIsSubmitting(false);
    }
  }

  return (
    <AuthScreen
      title="Welcome back"
      subtitle="Log in to your HomeFix account."
      onBack={() => router.replace("/")}
    >
      <TextField
        label="Email address"
        placeholder="you@example.com"
        value={email}
        onChangeText={setEmail}
        keyboardType="email-address"
        autoCapitalize="none"
        autoCorrect={false}
        error={emailError}
      />
      <TextField
        label="Password"
        placeholder="Enter your password"
        value={password}
        onChangeText={setPassword}
        secure
        error={passwordError}
      />
      <Text className="mb-2 text-sm font-bold text-homefix-navy">
        Choose your account type
      </Text>
      <View className="mb-3 flex-row gap-2">
        <RoleChoice
          label="Customer"
          selected={selectedRole === "customer"}
          onPress={() => setSelectedRole("customer")}
        />
        <RoleChoice
          label="Service Provider"
          selected={selectedRole === "worker"}
          onPress={() => setSelectedRole("worker")}
        />
      </View>
      <AuthLink
        label="Forgot password?"
        align="right"
        onPress={() => router.push("/(auth)/forgot-password")}
      />
      {message ? (
        <DemoNotice title="Sign-in status" message={message} />
      ) : (
        <DemoNotice
          title={selectedRole === "customer" ? "Customer sign-in" : "Provider sign-in"}
          message="Your credentials will be verified securely by Supabase, and access will be checked against your registered account type."
        />
      )}
      <PrimaryButton
        title={
          selectedRole === "customer"
            ? "Log in as Customer"
            : "Log in as Service Provider"
        }
        onPress={handleLogin}
        loading={isSubmitting}
      />
      <AuthLink
        label="Create a new account"
        align="center"
        onPress={() => router.push("/(auth)/choose-account")}
      />
      <AuthLink
        label="Terms & Conditions"
        align="center"
        onPress={() => router.push("/(auth)/terms")}
      />
      <AuthLink
        label="Privacy Policy"
        align="center"
        onPress={() => router.push("/(auth)/privacy")}
      />
    </AuthScreen>
  );
}

function RoleChoice({
  label,
  selected,
  onPress,
}: {
  label: string;
  selected: boolean;
  onPress: () => void;
}) {
  return (
    <Pressable
      accessibilityRole="radio"
      accessibilityState={{ selected }}
      onPress={onPress}
      className={`min-h-[46px] flex-1 items-center justify-center rounded-homefix-md border px-2 ${
        selected
          ? "border-homefix-primary bg-homefix-primary-soft"
          : "border-homefix-border bg-homefix-surface"
      }`}
    >
      <Text
        className={`text-xs font-semibold ${
          selected ? "text-homefix-primary" : "text-homefix-muted"
        }`}
      >
        {label}
      </Text>
    </Pressable>
  );
}
