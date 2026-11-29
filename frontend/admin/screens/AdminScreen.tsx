import { useEffect, useState } from "react";
import {
  ActivityIndicator,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
  useWindowDimensions,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { BackLink } from "../../customer/src/ui/Screen";
import { pageWidth } from "../../customer/src/ui/layout";
import { deleteSession, getSession, setSession } from "../../shared/sessionStorage";
import {
  approveShopApplication,
  getPendingShopApplications,
  logInAdmin,
  type AdminShopApplication,
} from "../lib/admin-api";
import { useTheme } from "../../customer/src/ui/theme";

type AdminScreenProps = {
  onBack: () => void;
};

const sessionKey = "groomx-admin-session";

export default function AdminScreen({ onBack }: AdminScreenProps) {
  const { colors } = useTheme();
  const { width } = useWindowDimensions();
  const [token, setToken] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [shops, setShops] = useState<AdminShopApplication[]>([]);
  const [loading, setLoading] = useState(false);
  const [restoring, setRestoring] = useState(true);
  const [updatingShopId, setUpdatingShopId] = useState("");
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  useEffect(() => {
    let active = true;

    async function restoreSession() {
      try {
        const savedToken = await getSession(sessionKey);
        if (!savedToken) {
          return;
        }
        const result = await getPendingShopApplications(savedToken);
        if (active) {
          setToken(savedToken);
          setShops(result.shops);
        }
      } catch (reason) {
        if (active) {
          setError(reason instanceof Error ? reason.message : "Could not restore the admin session.");
        }
        await deleteSession(sessionKey);
      } finally {
        if (active) {
          setRestoring(false);
        }
      }
    }

    void restoreSession();
    return () => {
      active = false;
    };
  }, []);

  async function signIn() {
    setError("");
    setNotice("");
    setLoading(true);
    try {
      const session = await logInAdmin({ email: email.trim(), password });
      await setSession(sessionKey, session.token);
      setToken(session.token);
      setPassword("");
      const result = await getPendingShopApplications(session.token);
      setShops(result.shops);
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Could not sign in as admin.");
    } finally {
      setLoading(false);
    }
  }

  async function refreshApplications() {
    if (!token) {
      return;
    }
    setError("");
    setNotice("");
    setLoading(true);
    try {
      const result = await getPendingShopApplications(token);
      setShops(result.shops);
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Could not load applications.");
    } finally {
      setLoading(false);
    }
  }

  async function approve(shop: AdminShopApplication) {
    setError("");
    setNotice("");
    setUpdatingShopId(shop.id);
    try {
      await approveShopApplication(token, shop.id);
      setShops((current) => current.filter((item) => item.id !== shop.id));
      setNotice(`${shop.name} is approved and can now appear in customer shop results.`);
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Could not approve this shop.");
    } finally {
      setUpdatingShopId("");
    }
  }

  async function signOut() {
    await deleteSession(sessionKey);
    setToken("");
    setShops([]);
    setPassword("");
    setError("");
    setNotice("");
  }

  const inputStyle = [styles.input, { backgroundColor: colors.card, color: colors.text, borderColor: colors.line }];

  return (
    <SafeAreaView
      style={[styles.safe, { backgroundColor: colors.background }]}
      edges={["top", "bottom"]}
    >
      <KeyboardAvoidingView
        style={styles.keyboardAvoiding}
        behavior={Platform.OS === "ios" ? "padding" : undefined}
      >
        <View style={[styles.container, { width: pageWidth(width) }]}>
          <BackLink label="GroomX" onPress={onBack} />

          {restoring ? (
            <ActivityIndicator color={colors.accent} />
          ) : token ? (
            <>
              <View style={styles.headingRow}>
                <View style={styles.flex}>
                  <Text style={[styles.title, { color: colors.text }]}>Shop applications</Text>
                  <Text style={[styles.subtitle, { color: colors.muted }]}>
                    Review pending partner submissions before they go public.
                  </Text>
                </View>
                <Pressable onPress={() => void refreshApplications()} disabled={loading}>
                  <Text style={[styles.link, { color: colors.accent }]}>Refresh</Text>
                </Pressable>
              </View>
              <Pressable onPress={() => void signOut()} style={styles.signOut}>
                <Text style={[styles.link, { color: colors.accent }]}>Sign out</Text>
              </Pressable>
              {error ? <Text style={styles.error}>{error}</Text> : null}
              {notice ? <Text style={[styles.notice, { color: colors.accent }]}>{notice}</Text> : null}
              {loading ? <ActivityIndicator color={colors.accent} /> : null}
              <ScrollView
                contentContainerStyle={styles.list}
                keyboardShouldPersistTaps="handled"
                showsVerticalScrollIndicator={false}
                style={styles.applicationList}
              >
                {shops.length === 0 && !loading ? (
                  <Text style={[styles.empty, { color: colors.muted }]}>There are no pending applications.</Text>
                ) : null}
                {shops.map((shop) => (
                  <View key={shop.id} style={[styles.card, { backgroundColor: colors.card, borderColor: colors.line }]}>
                    <Text style={[styles.shopName, { color: colors.text }]}>{shop.name}</Text>
                    <Text style={[styles.detail, { color: colors.muted }]}>
                      Submitted {new Date(shop.submittedAt).toLocaleDateString()}
                    </Text>
                    <Text style={[styles.section, { color: colors.text }]}>Applicant</Text>
                    <Text style={[styles.detail, { color: colors.muted }]}>
                      {shop.owner.name} · {shop.owner.email} · {shop.owner.phone}
                    </Text>
                    <Text style={[styles.section, { color: colors.text }]}>Shop details</Text>
                    <Text style={[styles.detail, { color: colors.muted }]}>
                      {shop.description || "No description"}{"\n"}
                      {shop.address}, {shop.area}, {shop.city}, {shop.state} {shop.postalCode}{"\n"}
                      Contact: {shop.phone} · Category: {shop.category}{"\n"}
                      Starting price: ₹{shop.priceFrom} · Simultaneous bookings: {shop.bookingCapacity}{"\n"}
                      Location: {shop.latitude}, {shop.longitude}
                    </Text>
                    {shop.photoUrl ? (
                      <Text style={[styles.detail, { color: colors.muted }]}>Photo: {shop.photoUrl}</Text>
                    ) : null}
                    <Text style={[styles.section, { color: colors.text }]}>Services</Text>
                    {shop.services.map((service, index) => (
                      <Text key={`${shop.id}-service-${index}`} style={[styles.detail, { color: colors.muted }]}>
                        {service.name} · {service.minutes} min · ₹{service.price} · {service.audiences.join(", ")}
                      </Text>
                    ))}
                    <Text style={[styles.section, { color: colors.text }]}>Opening hours</Text>
                    {shop.openingHours.map((hours) => (
                      <Text key={`${shop.id}-${hours.day}`} style={[styles.detail, { color: colors.muted }]}>
                        {hours.day}: {hours.open ? `${hours.opensAt}–${hours.closesAt}` : "Closed"}
                      </Text>
                    ))}
                    <Pressable
                      accessibilityRole="button"
                      onPress={() => void approve(shop)}
                      disabled={updatingShopId === shop.id}
                      style={[styles.approveButton, { backgroundColor: colors.accent }, updatingShopId === shop.id && styles.disabled]}
                    >
                      <Text style={[styles.approveText, { color: colors.accentText }]}>
                        {updatingShopId === shop.id ? "Approving..." : "Approve shop"}
                      </Text>
                    </Pressable>
                  </View>
                ))}
              </ScrollView>
            </>
          ) : (
            <View style={styles.login}>
              <Text style={[styles.title, { color: colors.text }]}>Admin sign in</Text>
              <Text style={[styles.subtitle, { color: colors.muted }]}>
                Admin accounts are created by an authorized database administrator; public admin sign-up is disabled.
              </Text>
              <TextInput
                value={email}
                onChangeText={setEmail}
                placeholder="Admin email"
                placeholderTextColor={colors.muted}
                autoCapitalize="none"
                keyboardType="email-address"
                style={inputStyle}
              />
              <TextInput
                value={password}
                onChangeText={setPassword}
                placeholder="Password"
                placeholderTextColor={colors.muted}
                secureTextEntry
                style={inputStyle}
              />
              {error ? <Text style={styles.error}>{error}</Text> : null}
              <Pressable
                accessibilityRole="button"
                onPress={() => void signIn()}
                disabled={loading}
                style={[styles.approveButton, { backgroundColor: colors.accent }, loading && styles.disabled]}
              >
                <Text style={[styles.approveText, { color: colors.accentText }]}>
                  {loading ? "Signing in..." : "Sign in"}
                </Text>
              </Pressable>
            </View>
          )}
        </View>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: {
    flex: 1,
  },
  keyboardAvoiding: {
    flex: 1,
  },
  container: {
    flex: 1,
    paddingHorizontal: 20,
    paddingTop: 12,
    alignSelf: "center",
  },
  headingRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    marginTop: 12,
  },
  flex: {
    flex: 1,
  },
  title: {
    fontSize: 24,
    fontWeight: "800",
  },
  subtitle: {
    fontSize: 14,
    lineHeight: 20,
    marginTop: 5,
  },
  link: {
    fontSize: 14,
    fontWeight: "700",
  },
  signOut: {
    alignSelf: "flex-end",
    paddingVertical: 10,
  },
  login: {
    gap: 12,
    marginTop: 28,
  },
  input: {
    borderWidth: 1,
    borderRadius: 12,
    fontSize: 16,
    minHeight: 50,
    paddingHorizontal: 14,
  },
  list: {
    gap: 14,
    paddingBottom: 28,
  },
  applicationList: {
    flex: 1,
  },
  card: {
    borderWidth: 1,
    borderRadius: 14,
    gap: 8,
    padding: 14,
  },
  shopName: {
    fontSize: 20,
    fontWeight: "800",
  },
  section: {
    fontSize: 15,
    fontWeight: "700",
    marginTop: 6,
  },
  detail: {
    fontSize: 14,
    lineHeight: 20,
  },
  empty: {
    fontSize: 16,
    marginTop: 28,
    textAlign: "center",
  },
  error: {
    color: "#9B2C2C",
    fontSize: 14,
    lineHeight: 20,
    marginVertical: 8,
  },
  notice: {
    fontSize: 14,
    lineHeight: 20,
    marginVertical: 8,
  },
  approveButton: {
    alignItems: "center",
    borderRadius: 12,
    justifyContent: "center",
    marginTop: 10,
    minHeight: 48,
    paddingHorizontal: 16,
  },
  approveText: {
    fontSize: 15,
    fontWeight: "700",
  },
  disabled: {
    opacity: 0.6,
  },
});
