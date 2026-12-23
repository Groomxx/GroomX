import { useState } from "react";
import { Pressable, StyleSheet, Text } from "react-native";
import { getUserFacingError } from "../../../shared/api";
import { PasswordInput } from "../../../shared/PasswordInput";
import { updateAccountPassword } from "../data/password";
import { BackLink, Screen } from "../ui/Screen";
import { useTheme } from "../ui/theme";

type PasswordUpdateScreenProps = {
  mode: "recovery" | "account";
  error?: string;
  onBack: () => void;
  onComplete: () => void;
};

function passwordProblem(password: string): string {
  if (password.length < 8) return "Password needs at least 8 characters.";
  if (!/[a-z]/.test(password) || !/[A-Z]/.test(password) || !/[0-9]/.test(password) || !/[^A-Za-z0-9]/.test(password)) {
    return "Password needs uppercase, lowercase, a number, and a symbol.";
  }
  return "";
}

export function PasswordUpdateScreen({
  mode,
  error: recoveryError,
  onBack,
  onComplete,
}: PasswordUpdateScreenProps) {
  const { colors } = useTheme();
  const [password, setPassword] = useState("");
  const [confirmation, setConfirmation] = useState("");
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);

  async function savePassword() {
    setError("");
    const weakness = passwordProblem(password);
    if (weakness) {
      setError(weakness);
      return;
    }
    if (password !== confirmation) {
      setError("The passwords do not match.");
      return;
    }

    setSaving(true);
    try {
      await updateAccountPassword(password);
      onComplete();
    } catch (reason) {
      setError(getUserFacingError(reason, "Could not update your password. Please try again."));
    } finally {
      setSaving(false);
    }
  }

  const title = mode === "recovery" ? "Create a new password" : "Set an email password";

  return (
    <Screen>
      <BackLink label={mode === "recovery" ? "Log in" : "Account"} onPress={onBack} />
      <Text style={[styles.title, { color: colors.text }]}>{title}</Text>
      <Text style={[styles.subtitle, { color: colors.muted }]}>
        {mode === "recovery"
          ? "Choose a secure password for your GroomX account."
          : "Create a password so you can also sign in with your email and password."}
      </Text>
      {recoveryError ? (
        <>
          <Text style={styles.error}>{recoveryError}</Text>
          <Pressable
            accessibilityRole="button"
            onPress={onBack}
            style={[styles.button, { backgroundColor: colors.accent }]}
          >
            <Text style={[styles.buttonText, { color: colors.accentText }]}>Return to log in</Text>
          </Pressable>
        </>
      ) : (
        <>
          <PasswordInput
            value={password}
            onChangeText={setPassword}
            placeholder="New password"
            placeholderTextColor={colors.muted}
            autoCapitalize="none"
            autoComplete="new-password"
            iconColor={colors.muted}
            style={[styles.input, { backgroundColor: colors.card, color: colors.text }]}
          />
          <PasswordInput
            value={confirmation}
            onChangeText={setConfirmation}
            placeholder="Confirm new password"
            placeholderTextColor={colors.muted}
            autoCapitalize="none"
            autoComplete="new-password"
            iconColor={colors.muted}
            style={[styles.input, { backgroundColor: colors.card, color: colors.text }]}
          />
          {error ? <Text style={styles.error}>{error}</Text> : null}
          <Text style={[styles.hint, { color: colors.muted }]}>
            Use 8 or more characters with uppercase, lowercase, a number, and a symbol.
          </Text>
          <Pressable
            accessibilityRole="button"
            disabled={saving}
            onPress={() => void savePassword()}
            style={[styles.button, { backgroundColor: colors.accent }, saving && styles.disabled]}
          >
            <Text style={[styles.buttonText, { color: colors.accentText }]}>
              {saving ? "Saving..." : "Save password"}
            </Text>
          </Pressable>
        </>
      )}
    </Screen>
  );
}

const styles = StyleSheet.create({
  title: {
    fontSize: 27,
    fontWeight: "800",
    marginTop: 16,
  },
  subtitle: {
    fontSize: 14,
    lineHeight: 21,
    marginTop: 6,
    marginBottom: 18,
  },
  input: {
    borderRadius: 12,
    fontSize: 15,
    marginBottom: 12,
    paddingHorizontal: 14,
    paddingVertical: 13,
  },
  hint: {
    fontSize: 12,
    lineHeight: 18,
    marginBottom: 12,
  },
  error: {
    color: "#b42318",
    fontSize: 13,
    marginBottom: 12,
  },
  button: {
    alignItems: "center",
    borderRadius: 12,
    paddingHorizontal: 16,
    paddingVertical: 14,
  },
  buttonText: {
    fontSize: 15,
    fontWeight: "700",
  },
  disabled: {
    opacity: 0.6,
  },
});
