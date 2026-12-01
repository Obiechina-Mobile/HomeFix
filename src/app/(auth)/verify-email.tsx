import { useCallback, useEffect, useRef, useState } from "react";
import { router, useLocalSearchParams } from "expo-router";
import * as Linking from "expo-linking";
import { Text } from "react-native";
import { AuthLink } from "../../components/common/AuthLink";
import { AuthScreen } from "../../components/common/AuthScreen";
import { DemoNotice } from "../../components/common/DemoNotice";
import { PrimaryButton } from "../../components/common/PrimaryButton";
import { TextField } from "../../components/common/TextField";
import {
  getAuthenticatedAccountRole,
  useDemoSession,
} from "../../features/demo-session/DemoSessionProvider";
import { supabase } from "../../lib/supabase";
import { isAccountRole } from "../../utils/auth-validation";
import { parseAuthDeepLink } from "../../utils/auth-deep-link";
import type { AccountRole } from "../../types/auth";

export default function VerifyEmailScreen() {
  const authUrl = Linking.useURL();
  const params = useLocalSearchParams<{ email?: string; role?: string }>();
  const email = typeof params.email === "string" ? params.email : "";
  const expectedRole = isAccountRole(params.role) ? params.role : null;
  const { setAccount } = useDemoSession();
  const [code, setCode] = useState("");
  const [codeError, setCodeError] = useState<string>();
  const [authError, setAuthError] = useState<string>();
  const [message, setMessage] = useState<string>();
  const [isVerifying, setIsVerifying] = useState(false);
  const [isResending, setIsResending] = useState(false);
  const handledAuthUrl = useRef("");

  const completeVerification = useCallback(async (user: {
    id: string;
    email?: string;
    user_metadata: Record<string, unknown>;
  }) => {
    let actualRole: AccountRole | null;
    try {
      actualRole = await getAuthenticatedAccountRole(user.id);
    } catch (roleError) {
      const { error: signOutError } = await supabase.auth.signOut();
      throw new Error(
        signOutError
          ? `Email confirmed, but the account role could not be verified and sign-out failed: ${signOutError.message}`
          : roleError instanceof Error
            ? `Email confirmed, but the account role could not be verified: ${roleError.message}`
            : "Email confirmed, but the account role could not be verified.",
      );
    }
    if (!actualRole || (expectedRole && actualRole !== expectedRole)) {
      const { error: signOutError } = await supabase.auth.signOut();
      throw new Error(
        signOutError
          ? "Email confirmed, but this account's role could not be verified and sign-out failed. Contact support."
          : "Email confirmed, but this account does not have the expected customer or provider role. Contact support.",
      );
    }

    const fullName = user.user_metadata.full_name;
    const phone = user.user_metadata.phone;
    setAccount({
      role: actualRole,
      fullName: typeof fullName === "string" ? fullName : "",
      email: user.email ?? email.trim(),
      phone: typeof phone === "string" ? phone : "",
    });
    router.replace(
      actualRole === "customer"
        ? "/(customer)/(tabs)/home"
        : "/(provider)/onboarding",
    );
  }, [email, expectedRole, setAccount]);

  useEffect(() => {
    if (!authUrl || handledAuthUrl.current === authUrl) return;
    let active = true;
    handledAuthUrl.current = authUrl;
    void (async () => {
      try {
        const tokens = parseAuthDeepLink(authUrl);
        if (tokens.type !== "signup") return;
        if (tokens.tokenHash) {
          const { data, error } = await supabase.auth.verifyOtp({
            token_hash: tokens.tokenHash,
            type: "signup",
          });
          if (error) throw error;
          if (!data.user || !data.session) {
            throw new Error("The confirmation link did not create an active session.");
          }
          if (active) await completeVerification(data.user);
          return;
        }
        if (tokens.accessToken && tokens.refreshToken) {
          const { data, error } = await supabase.auth.setSession({
            access_token: tokens.accessToken,
            refresh_token: tokens.refreshToken,
          });
          if (error) throw error;
          if (!data.user || !data.session) {
            throw new Error("The confirmation link did not create an active session.");
          }
          if (active) await completeVerification(data.user);
        }
      } catch (linkError) {
        if (active) {
          setAuthError(
            linkError instanceof Error
              ? linkError.message
              : "The confirmation link could not be verified.",
          );
        }
      }
    })();
    return () => { active = false; };
  }, [authUrl, completeVerification]);

  async function handleVerify() {
    if (!/^\d{6}$/.test(code)) {
      setCodeError("Enter the 6-digit signup code.");
      setMessage(undefined);
      return;
    }
    if (!email.trim()) {
      setAuthError("The registration email is missing. Please return to sign up.");
      return;
    }

    setCodeError(undefined);
    setAuthError(undefined);
    setMessage(undefined);
    setIsVerifying(true);
    try {
      const { data, error } = await supabase.auth.verifyOtp({
        email: email.trim(),
        token: code,
        type: "signup",
      });
      if (error) {
        setAuthError(error.message);
        return;
      }
      if (!data.session || !data.user) {
        setAuthError(
          "Email confirmation did not create an active session. Please try again or log in.",
        );
        return;
      }

      await completeVerification(data.user);
    } catch (verificationError) {
      setAuthError(
        verificationError instanceof Error
          ? verificationError.message
          : "Unable to verify the code. Check your connection and try again.",
      );
    } finally {
      setIsVerifying(false);
    }
  }

  async function handleResend() {
    if (isResending) {
      return;
    }
    if (!email.trim()) {
      setAuthError("The registration email is missing. Please return to sign up.");
      return;
    }

    setAuthError(undefined);
    setCodeError(undefined);
    setMessage(undefined);
    setIsResending(true);
    try {
      const { error } = await supabase.auth.resend({
        type: "signup",
        email: email.trim(),
        options: {
          emailRedirectTo: Linking.createURL("/(auth)/verify-email", {
            queryParams: { email: email.trim(), role: params.role ?? "" },
          }),
        },
      });
      if (error) {
        setAuthError(error.message);
        return;
      }

      setMessage(
        "The resend request was accepted. Email delivery depends on the Supabase Auth email configuration.",
      );
    } catch {
      setAuthError("Unable to request another code. Check your connection and try again.");
    } finally {
      setIsResending(false);
    }
  }

  return (
    <AuthScreen
      title="Verify your email"
      subtitle={
        email
          ? `Enter the signup confirmation code for ${email}.`
          : "Use the email address from signup to complete confirmation."
      }
      onBack={() => router.back()}
    >
      <DemoNotice
        title="Email confirmation required"
        message={`Your ${expectedRole === "worker" ? "provider" : "customer"} account is waiting for email confirmation. Enter the signup code or open the link sent to your email. Email delivery depends on Supabase Auth configuration.`}
      />
      <TextField
        label="6-digit code"
        placeholder="000000"
        value={code}
        onChangeText={(value) => setCode(value.replace(/\D/g, "").slice(0, 6))}
        keyboardType="number-pad"
        autoCapitalize="none"
        maxLength={6}
        error={codeError}
      />
      <PrimaryButton
        title="Verify email"
        onPress={handleVerify}
        loading={isVerifying}
      />
      {authError ? (
        <Text className="mt-2 text-xs text-homefix-error">{authError}</Text>
      ) : null}
      {message ? <DemoNotice title="Confirmation status" message={message} /> : null}
      <AuthLink
        label={isResending ? "Requesting another code..." : "Resend confirmation code"}
        align="center"
        onPress={handleResend}
      />
      <AuthLink
        label="Return to log in"
        align="center"
        onPress={() => router.replace("/(auth)/login")}
      />
    </AuthScreen>
  );
}
