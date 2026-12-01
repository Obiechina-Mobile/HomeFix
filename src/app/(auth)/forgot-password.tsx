import { useState } from "react";
import { router } from "expo-router";
import { AuthLink } from "../../components/common/AuthLink";
import { AuthScreen } from "../../components/common/AuthScreen";
import { DemoNotice } from "../../components/common/DemoNotice";
import { PrimaryButton } from "../../components/common/PrimaryButton";
import { TextField } from "../../components/common/TextField";
import { validateEmail } from "../../utils/auth-validation";
import { supabase } from "../../lib/supabase";
import * as Linking from "expo-linking";

export default function ForgotPasswordScreen() {
  const [email, setEmail] = useState("");
  const [emailError, setEmailError] = useState<string>();
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [showStatus, setShowStatus] = useState(false);
  const [statusMessage, setStatusMessage] = useState("");

  async function handleContinue() {
    const error = validateEmail(email);
    setEmailError(error);
    if (error) {
      setShowStatus(false);
      return;
    }

    setIsSubmitting(true);
    setShowStatus(false);
    try {
      const redirectTo = Linking.createURL("/(auth)/reset-password");
      const { error } = await supabase.auth.resetPasswordForEmail(
        email.trim(),
        { redirectTo },
      );
      if (error) throw error;
      setStatusMessage(
        "If this email has an account, Supabase has sent a password reset link.",
      );
      setShowStatus(true);
    } catch (resetError) {
      setStatusMessage(
        resetError instanceof Error
          ? resetError.message
          : "The password reset email could not be sent.",
      );
      setShowStatus(true);
    } finally {
      setIsSubmitting(false);
    }
  }

  return (
    <AuthScreen
      title="Forgot password?"
      subtitle="Enter your email to receive a secure password reset link."
      onBack={() => router.back()}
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
      {showStatus ? (
        <DemoNotice title="Password reset" message={statusMessage} />
      ) : (
        <DemoNotice
          title="Secure reset"
          message="Supabase may send a reset email. The message does not confirm whether an account exists."
        />
      )}
      <PrimaryButton
        title="Continue"
        onPress={handleContinue}
        loading={isSubmitting}
      />
      <AuthLink
        label="Return to log in"
        align="center"
        onPress={() => router.replace("/(auth)/login")}
      />
    </AuthScreen>
  );
}
