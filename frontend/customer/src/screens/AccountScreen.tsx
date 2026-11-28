import { useEffect, useState } from "react";
import { ActivityIndicator, Linking, Pressable, StyleSheet, Text, View } from "react-native";
import type { SignedInCustomer } from "../data/account";
import { formatRupees } from "../data/shops";
import { getCustomerBookings, type CustomerBooking } from "../data/slots";
import { BackLink, Screen } from "../ui/Screen";
import { useTheme } from "../ui/theme";

type AccountScreenProps = {
  customer: SignedInCustomer;
  customerToken: string;
  onBack: () => void;
  onLogout: () => void;
};

export function AccountScreen({ customer, customerToken, onBack, onLogout }: AccountScreenProps) {
  const { colors } = useTheme();
  const [bookings, setBookings] = useState<CustomerBooking[]>([]);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let active = true;
    getCustomerBookings(customerToken)
      .then((result) => {
        if (active) {
          setBookings(result);
        }
      })
      .catch((reason: unknown) => {
        if (active) {
          setError(reason instanceof Error ? reason.message : "Could not load bookings.");
        }
      })
      .finally(() => {
        if (active) {
          setLoading(false);
        }
      });
    return () => {
      active = false;
    };
  }, [customerToken]);

  return (
    <Screen>
      <BackLink label="Home" onPress={onBack} />
      <Text style={[styles.title, { color: colors.text }]}>Dashboard</Text>
      <Text style={[styles.name, { color: colors.text }]}>{customer.name}</Text>
      {customer.email ? <Text style={[styles.line, { color: colors.muted }]}>{customer.email}</Text> : null}
      {customer.phone ? <Text style={[styles.line, { color: colors.muted }]}>{customer.phone}</Text> : null}
      <Text style={[styles.sectionTitle, { color: colors.text }]}>My bookings</Text>
      {error ? <Text style={styles.error}>{error}</Text> : null}
      {loading ? <ActivityIndicator color={colors.accent} /> : null}
      {bookings.length === 0 && !error && !loading ? (
        <Text style={[styles.line, { color: colors.muted }]}>Your appointments will appear here.</Text>
      ) : null}
      {bookings.map((booking) => (
        <View key={booking.id} style={[styles.bookingCard, { backgroundColor: colors.card }]}>
          <Text style={[styles.bookingTitle, { color: colors.text }]}>{booking.shopName}</Text>
          <Text style={[styles.line, { color: colors.muted }]}>
            {new Intl.DateTimeFormat("en-IN", {
              weekday: "short",
              day: "numeric",
              month: "short",
              hour: "numeric",
              minute: "2-digit",
              timeZone: "Asia/Kolkata",
            }).format(new Date(booking.startsAt))}
          </Text>
          <Text style={[styles.line, { color: colors.muted }]}>
            {booking.services.map((service) => service.name).join(" + ")} · {formatRupees(booking.totalPrice)}
          </Text>
          <Text style={[styles.bookingStatus, { color: colors.accent }]}>
            {booking.status === "pending_approval"
              ? "waiting for shop approval"
              : booking.status === "payment_conflict"
                ? "payment requires support"
                : booking.status.replace("_", " ")}
          </Text>
          {booking.platformFeePaise > 0 ? (
            <Text style={[styles.line, { color: colors.muted }]}>
              Platform fee {formatRupees(booking.platformFeePaise / 100)} · {booking.platformFeeStatus.replace("_", " ")}
              {booking.paymentStatus === "unpaid"
                ? ` · ${formatRupees(booking.totalPrice - booking.platformFeePaise / 100)} due at shop`
                : ""}
            </Text>
          ) : (
            <Text style={[styles.line, { color: colors.muted }]}>
              {booking.paymentStatus === "refund_required"
                ? "refund requires support"
                : booking.paymentStatus.replace("_", " ")}
            </Text>
          )}
          {booking.paymentUrl && booking.status === "pending_payment" ? (
            <Pressable onPress={() => void Linking.openURL(booking.paymentUrl!).catch(() => setError("Could not open the payment link."))}>
              <Text style={[styles.paymentLink, { color: colors.accent }]}>Continue payment</Text>
            </Pressable>
          ) : null}
        </View>
      ))}
      <Pressable onPress={onLogout} style={[styles.button, { backgroundColor: colors.accent }]}>
        <Text style={[styles.buttonText, { color: colors.accentText }]}>Log out</Text>
      </Pressable>
    </Screen>
  );
}

const styles = StyleSheet.create({
  title: {
    fontSize: 30,
    fontWeight: "700",
  },
  name: {
    marginTop: 18,
    fontSize: 22,
    fontWeight: "700",
  },
  line: {
    marginTop: 6,
    fontSize: 16,
  },
  sectionTitle: {
    marginTop: 24,
    fontSize: 20,
    fontWeight: "700",
  },
  bookingCard: {
    marginTop: 10,
    borderRadius: 14,
    padding: 14,
    gap: 5,
  },
  bookingTitle: {
    fontSize: 17,
    fontWeight: "700",
  },
  bookingStatus: {
    fontSize: 14,
    fontWeight: "700",
    textTransform: "capitalize",
  },
  paymentLink: {
    marginTop: 4,
    fontWeight: "700",
  },
  error: {
    color: "#9B2C2C",
  },
  button: {
    marginTop: 28,
    borderRadius: 14,
    minHeight: 52,
    alignItems: "center",
    justifyContent: "center",
  },
  buttonText: {
    fontSize: 16,
    fontWeight: "700",
  },
});
