import { useEffect, useRef, useState } from "react";
import { router } from "expo-router";
import * as Linking from "expo-linking";
import { AuthLink } from "../../components/common/AuthLink";
import { AuthScreen } from "../../components/common/AuthScreen";
import { DemoNotice } from "../../components/common/DemoNotice";
import { PrimaryButton } from "../../components/common/PrimaryButton";
import { TextField } from "../../components/common/TextField";
import { validatePassword } from "../../utils/auth-validation";
import { supabase } from "../../lib/supabase";
import { parseAuthDeepLink } from "../../utils/auth-deep-link";

export default function ResetPasswordScreen() {
  const authUrl = Linking.useURL();
  const handledAuthUrl = useRef("");
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [passwordError, setPasswordError] = useState<string>();
  const [confirmError, setConfirmError] = useState<string>();
  const [message, setMessage] = useState<string>();
  const [resetSucceeded, setResetSucceeded] = useState(false);
  const [isVerifyingLink, setIsVerifyingLink] = useState(false);

  const [isSubmitting, setIsSubmitting] = useState(false);

  useEffect(() => {
    if (!authUrl || handledAuthUrl.current === authUrl) return;
    handledAuthUrl.current = authUrl;
    let active = true;
    void (async () => {
      try {
        const tokens = parseAuthDeepLink(authUrl);
        if (tokens.type !== "recovery") return;
        if (tokens.tokenHash) {
          setIsVerifyingLink(true);
          const { error } = await supabase.auth.verifyOtp({
            token_hash: tokens.tokenHash,
            type: "recovery",
          });
          if (error) throw error;
        } else if (tokens.accessToken && tokens.refreshToken) {
          setIsVerifyingLink(true);
          const { error } = await supabase.auth.setSession({
            access_token: tokens.accessToken,
            refresh_token: tokens.refreshToken,
          });
          if (error) throw error;
        } else {
          return;
        }
        if (active) setMessage("Reset link verified. Choose a new password.");
      } catch (verificationError) {
        if (active) {
          setMessage(
            verificationError instanceof Error
              ? verificationError.message
              : "The password reset link could not be verified.",
          );
        }
      } finally {
        if (active) setIsVerifyingLink(false);
      }
    })();
    return () => { active = false; };
  }, [authUrl]);

  async function handleReset() {
    const nextPasswordError = validatePassword(password);
    const nextConfirmError =
      confirmPassword && confirmPassword === password
        ? undefined
        : "Enter the same password again.";
    setPasswordError(nextPasswordError);
    setConfirmError(nextConfirmError);
    setMessage(undefined);
    setResetSucceeded(false);
    if (nextPasswordError || nextConfirmError) return;
    setIsSubmitting(true);
    try {
      const { data, error } = await supabase.auth.getSession();
      if (error) throw error;
      if (!data.session) {
        throw new Error("Open this screen from a valid, recent password reset link.");
      }
      const { error: updateError } = await supabase.auth.updateUser({
        password,
      });
      if (updateError) throw updateError;
      setResetSucceeded(true);
      const { error: signOutError } = await supabase.auth.signOut();
      setMessage(
        signOutError
          ? `Your password was changed, but the recovery session could not be ended: ${signOutError.message}`
          : "Your password was changed successfully.",
      );
    } catch (resetError) {
      setMessage(
        resetError instanceof Error
          ? resetError.message
          : "Your password could not be changed.",
      );
    } finally {
      setIsSubmitting(false);
    }
  }

  return (
    <AuthScreen
      title="Create a new password"
      subtitle="Choose a new password for your verified recovery session."
      onBack={() => router.back()}
    >
      <DemoNotice
        title="Verified reset required"
        message={
          isVerifyingLink
            ? "Verifying your password reset link..."
            : "Open this screen from the reset link sent to your email. The link must still be valid."
        }
      />
      <TextField
        label="New password"
        placeholder="At least 8 characters"
        value={password}
        onChangeText={setPassword}
        secure
        error={passwordError}
      />
      <TextField
        label="Confirm new password"
        placeholder="Enter your password again"
        value={confirmPassword}
        onChangeText={setConfirmPassword}
        secure
        error={confirmError}
      />
      <PrimaryButton
        title="Change password"
        onPress={handleReset}
        loading={isSubmitting}
      />
      {message ? (
        <DemoNotice
          title={resetSucceeded ? "Password changed" : "Reset unavailable"}
          message={message}
        />
      ) : null}
      <AuthLink
        label="Return to log in"
        align="center"
        onPress={() => router.replace("/(auth)/login")}
      />
    </AuthScreen>
  );
}
