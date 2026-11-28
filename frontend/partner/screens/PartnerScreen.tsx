import { useEffect, useState } from "react";
import {
  ActivityIndicator,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { deleteSession, getSession, setSession } from "../../shared/sessionStorage";
import { ShopApplicationForm } from "../components/ShopApplicationForm";
import { PARTNER_TERMS_VERSION } from "../lib/partner-terms";
import {
  getMyShops,
  getPartnerBookings,
  logInPartner,
  markPartnerBookingPaid,
  signUpPartner,
  submitShopApplication,
  updatePartnerBooking,
  type PartnerBooking,
  type PartnerShop,
  type ShopApplicationInput,
} from "../lib/partner-api";

type ScreenMode = "login" | "signup" | "application" | "shops" | "bookings";

const sessionKey = "groomx-partner-session";
const weekdays = ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"];

function createEmptyShop(): ShopApplicationInput {
  return {
    name: "",
    description: "",
    phone: "",
    address: "",
    area: "",
    city: "",
    state: "",
    postalCode: "",
    category: "haircut",
    priceFrom: "",
    bookingCapacity: "1",
    photoUrl: "",
    latitude: "",
    longitude: "",
    services: [{ name: "", minutes: "", price: "", audiences: ["men", "women", "children"] }],
    openingHours: weekdays.map((day) => ({
      day,
      open: false,
      opensAt: "09:00",
      closesAt: "18:00",
    })),
  };
}

export default function PartnerHomeScreen({ onBack }: { onBack: () => void }) {
  const [mode, setMode] = useState<ScreenMode>("login");
  const [token, setToken] = useState("");
  const [shops, setShops] = useState<PartnerShop[]>([]);
  const [bookings, setBookings] = useState<PartnerBooking[]>([]);
  const [bookingShopId, setBookingShopId] = useState("");
  const [updatingBookingId, setUpdatingBookingId] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [firstName, setFirstName] = useState("");
  const [lastName, setLastName] = useState("");
  const [phone, setPhone] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [shop, setShop] = useState<ShopApplicationInput>(createEmptyShop);
  const [termsAccepted, setTermsAccepted] = useState(false);

  async function loadShops(accessToken: string) {
    const result = await getMyShops(accessToken);
    setShops(result.shops);
    setMode(result.shops.length > 0 ? "shops" : "application");
  }

  useEffect(() => {
    let active = true;
    getSession(sessionKey)
      .then(async (savedToken) => {
        if (!savedToken) {
          return;
        }
        try {
          const result = await getMyShops(savedToken);
          if (active) {
            setToken(savedToken);
            setShops(result.shops);
            setMode(result.shops.length > 0 ? "shops" : "application");
          }
        } catch (reason) {
          if (active) {
            setError(reason instanceof Error ? reason.message : "Could not load your shop applications.");
          }
        }
      })
      .catch((reason: unknown) => {
        if (active) {
          setError(reason instanceof Error ? reason.message : "Could not read the saved sign-in.");
        }
      });

    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    if (mode !== "bookings" || !bookingShopId || !token) {
      return;
    }
    let active = true;
    let refreshing = false;
    const refresh = async () => {
      if (refreshing) {
        return;
      }
      refreshing = true;
      try {
        const result = await getPartnerBookings(token, bookingShopId);
        if (active) {
          setBookings(result.bookings);
          setError("");
        }
      } catch (reason) {
        if (active) {
          setError(reason instanceof Error ? reason.message : "Could not refresh shop bookings.");
        }
      } finally {
        refreshing = false;
      }
    };
    const timer = setInterval(() => void refresh(), 5000);
    return () => {
      active = false;
      clearInterval(timer);
    };
  }, [bookingShopId, mode, token]);

  async function saveToken(accessToken: string) {
    await setSession(sessionKey, accessToken);
    setToken(accessToken);
    try {
      await loadShops(accessToken);
    } catch (reason) {
      setMode("application");
      setError(reason instanceof Error ? reason.message : "Could not load your shop applications.");
    }
  }

  async function submitAccount() {
    setError("");
    setNotice("");
    setLoading(true);
    try {
      const result =
        mode === "signup"
          ? await signUpPartner({ firstName, lastName, phone, email, password })
          : await logInPartner({ email, password });
      await saveToken(result.token);
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Could not sign in.");
    } finally {
      setLoading(false);
    }
  }

  async function submitApplication() {
    setError("");
    setNotice("");
    if (!termsAccepted) {
      setError("Read and accept the Salon Partner Terms & Conditions before submitting.");
      return;
    }
    if (!shop.latitude || !shop.longitude) {
      setError("Tap the map to pin your shop location before submitting.");
      return;
    }
    setLoading(true);
    try {
      const result = await submitShopApplication(token, {
        ...shop,
        termsAccepted: true,
        termsVersion: PARTNER_TERMS_VERSION,
      });
      setShops((current) => [result.shop, ...current]);
      setMode("shops");
      setShop(createEmptyShop());
      setTermsAccepted(false);
      setNotice("Application sent. Your shop will appear to customers after verification.");
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Could not submit the shop application.");
    } finally {
      setLoading(false);
    }
  }

  async function openBookings(shopId: string) {
    setError("");
    setNotice("");
    setLoading(true);
    try {
      const result = await getPartnerBookings(token, shopId);
      setBookings(result.bookings);
      setBookingShopId(shopId);
      setMode("bookings");
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Could not load shop bookings.");
    } finally {
      setLoading(false);
    }
  }

  async function changeBookingStatus(
    bookingId: string,
    status: "cancelled" | "completed" | "approved" | "declined",
  ) {
    setError("");
    setUpdatingBookingId(bookingId);
    try {
      await updatePartnerBooking(token, bookingId, status);
      const result = await getPartnerBookings(token, bookingShopId);
      setBookings(result.bookings);
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Could not update this booking.");
    } finally {
      setUpdatingBookingId("");
    }
  }

  async function recordShopPayment(bookingId: string) {
    setError("");
    setUpdatingBookingId(bookingId);
    try {
      await markPartnerBookingPaid(token, bookingId);
      const result = await getPartnerBookings(token, bookingShopId);
      setBookings(result.bookings);
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Could not record this payment.");
    } finally {
      setUpdatingBookingId("");
    }
  }

  async function signOut() {
    await deleteSession(sessionKey);
    setToken("");
    setShops([]);
    setMode("login");
    setNotice("");
    setError("");
    setTermsAccepted(false);
  }

  const inputStyle = [styles.input];

  return (
    <SafeAreaView style={styles.safe}>
      <View style={styles.content}>
        <Pressable onPress={onBack} style={styles.back}>
          <Text style={styles.link}>Back to GroomX</Text>
        </Pressable>
        <Text style={styles.brand}>GroomX Partner</Text>
        <Text style={styles.heading}>
          {mode === "login"
            ? "Welcome back"
            : mode === "signup"
              ? "Create your partner account"
              : mode === "application"
                ? "List your shop"
                : mode === "bookings"
                  ? "Shop bookings"
                  : "Your shop applications"}
        </Text>
        <Text style={styles.subtitle}>
          {mode === "login" || mode === "signup"
            ? "Manage your salon and reach customers in your area."
            : mode === "application"
              ? "Shop details are reviewed before they appear in customer search."
              : mode === "bookings"
                ? "Customers pay the 30% platform fee first. Approve chair availability within 3 minutes."
                : "Verified shops are visible to customers in the GroomX app."}
        </Text>

        {mode === "login" || mode === "signup" ? (
          <ScrollView contentContainerStyle={styles.form} keyboardShouldPersistTaps="handled">
            {mode === "signup" ? (
              <>
                <TextInput value={firstName} onChangeText={setFirstName} placeholder="First name" autoCapitalize="words" style={inputStyle} />
                <TextInput value={lastName} onChangeText={setLastName} placeholder="Last name" autoCapitalize="words" style={inputStyle} />
                <TextInput value={phone} onChangeText={setPhone} placeholder="Mobile number" keyboardType="phone-pad" style={inputStyle} />
              </>
            ) : null}
            <TextInput value={email} onChangeText={setEmail} placeholder="Email" keyboardType="email-address" autoCapitalize="none" style={inputStyle} />
            <TextInput value={password} onChangeText={setPassword} placeholder="Password" secureTextEntry style={inputStyle} />
            {error ? <Text style={styles.error}>{error}</Text> : null}
            <ActionButton
              title={loading ? "Please wait..." : mode === "signup" ? "Create account" : "Log in"}
              disabled={loading}
              onPress={() => void submitAccount()}
            />
            <Pressable
              onPress={() => {
                setError("");
                setMode(mode === "login" ? "signup" : "login");
              }}
            >
              <Text style={styles.link}>
                {mode === "login" ? "New partner? Create an account" : "Already a partner? Log in"}
              </Text>
            </Pressable>
          </ScrollView>
        ) : null}

        {mode === "application" ? (
          <View style={styles.flex}>
            {error ? <Text style={styles.error}>{error}</Text> : null}
            <ShopApplicationForm
              shop={shop}
              loading={loading}
              error=""
              notice={notice}
              termsAccepted={termsAccepted}
              onChange={setShop}
              onTermsAcceptedChange={setTermsAccepted}
              onSubmit={() => void submitApplication()}
            />
          </View>
        ) : null}

        {mode === "shops" ? (
          <ScrollView contentContainerStyle={styles.form}>
            {notice ? <Text style={styles.notice}>{notice}</Text> : null}
            {error ? <Text style={styles.error}>{error}</Text> : null}
            {shops.map((item) => (
              <View key={item.id} style={styles.shopCard}>
                <Text style={styles.shopName}>{item.name}</Text>
                <Text style={styles.shopAddress}>{item.area}, {item.city}, {item.state}</Text>
                <Text style={styles.status}>Status: {item.verificationStatus}</Text>
                <Text style={styles.shopAddress}>
                  {item.services.length} services · {item.bookingCapacity} simultaneous appointments · {item.openingHours.filter((hours) => hours.open).length} open days
                </Text>
                <ActionButton title="View bookings" onPress={() => void openBookings(item.id)} />
              </View>
            ))}
            <ActionButton
              title="Add another shop"
              onPress={() => {
                setShop(createEmptyShop());
                setTermsAccepted(false);
                setError("");
                setNotice("");
                setMode("application");
              }}
            />
            <Pressable onPress={() => void signOut()}>
              <Text style={styles.link}>Log out</Text>
            </Pressable>
          </ScrollView>
        ) : null}

        {mode === "bookings" ? (
          <ScrollView contentContainerStyle={styles.form}>
            {error ? <Text style={styles.error}>{error}</Text> : null}
            {bookings.length === 0 ? (
              <Text style={styles.shopAddress}>No bookings for this shop yet.</Text>
            ) : null}
            {bookings.map((booking) => (
              <View key={booking.id} style={styles.shopCard}>
                <Text style={styles.shopName}>
                  {new Intl.DateTimeFormat("en-IN", {
                    weekday: "short",
                    day: "numeric",
                    month: "short",
                    timeZone: "Asia/Kolkata",
                  }).format(new Date(booking.startsAt))} · {new Intl.DateTimeFormat("en-IN", {
                    hour: "numeric",
                    minute: "2-digit",
                    timeZone: "Asia/Kolkata",
                  }).format(new Date(booking.startsAt))}
                </Text>
                <Text style={styles.shopAddress}>{booking.customerName} · {booking.customerPhone}</Text>
                <Text style={styles.shopAddress}>{booking.services.map((service) => service.name).join(" + ")}</Text>
                <Text style={styles.status}>
                  {booking.status === "pending_approval"
                    ? "Waiting for your chair approval"
                    : booking.status.replace("_", " ")}
                </Text>
                <Text style={styles.shopAddress}>₹{booking.totalPrice.toLocaleString("en-IN")}</Text>
                {booking.platformFeePaise > 0 ? (
                  <Text style={styles.shopAddress}>
                    Platform fee ₹{(booking.platformFeePaise / 100).toLocaleString("en-IN", {
                      minimumFractionDigits: 2,
                      maximumFractionDigits: 2,
                    })} · {booking.platformFeeStatus.replace("_", " ")} · balance {booking.paymentStatus.replace("_", " ")}
                  </Text>
                ) : (
                  <Text style={styles.shopAddress}>
                    {booking.paymentMethod === "razorpay" ? "Online" : "Pay at shop"} · {booking.paymentStatus.replace("_", " ")}
                  </Text>
                )}
                {booking.status === "pending_approval" ? (
                  <>
                    <Text style={styles.shopAddress}>
                      Check the chair now; approve within 3 minutes or the request expires and the fee is refunded.
                    </Text>
                    <View style={styles.bookingActions}>
                      <ActionButton
                        title={updatingBookingId === booking.id ? "Updating..." : "Approve chair"}
                        disabled={Boolean(updatingBookingId)}
                        onPress={() => void changeBookingStatus(booking.id, "approved")}
                      />
                      <ActionButton
                        title={updatingBookingId === booking.id ? "Updating..." : "Decline"}
                        disabled={Boolean(updatingBookingId)}
                        onPress={() => void changeBookingStatus(booking.id, "declined")}
                      />
                    </View>
                  </>
                ) : null}
                {booking.status === "confirmed" ? (
                  <View style={styles.bookingActions}>
                    <ActionButton
                      title={updatingBookingId === booking.id ? "Updating..." : "Mark complete"}
                      disabled={Boolean(updatingBookingId)}
                      onPress={() => void changeBookingStatus(booking.id, "completed")}
                    />
                    <ActionButton
                      title={updatingBookingId === booking.id ? "Updating..." : "Cancel booking"}
                      disabled={Boolean(updatingBookingId)}
                      onPress={() => void changeBookingStatus(booking.id, "cancelled")}
                    />
                  </View>
                ) : null}
                {booking.paymentMethod === "pay_at_shop" &&
                booking.paymentStatus === "unpaid" &&
                (booking.status === "confirmed" || booking.status === "completed") ? (
                  <ActionButton
                    title={updatingBookingId === booking.id ? "Updating..." : "Mark payment received"}
                    disabled={Boolean(updatingBookingId)}
                    onPress={() => void recordShopPayment(booking.id)}
                  />
                ) : null}
              </View>
            ))}
            <ActionButton
              title="Back to shop applications"
              onPress={() => {
                setError("");
                setMode("shops");
              }}
            />
          </ScrollView>
        ) : null}

        {loading && mode !== "login" && mode !== "signup" ? (
          <ActivityIndicator color="#1F6B4A" />
        ) : null}
      </View>
    </SafeAreaView>
  );
}

function ActionButton({
  title,
  disabled,
  onPress,
}: {
  title: string;
  disabled?: boolean;
  onPress: () => void;
}) {
  return (
    <Pressable
      onPress={onPress}
      disabled={disabled}
      style={[styles.button, disabled && styles.buttonDisabled]}
    >
      <Text style={styles.buttonText}>{title}</Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  safe: {
    flex: 1,
    backgroundColor: "#F7F4EF",
  },
  content: {
    flex: 1,
    width: "100%",
    maxWidth: 560,
    alignSelf: "center",
    padding: 24,
    gap: 12,
  },
  flex: {
    flex: 1,
  },
  brand: {
    color: "#1F6B4A",
    fontSize: 16,
    fontWeight: "800",
    letterSpacing: 0.5,
    marginTop: 16,
  },
  back: {
    alignSelf: "flex-start",
  },
  heading: {
    color: "#1C1917",
    fontSize: 30,
    fontWeight: "800",
    marginTop: 12,
  },
  subtitle: {
    color: "#6B6560",
    fontSize: 16,
    lineHeight: 23,
    marginBottom: 12,
  },
  form: {
    gap: 12,
    paddingBottom: 24,
  },
  input: {
    backgroundColor: "#FFFFFF",
    borderColor: "#D9D3CB",
    borderWidth: 1,
    borderRadius: 12,
    color: "#1C1917",
    fontSize: 16,
    minHeight: 50,
    paddingHorizontal: 14,
  },
  button: {
    backgroundColor: "#1F6B4A",
    borderRadius: 12,
    minHeight: 52,
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: 16,
  },
  buttonDisabled: {
    opacity: 0.6,
  },
  buttonText: {
    color: "#FFFFFF",
    fontSize: 16,
    fontWeight: "700",
  },
  link: {
    color: "#1F6B4A",
    fontSize: 15,
    fontWeight: "700",
    paddingVertical: 10,
    textAlign: "center",
  },
  notice: {
    color: "#1F6B4A",
    fontSize: 14,
    lineHeight: 20,
  },
  bookingActions: {
    gap: 8,
  },
  error: {
    color: "#9B2C2C",
    fontSize: 14,
    lineHeight: 20,
  },
  shopCard: {
    backgroundColor: "#FFFFFF",
    borderRadius: 14,
    padding: 16,
    gap: 5,
  },
  shopName: {
    color: "#1C1917",
    fontSize: 18,
    fontWeight: "800",
  },
  shopAddress: {
    color: "#6B6560",
    fontSize: 14,
  },
  status: {
    color: "#1F6B4A",
    fontSize: 14,
    fontWeight: "700",
    textTransform: "capitalize",
  },
});
