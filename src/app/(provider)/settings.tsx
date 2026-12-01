import { useState } from "react";
import { router } from "expo-router";
import { Text, View } from "react-native";
import { PrimaryButton } from "../../components/common/PrimaryButton";
import { TextField } from "../../components/common/TextField";
import { ProviderScreen } from "../../components/provider/ProviderScreen";
import { DemoNotice } from "../../components/common/DemoNotice";
import { supabase } from "../../lib/supabase";
import { validatePassword } from "../../utils/auth-validation";

export default function ProviderSettingsScreen() {
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  const [isSaving, setIsSaving] = useState(false);

  async function changePassword() {
    const validationError = validatePassword(password);
    if (validationError) {
      setError(validationError);
      setMessage("");
      return;
    }
    if (password !== confirmPassword) {
      setError("The new password and confirmation do not match.");
      setMessage("");
      return;
    }
    setError("");
    setMessage("");
    setIsSaving(true);
    try {
      const { error: authError } = await supabase.auth.updateUser({ password });
      if (authError) throw authError;
      setPassword("");
      setConfirmPassword("");
      setMessage("Your password was changed successfully.");
    } catch (saveError) {
      setError(
        saveError instanceof Error
          ? saveError.message
          : "Your password could not be changed.",
      );
    } finally {
      setIsSaving(false);
    }
  }

  return (
    <ProviderScreen
      title="Account settings"
      subtitle="Manage your secure sign-in details."
      onBack={() => router.back()}
    >
      <View className="mb-3 rounded-homefix-lg border border-homefix-border bg-homefix-surface p-4">
        <Text className="text-sm font-bold text-homefix-navy">
          In-app notifications
        </Text>
        <Text className="mt-2 text-xs leading-[18px] text-homefix-muted">
          Booking, message, and verification updates are delivered in the app.
          Push notifications and notification preferences are not available.
        </Text>
      </View>
      <View className="gap-3 rounded-homefix-lg border border-homefix-border bg-homefix-surface p-4">
        <Text className="text-sm font-bold text-homefix-navy">Change password</Text>
        <DemoNotice
          title="Secure account update"
          message="Your authenticated Supabase session is required. Use a unique password with at least eight characters, including uppercase, lowercase, and a number."
        />
        <TextField
          label="New password"
          value={password}
          onChangeText={setPassword}
          secure
          autoCapitalize="none"
        />
        <TextField
          label="Confirm new password"
          value={confirmPassword}
          onChangeText={setConfirmPassword}
          secure
          autoCapitalize="none"
        />
        {error ? (
          <Text accessibilityRole="alert" className="text-sm text-homefix-error">
            {error}
          </Text>
        ) : null}
        {message ? (
          <Text className="text-sm font-semibold text-homefix-success">{message}</Text>
        ) : null}
        <PrimaryButton
          title="Change password"
          onPress={() => void changePassword()}
          loading={isSaving}
        />
      </View>
    </ProviderScreen>
  );
}
