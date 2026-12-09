import { Pressable, StyleSheet, Text, View } from "react-native";
import { MaterialCommunityIcons } from "@expo/vector-icons";
import { BackLink, Screen } from "../ui/Screen";
import { useTheme } from "../ui/theme";
import type { GoogleProfile } from "../../../shared/googleAuth";

export function GoogleRoleScreen({
  profile,
  onSelect,
  onCancel,
  saving,
  error,
}: {
  profile: GoogleProfile;
  onSelect: (role: "customer" | "partner") => void | Promise<void>;
  onCancel: () => void;
  saving: boolean;
  error: string;
}) {
  const { colors } = useTheme();
  return (
    <Screen>
      <BackLink label="Cancel Google sign-in" onPress={onCancel} />
      <Text style={[styles.title, { color: colors.text }]}>How would you like to use GroomX?</Text>
      <Text style={[styles.subtitle, { color: colors.muted }]}>
        Signed in as {profile.email}. Choose your account type to continue setup.
      </Text>
      {error ? <Text style={styles.error}>{error}</Text> : null}
      <Pressable
        accessibilityRole="button"
        disabled={saving}
        onPress={() => onSelect("customer")}
        style={[styles.option, { backgroundColor: colors.card, borderColor: colors.line, opacity: saving ? 0.65 : 1 }]}
      >
        <MaterialCommunityIcons name="account-outline" size={27} color={colors.accent} />
        <View style={styles.copy}>
          <Text style={[styles.optionTitle, { color: colors.text }]}>Customer</Text>
          <Text style={[styles.optionSubtitle, { color: colors.muted }]}>
            Find salons and book services.
          </Text>
        </View>
        <MaterialCommunityIcons name="chevron-right" size={24} color={colors.muted} />
      </Pressable>
      <Pressable
        accessibilityRole="button"
        disabled={saving}
        onPress={() => onSelect("partner")}
        style={[styles.option, { backgroundColor: colors.card, borderColor: colors.line, opacity: saving ? 0.65 : 1 }]}
      >
        <MaterialCommunityIcons name="storefront-outline" size={27} color={colors.accent} />
        <View style={styles.copy}>
          <Text style={[styles.optionTitle, { color: colors.text }]}>Salon Partner</Text>
          <Text style={[styles.optionSubtitle, { color: colors.muted }]}>
            Complete your shop application and submit it for review.
          </Text>
        </View>
        <MaterialCommunityIcons name="chevron-right" size={24} color={colors.muted} />
      </Pressable>
      {saving ? <Text style={[styles.subtitle, { color: colors.muted }]}>Saving your choice...</Text> : null}
    </Screen>
  );
}

const styles = StyleSheet.create({
  title: {
    fontSize: 28,
    fontWeight: "700",
    lineHeight: 34,
  },
  subtitle: {
    marginTop: 10,
    marginBottom: 24,
    fontSize: 15,
    lineHeight: 22,
  },
  error: {
    color: "#9B2C2C",
    fontSize: 14,
    lineHeight: 20,
    marginBottom: 16,
  },
  option: {
    minHeight: 86,
    flexDirection: "row",
    alignItems: "center",
    gap: 14,
    paddingHorizontal: 16,
    paddingVertical: 16,
    borderWidth: 1,
    borderRadius: 16,
    marginBottom: 14,
  },
  copy: {
    flex: 1,
  },
  optionTitle: {
    fontSize: 16,
    fontWeight: "700",
  },
  optionSubtitle: {
    marginTop: 5,
    fontSize: 14,
    lineHeight: 19,
  },
});
