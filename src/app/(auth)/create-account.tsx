import { useState } from "react";
import { router, useLocalSearchParams } from "expo-router";
import * as Linking from "expo-linking";
import { Pressable, Text, View } from "react-native";
import { AuthLink } from "../../components/common/AuthLink";
import { AuthScreen } from "../../components/common/AuthScreen";
import { DemoNotice } from "../../components/common/DemoNotice";
import { PrimaryButton } from "../../components/common/PrimaryButton";
import { TextField } from "../../components/common/TextField";
import type { AccountRole } from "../../types/auth";
import {
  getAuthenticatedAccountRole,
  useDemoSession,
} from "../../features/demo-session/DemoSessionProvider";
import { supabase } from "../../lib/supabase";
import {
  isAccountRole,
  validateEmail,
  validateName,
  validatePassword,
  validatePhone,
} from "../../utils/auth-validation";

type FieldErrors = Partial<
  Record<"name" | "email" | "phone" | "password" | "confirmPassword" | "terms", string>
>;

export default function CreateAccountScreen() {
  const params = useLocalSearchParams<{ role?: string }>();
  const role = isAccountRole(params.role) ? params.role : null;
  const { setAccount } = useDemoSession();
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [phone, setPhone] = useState("");
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [acceptedTerms, setAcceptedTerms] = useState(false);
  const [errors, setErrors] = useState<FieldErrors>({});
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState<string>();

  async function completeSignup(
    user: { id: string; email?: string; user_metadata: Record<string, unknown> },
    expectedRole: AccountRole,
    fallbackName: string,
    fallbackPhone: string,
  ) {
    let actualRole: AccountRole | null;
    try {
      actualRole = await getAuthenticatedAccountRole(user.id);
    } catch (error) {
      const { error: signOutError } = await supabase.auth.signOut();
      throw new Error(
        signOutError
          ? `Account type verification failed and sign-out failed: ${signOutError.message}`
          : error instanceof Error
            ? `Account type verification failed: ${error.message}`
            : "Account type verification failed.",
      );
    }
    if (!actualRole || actualRole !== expectedRole) {
      const { error: signOutError } = await supabase.auth.signOut();
      throw new Error(
        signOutError
          ? "The account type could not be verified and sign-out failed. Contact support."
          : "The account does not have the selected customer or provider type. Contact support.",
      );
    }

    const fullName = user.user_metadata.full_name;
    const phoneNumber = user.user_metadata.phone;
    setAccount({
      role: actualRole,
      fullName: typeof fullName === "string" ? fullName : fallbackName,
      email: user.email ?? email.trim(),
      phone: typeof phoneNumber === "string" ? phoneNumber : fallbackPhone,
    });
    router.replace(
      actualRole === "customer"
        ? "/(customer)/(tabs)/home"
        : "/(provider)/onboarding",
    );
  }

  async function handleCreateAccount() {
    const nextErrors: FieldErrors = {
      name: validateName(name),
      email: validateEmail(email),
      phone: validatePhone(phone),
      password: validatePassword(password),
      confirmPassword:
        confirmPassword === password && confirmPassword
          ? undefined
          : "Enter the same password again.",
      terms: acceptedTerms ? undefined : "Review and accept the HomeFix terms before continuing.",
    };
    setErrors(nextErrors);
    setSubmitError(undefined);
    if (Object.values(nextErrors).some(Boolean)) {
      return;
    }
    if (!role) {
      return;
    }

    setIsSubmitting(true);
    try {
      if (role === "customer") {
        const { data, error } = await supabase.auth.signUp({
          email: email.trim(),
          password,
          options: {
            emailRedirectTo: Linking.createURL("/(auth)/verify-email", {
              queryParams: { email: email.trim(), role },
            }),
            data: {
              account_type: "customer",
              full_name: name.trim(),
              phone: phone.trim(),
            },
          },
        });
        if (error) {
          setSubmitError(error.message);
          return;
        }
        if (!data.user) {
          setSubmitError("Supabase did not return a user. Please try again.");
          return;
        }

        if (!data.session) {
          router.replace({
            pathname: "/(auth)/verify-email",
            params: { email: data.user.email ?? email.trim(), role },
          });
          return;
        }

        await completeSignup(data.user, role, name.trim(), phone.trim());
        return;
      }

      const { data, error } = await supabase.auth.signUp({
        email: email.trim(),
        password,
        options: {
          emailRedirectTo: Linking.createURL("/(auth)/verify-email", {
            queryParams: { email: email.trim(), role },
          }),
          data: {
            account_type: "provider",
            full_name: name.trim(),
            phone: phone.trim(),
          },
        },
      });
      if (error) {
        setSubmitError(error.message);
        return;
      }
      if (!data.user) {
        setSubmitError("Supabase did not return a user. Please try again.");
        return;
      }
      if (!data.session) {
        router.replace({
          pathname: "/(auth)/verify-email",
          params: { email: data.user.email ?? email.trim(), role },
        });
        return;
      }

      await completeSignup(data.user, role, name.trim(), phone.trim());
    } catch (error) {
      setSubmitError(
        error instanceof Error
          ? error.message
          : "Unable to create your account. Please check your connection and try again.",
      );
    } finally {
      setIsSubmitting(false);
    }
  }

  if (!role) {
    return (
      <AuthScreen
        title="Choose an account type"
        subtitle="Select how you plan to use HomeFix."
        onBack={() => router.replace("/(auth)/choose-account")}
      >
        <PrimaryButton
          title="Choose account type"
          onPress={() => router.replace("/(auth)/choose-account")}
        />
      </AuthScreen>
    );
  }

  const roleTitle: Record<AccountRole, string> = {
    customer: "Customer account",
    worker: "Service Provider account",
  };

  return (
    <AuthScreen
      title="Create your account"
      subtitle={`Set up the login details for your ${roleTitle[role].toLowerCase()}.`}
      onBack={() => router.back()}
    >
      <View className="mb-4 self-start rounded-full bg-homefix-primary-soft px-3 py-1">
        <Text className="text-xs font-bold text-homefix-primary">
          {roleTitle[role]}
        </Text>
      </View>
      <TextField
        label="Full name"
        placeholder="Enter your full name"
        value={name}
        onChangeText={setName}
        autoCapitalize="words"
        error={errors.name}
      />
      <TextField
        label="Email address"
        placeholder="you@example.com"
        value={email}
        onChangeText={setEmail}
        keyboardType="email-address"
        autoCapitalize="none"
        autoCorrect={false}
        error={errors.email}
      />
      <TextField
        label="Phone number"
        placeholder="+234 800 000 0000"
        value={phone}
        onChangeText={setPhone}
        keyboardType="phone-pad"
        error={errors.phone}
      />
      <TextField
        label="Password"
        placeholder="At least 8 characters"
        value={password}
        onChangeText={setPassword}
        secure
        error={errors.password}
      />
      <TextField
        label="Confirm password"
        placeholder="Enter your password again"
        value={confirmPassword}
        onChangeText={setConfirmPassword}
        secure
        error={errors.confirmPassword}
      />
      <View className="mt-1 flex-row items-center gap-2">
        <Pressable
          accessibilityRole="checkbox"
          accessibilityState={{ checked: acceptedTerms }}
          onPress={() => setAcceptedTerms((accepted) => !accepted)}
          className={`h-6 w-6 items-center justify-center rounded-homefix-sm border ${
            acceptedTerms
              ? "border-homefix-primary bg-homefix-primary"
              : "border-homefix-border bg-homefix-surface"
          }`}
        >
          {acceptedTerms ? (
            <Text className="text-sm font-extrabold text-homefix-surface">✓</Text>
          ) : null}
        </Pressable>
        <Text className="flex-1 text-sm text-homefix-navy">
          I have read the information below.
        </Text>
      </View>
      {errors.terms ? (
        <Text className="mt-1 text-xs text-homefix-error">{errors.terms}</Text>
      ) : null}
      <View className="mb-3 flex-row flex-wrap gap-3">
        <AuthLink
          label="Terms & Conditions"
          onPress={() => router.push("/(auth)/terms")}
        />
        <AuthLink
          label="Privacy Policy"
          onPress={() => router.push("/(auth)/privacy")}
        />
      </View>
      <DemoNotice
        title={role === "customer" ? "Customer account" : "Provider account"}
        message={
          role === "customer"
            ? "Your account is registered with Supabase Auth. If email confirmation is enabled, verify your address before continuing."
            : "Your provider account and profile use Supabase. Provider visibility requires identity approval and admin publication."
        }
      />
      {submitError ? (
        <Text className="mb-3 text-xs text-homefix-error">{submitError}</Text>
      ) : null}
      <PrimaryButton
        title={role === "customer" ? "Create customer account" : "Continue to provider setup"}
        onPress={handleCreateAccount}
        loading={isSubmitting}
      />
      <AuthLink
        label="Already have an account? Log in"
        align="center"
        onPress={() => router.push("/(auth)/login")}
      />
    </AuthScreen>
  );
}
