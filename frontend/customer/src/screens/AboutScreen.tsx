import { useMemo, useState } from "react";
import {
  Alert,
  ImageBackground,
  Linking,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
  useWindowDimensions,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { MaterialCommunityIcons } from "@expo/vector-icons";
import { heroSlides } from "../data/home";
import { useTheme, type AppColors } from "../ui/theme";

type AboutScreenProps = {
  onBack: () => void;
  onBecomePartner: () => void;
};

const features = [
  { icon: "clock-time-four-outline", title: "Save Time", description: "Less waiting" },
  { icon: "map-marker", title: "Explore Nearby", description: "Find local salons" },
  { icon: "calendar-check", title: "Easy Booking", description: "Choose your slot" },
  { icon: "shield-check", title: "Clear Pricing", description: "Know before you book" },
] as const;

const steps = [
  { icon: "magnify", title: "Discover a salon", description: "Find a great salon near you" },
  { icon: "calendar-month-outline", title: "Choose your service", description: "Pick the service you prefer" },
  { icon: "calendar-check-outline", title: "Book your time", description: "Choose a time that works" },
] as const;

export function AboutScreen({ onBack, onBecomePartner }: AboutScreenProps) {
  const { colors } = useTheme();
  const { width } = useWindowDimensions();
  const [partnerHovered, setPartnerHovered] = useState(false);
  const [supportHovered, setSupportHovered] = useState(false);
  const styles = useMemo(() => createStyles(colors), [colors]);
  const pageWidth = Math.min(width, 1080);
  const horizontalPadding = width >= 720 ? 32 : width < 360 ? 16 : 20;
  const contentWidth = pageWidth - horizontalPadding * 2;
  const featureColumns = width >= 900 ? 4 : width >= 360 ? 2 : 1;
  const featureGap = 12;
  const featureCardWidth = (contentWidth - featureGap * (featureColumns - 1)) / featureColumns;
  const horizontalSteps = width >= 680;

  async function openSupport() {
    const url = "mailto:groomxx4@gmail.com?subject=GroomX%20Support";
    try {
      await Linking.openURL(url);
    } catch {
      Alert.alert(
        "Contact GroomX",
        "We couldn't open your email app. You can reach our support team at groomxx4@gmail.com.",
      );
    }
  }

  return (
    <SafeAreaView style={styles.safe} edges={["top", "bottom"]}>
      <ScrollView
        contentContainerStyle={styles.scrollContent}
        showsVerticalScrollIndicator={false}
      >
        <View style={[styles.page, { width: pageWidth, paddingHorizontal: horizontalPadding }]}>
          <View style={styles.header}>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Back to GroomX"
              onPress={onBack}
              hitSlop={8}
              style={({ pressed }) => [styles.backButton, pressed && styles.pressed]}
            >
              <MaterialCommunityIcons name="arrow-left" size={23} color={colors.text} />
            </Pressable>
            <Text style={styles.headerTitle}>About GroomX</Text>
          </View>

          <ImageBackground
            source={{ uri: heroSlides[0].image }}
            resizeMode="cover"
            style={[styles.hero, { height: width < 480 ? 270 : 330 }]}
            imageStyle={{ borderRadius: 28 }}
          >
            <View style={styles.heroOverlay} />
            <View style={[styles.heroCopy, { maxWidth: width < 560 ? "82%" : "58%" }]}>
              <Text
                style={[
                  styles.heroTitle,
                  {
                    fontSize: width < 380 ? 36 : 44,
                    lineHeight: width < 380 ? 40 : width < 480 ? 44 : 50,
                  },
                ]}
              >
                Your Time.{"\n"}Your Style.
              </Text>
              <Text style={styles.heroDescription}>
                Discover local salons, explore services and book appointments that fit your schedule.
              </Text>
              <View style={styles.heroAccent} />
            </View>
          </ImageBackground>

          <View style={styles.section}>
            <Text style={styles.sectionTitle}>Why GroomX?</Text>
            <View style={[styles.features, { gap: featureGap }]}>
              {features.map((feature) => (
                <View
                  key={feature.title}
                  style={[
                    styles.featureCard,
                    { width: featureCardWidth },
                  ]}
                >
                  <MaterialCommunityIcons
                    name={feature.icon}
                    size={32}
                    color={colors.accent}
                  />
                  <Text style={styles.featureTitle}>{feature.title}</Text>
                  <Text style={styles.featureDescription}>{feature.description}</Text>
                </View>
              ))}
            </View>
          </View>

          <View style={styles.section}>
            <Text style={styles.sectionTitle}>How GroomX Works?</Text>
            {horizontalSteps ? (
              <View style={styles.stepsHorizontal}>
                {steps.map((step, index) => (
                  <View key={step.title} style={styles.stepGroup}>
                    <View style={styles.stepCard}>
                      <View style={styles.stepNumber}>
                        <Text style={styles.stepNumberText}>{index + 1}</Text>
                      </View>
                      <MaterialCommunityIcons name={step.icon} size={27} color={colors.accent} />
                      <Text style={styles.stepTitle}>{step.title}</Text>
                      <Text style={styles.stepDescription}>{step.description}</Text>
                    </View>
                    {index < steps.length - 1 ? (
                      <MaterialCommunityIcons
                        name="arrow-right"
                        size={20}
                        color={colors.accent}
                        style={styles.stepArrow}
                      />
                    ) : null}
                  </View>
                ))}
              </View>
            ) : (
              <View style={styles.stepsVertical}>
                {steps.map((step, index) => (
                  <View key={step.title}>
                    <View style={styles.stepRow}>
                      <View style={styles.stepNumber}>
                        <Text style={styles.stepNumberText}>{index + 1}</Text>
                      </View>
                      <View style={styles.stepRowCopy}>
                        <MaterialCommunityIcons name={step.icon} size={24} color={colors.accent} />
                        <View style={styles.stepText}>
                          <Text style={styles.stepTitle}>{step.title}</Text>
                          <Text style={styles.stepDescription}>{step.description}</Text>
                        </View>
                      </View>
                    </View>
                    {index < steps.length - 1 ? (
                      <MaterialCommunityIcons
                        name="arrow-down"
                        size={19}
                        color={colors.accent}
                        style={styles.stepDownArrow}
                      />
                    ) : null}
                  </View>
                ))}
              </View>
            )}
          </View>

          <View style={[styles.partnerBanner, horizontalSteps && styles.partnerBannerHorizontal]}>
            <View style={styles.partnerIcon}>
              <MaterialCommunityIcons name="handshake-outline" size={42} color="#FFFFFF" />
            </View>
            <View style={[styles.partnerCopy, horizontalSteps && styles.partnerCopyHorizontal]}>
              <Text style={styles.partnerTitle}>Are you a salon owner?</Text>
              <Text style={styles.partnerDescription}>
                Join GroomX and connect with customers looking for your services.
              </Text>
            </View>
            <Pressable
              accessibilityRole="button"
              onPress={onBecomePartner}
              onHoverIn={() => setPartnerHovered(true)}
              onHoverOut={() => setPartnerHovered(false)}
              style={({ pressed }) => [
                styles.partnerButton,
                partnerHovered && styles.partnerButtonHovered,
                pressed && styles.partnerButtonPressed,
              ]}
            >
              <Text style={styles.partnerButtonText}>Become a Partner</Text>
              <MaterialCommunityIcons name="arrow-right" size={18} color="#145D40" />
            </Pressable>
          </View>

          <View style={[styles.supportBanner, horizontalSteps && styles.supportBannerHorizontal]}>
            <View style={styles.supportIcon}>
              <MaterialCommunityIcons name="headset" size={37} color={colors.accent} />
            </View>
            <View style={styles.supportCopy}>
              <Text style={styles.supportTitle}>We&apos;re Here to Help</Text>
              <Text style={styles.supportDescription}>
                Questions about bookings? Our support team is here to help.
              </Text>
              <Pressable
                accessibilityRole="link"
                onPress={() => void openSupport()}
                onHoverIn={() => setSupportHovered(true)}
                onHoverOut={() => setSupportHovered(false)}
                style={({ pressed }) => [
                  styles.supportLink,
                  supportHovered && styles.supportLinkHovered,
                  pressed && styles.supportLinkPressed,
                ]}
              >
                <Text style={styles.supportLinkText}>Contact GroomX</Text>
                <MaterialCommunityIcons name="arrow-right" size={18} color={colors.accent} />
              </Pressable>
            </View>
          </View>

          <View style={styles.branding}>
            <View style={styles.brandingLine} />
            <Text style={styles.brandingText}>GroomX · Your Time. Your Style.</Text>
            <View style={styles.brandingLine} />
          </View>
        </View>
      </ScrollView>
    </SafeAreaView>
  );
}

function createStyles(colors: AppColors) {
  const green = "#145D40";
  const paleGreen = colors.mode === "light" ? "#E9F5EE" : "#1C2922";
  const supportSurface = colors.mode === "light" ? "#F3F4F2" : colors.surface;

  return StyleSheet.create({
    safe: {
      flex: 1,
      backgroundColor: colors.background,
    },
    scrollContent: {
      alignItems: "center",
      paddingBottom: 16,
    },
    page: {
      alignSelf: "center",
      paddingTop: 4,
    },
    header: {
      alignItems: "center",
      flexDirection: "row",
      gap: 14,
      minHeight: 44,
      marginBottom: 8,
    },
    backButton: {
      width: 36,
      height: 40,
      alignItems: "flex-start",
      justifyContent: "center",
    },
    headerTitle: {
      color: colors.text,
      fontSize: 20,
      fontWeight: "800",
    },
    pressed: {
      opacity: 0.72,
    },
    hero: {
      justifyContent: "center",
      overflow: "hidden",
      borderRadius: 28,
      backgroundColor: green,
    },
    heroOverlay: {
      position: "absolute",
      top: 0,
      right: 0,
      bottom: 0,
      left: 0,
      backgroundColor: "rgba(7, 48, 33, 0.58)",
    },
    heroCopy: {
      paddingHorizontal: 28,
      paddingVertical: 26,
    },
    heroTitle: {
      color: "#FFFFFF",
      fontWeight: "900",
      letterSpacing: -1,
    },
    heroDescription: {
      color: "#F2F7F4",
      fontSize: 16,
      lineHeight: 23,
      marginTop: 16,
      maxWidth: 430,
    },
    heroAccent: {
      backgroundColor: "#69D49A",
      borderRadius: 4,
      height: 4,
      marginTop: 18,
      width: 78,
    },
    section: {
      marginTop: 24,
    },
    sectionTitle: {
      color: colors.text,
      fontSize: 23,
      fontWeight: "800",
      letterSpacing: -0.4,
      marginBottom: 12,
    },
    features: {
      flexDirection: "row",
      flexWrap: "wrap",
    },
    featureCard: {
      minHeight: 118,
      alignItems: "center",
      justifyContent: "center",
      backgroundColor: paleGreen,
      borderRadius: 20,
      paddingHorizontal: 10,
      paddingVertical: 15,
    },
    featureTitle: {
      color: colors.text,
      fontSize: 14,
      fontWeight: "700",
      marginTop: 8,
      textAlign: "center",
    },
    featureDescription: {
      color: colors.muted,
      fontSize: 12,
      lineHeight: 17,
      marginTop: 3,
      textAlign: "center",
    },
    stepsHorizontal: {
      flexDirection: "row",
      gap: 9,
    },
    stepGroup: {
      flex: 1,
      flexDirection: "row",
      alignItems: "center",
    },
    stepCard: {
      flex: 1,
      minHeight: 142,
      alignItems: "center",
      justifyContent: "center",
      backgroundColor: paleGreen,
      borderRadius: 18,
      padding: 12,
    },
    stepNumber: {
      width: 30,
      height: 30,
      alignItems: "center",
      justifyContent: "center",
      borderRadius: 15,
      backgroundColor: green,
    },
    stepNumberText: {
      color: "#FFFFFF",
      fontSize: 15,
      fontWeight: "800",
    },
    stepArrow: {
      marginHorizontal: 2,
    },
    stepTitle: {
      color: colors.text,
      fontSize: 14,
      fontWeight: "700",
      marginTop: 7,
      textAlign: "center",
    },
    stepDescription: {
      color: colors.muted,
      fontSize: 12,
      lineHeight: 17,
      marginTop: 3,
      textAlign: "center",
    },
    stepsVertical: {
      gap: 4,
    },
    stepRow: {
      flexDirection: "row",
      alignItems: "center",
      gap: 12,
      minHeight: 78,
    },
    stepRowCopy: {
      flex: 1,
      minHeight: 70,
      flexDirection: "row",
      alignItems: "center",
      gap: 12,
      backgroundColor: paleGreen,
      borderRadius: 17,
      paddingHorizontal: 15,
      paddingVertical: 10,
    },
    stepText: {
      flex: 1,
    },
    stepDownArrow: {
      marginLeft: 5,
    },
    partnerBanner: {
      alignItems: "center",
      backgroundColor: green,
      borderRadius: 22,
      gap: 14,
      marginTop: 24,
      padding: 20,
    },
    partnerBannerHorizontal: {
      flexDirection: "row",
      paddingHorizontal: 22,
      paddingVertical: 20,
    },
    partnerIcon: {
      width: 54,
      alignItems: "center",
    },
    partnerCopy: {
      flex: 1,
      alignItems: "center",
    },
    partnerCopyHorizontal: {
      alignItems: "flex-start",
    },
    partnerTitle: {
      color: "#FFFFFF",
      fontSize: 19,
      fontWeight: "800",
      textAlign: "center",
    },
    partnerDescription: {
      color: "#E5F3EB",
      fontSize: 13,
      lineHeight: 19,
      marginTop: 5,
      textAlign: "center",
    },
    partnerButton: {
      minHeight: 46,
      flexDirection: "row",
      alignItems: "center",
      justifyContent: "center",
      gap: 8,
      backgroundColor: "#FFFFFF",
      borderRadius: 24,
      paddingHorizontal: 18,
    },
    partnerButtonPressed: {
      backgroundColor: "#E5F3EB",
      transform: [{ scale: 0.98 }],
    },
    partnerButtonHovered: {
      backgroundColor: "#E5F3EB",
    },
    partnerButtonText: {
      color: green,
      fontSize: 14,
      fontWeight: "700",
    },
    supportBanner: {
      flexDirection: "row",
      alignItems: "center",
      gap: 16,
      backgroundColor: supportSurface,
      borderRadius: 22,
      marginTop: 16,
      padding: 20,
    },
    supportBannerHorizontal: {
      paddingHorizontal: 24,
      paddingVertical: 20,
    },
    supportIcon: {
      width: 54,
      height: 54,
      alignItems: "center",
      justifyContent: "center",
    },
    supportCopy: {
      flex: 1,
    },
    supportTitle: {
      color: colors.text,
      fontSize: 18,
      fontWeight: "800",
    },
    supportDescription: {
      color: colors.muted,
      fontSize: 13,
      lineHeight: 19,
      marginTop: 4,
    },
    supportLink: {
      alignSelf: "flex-start",
      flexDirection: "row",
      alignItems: "center",
      gap: 5,
      marginTop: 8,
      minHeight: 32,
    },
    supportLinkPressed: {
      opacity: 0.65,
    },
    supportLinkHovered: {
      opacity: 0.72,
    },
    supportLinkText: {
      color: colors.accent,
      fontSize: 14,
      fontWeight: "800",
    },
    branding: {
      flexDirection: "row",
      alignItems: "center",
      gap: 12,
      marginTop: 22,
      paddingHorizontal: 4,
    },
    brandingLine: {
      flex: 1,
      height: 1,
      backgroundColor: colors.line,
    },
    brandingText: {
      color: colors.text,
      fontSize: 12,
      fontWeight: "600",
      textAlign: "center",
    },
  });
}
