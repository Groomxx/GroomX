import { Pressable, StyleSheet, Text } from "react-native";
import { MaterialCommunityIcons } from "@expo/vector-icons";
import { BackLink, Screen } from "../ui/Screen";
import { useTheme } from "../ui/theme";

export function GoogleAccountConflictScreen({
  message,
  credentialOnly,
  onUseExistingLogin,
  onBack,
}: {
  message: string;
  credentialOnly: boolean;
  onUseExistingLogin: () => void;
  onBack: () => void;
}) {
  const { colors } = useTheme();
  return (
    <Screen>
      <BackLink label="GroomX" onPress={onBack} />
      <MaterialCommunityIcons name="account-alert-outline" size={40} color={colors.accent} />
      <Text style={[styles.title, { color: colors.text }]}>Account already exists</Text>
      <Text style={[styles.subtitle, { color: colors.muted }]}>{message}</Text>
      <Pressable
        accessibilityRole="button"
        onPress={onUseExistingLogin}
        style={[styles.button, { backgroundColor: colors.accent }]}
      >
        <Text style={[styles.buttonText, { color: colors.accentText }]}>
          {credentialOnly ? "Continue to Admin login" : "Continue to existing account login"}
        </Text>
      </Pressable>
    </Screen>
  );
}

const styles = StyleSheet.create({
  title: {
    marginTop: 16,
    fontSize: 26,
    fontWeight: "700",
  },
  subtitle: {
    marginTop: 10,
    marginBottom: 22,
    fontSize: 15,
    lineHeight: 22,
  },
  button: {
    minHeight: 52,
    borderRadius: 14,
    paddingHorizontal: 16,
    alignItems: "center",
    justifyContent: "center",
  },
  buttonText: {
    fontSize: 15,
    fontWeight: "700",
  },
});
