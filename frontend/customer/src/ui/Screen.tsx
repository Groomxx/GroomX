import { ReactNode } from "react";
import {
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
  useWindowDimensions,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { PAGE_PADDING, pageWidth } from "./layout";
import { useTheme } from "./theme";
import { MaterialCommunityIcons } from "@expo/vector-icons";

type ScreenProps = {
  children: ReactNode;
};

export function Screen({ children }: ScreenProps) {
  const { width } = useWindowDimensions();
  const { colors } = useTheme();

  return (
    <SafeAreaView style={[styles.safe, { backgroundColor: colors.background }]} edges={["top", "bottom"]}>
      <KeyboardAvoidingView
        style={styles.flex}
        behavior={Platform.OS === "ios" ? "padding" : undefined}
      >
        <ScrollView
          contentContainerStyle={styles.scroll}
          keyboardShouldPersistTaps="handled"
          showsVerticalScrollIndicator={false}
        >
          <View style={[styles.page, { width: pageWidth(width) }]}>{children}</View>
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

type BackLinkProps = {
  label: string;
  onPress: () => void;
};

export function BackLink({ label, onPress }: BackLinkProps) {
  const { colors } = useTheme();
  return (
    <Pressable onPress={onPress} hitSlop={10} style={styles.back}>
      <MaterialCommunityIcons name="arrow-left" size={18} color={colors.accent} />
      <Text style={[styles.backText, { color: colors.accent }]} numberOfLines={1}>
        Back · {label}
      </Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  safe: {
    flex: 1,
  },
  flex: {
    flex: 1,
  },
  scroll: {
    flexGrow: 1,
    alignItems: "center",
    paddingBottom: 28,
  },
  page: {
    paddingHorizontal: PAGE_PADDING,
    paddingTop: 12,
  },
  back: {
    alignSelf: "flex-start",
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    minHeight: 44,
    justifyContent: "center",
    marginBottom: 8,
    maxWidth: "100%",
  },
  backText: {
    color: "#1F6B4A",
    fontSize: 16,
    fontWeight: "600",
  },
});
