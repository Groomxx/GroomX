import { useEffect, useMemo, useState } from "react";
import {
  ActivityIndicator,
  Linking,
  Pressable,
  StyleSheet,
  Text,
  View,
  useWindowDimensions,
} from "react-native";
import { formatRupees, type Service, type Shop } from "../data/shops";
import {
  bookingDateChoices,
  createCustomerBooking,
  getAvailability,
  getCustomerBookings,
  type BookingPaymentMethod,
  type CustomerBooking,
  type TimeSlot,
} from "../data/slots";
import { columnWidth, contentWidth } from "../ui/layout";
import { BackLink, Screen } from "../ui/Screen";
import { useTheme } from "../ui/theme";

type SlotsScreenProps = {
  shop: Shop;
  services: Service[];
  customerToken: string;
  heldSlot: TimeSlot | null;
  onBack: () => void;
  onHold: (slot: TimeSlot | null) => void;
};

const dates = bookingDateChoices();

export function SlotsScreen({
  shop,
  services,
  customerToken,
  heldSlot,
  onBack,
  onHold,
}: SlotsScreenProps) {
  const { colors } = useTheme();
  const [selectedDate, setSelectedDate] = useState(dates[0]?.value ?? "");
  const [paymentMethod, setPaymentMethod] = useState<BookingPaymentMethod>("pay_at_shop");
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [availability, setAvailability] = useState<Awaited<ReturnType<typeof getAvailability>> | null>(null);
  const [booking, setBooking] = useState<CustomerBooking | null>(null);
  const serviceIdsKey = useMemo(() => services.map((service) => service.id).join(","), [services]);
  const totalPrice = availability?.totalPrice ?? services.reduce((total, service) => total + service.price, 0);
  const totalMinutes = availability?.totalMinutes ?? services.reduce((total, service) => total + service.minutes, 0);
  const { width } = useWindowDimensions();
  const inner = contentWidth(width);
  const columns = inner < 330 ? 2 : inner >= 460 ? 4 : 3;
  const slotWidth = columnWidth(inner, columns, 10);

  useEffect(() => {
    let active = true;
    getAvailability(shop.id, selectedDate, serviceIdsKey.split(",").filter(Boolean))
      .then((result) => {
        if (active) {
          setAvailability(result);
        }
      })
      .catch((reason: unknown) => {
        if (active) {
          setError(reason instanceof Error ? reason.message : "Could not load live availability.");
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
  }, [shop.id, selectedDate, serviceIdsKey]);

  async function submitBooking() {
    if (!heldSlot) {
      setError("Choose an available appointment time.");
      return;
    }
    setError("");
    setNotice("");
    setSaving(true);
    try {
      const created = await createCustomerBooking(customerToken, {
        shopId: shop.id,
        startsAt: heldSlot.startsAt,
        serviceIds: serviceIdsKey.split(",").filter(Boolean),
        paymentMethod,
      });
      setBooking(created);
      if (created.paymentUrl) {
        try {
          await Linking.openURL(created.paymentUrl);
          setNotice("Complete payment in the Razorpay page. Your appointment confirms after payment is verified.");
        } catch {
          setNotice("The booking is waiting for payment. Use the payment link below to continue.");
        }
      }
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Could not create this booking.");
    } finally {
      setSaving(false);
    }
  }

  async function refreshPaymentStatus() {
    if (!booking) {
      return;
    }
    setError("");
    setSaving(true);
    try {
      const customerBookings = await getCustomerBookings(customerToken);
      const latest = customerBookings.find((item) => item.id === booking.id);
      if (!latest) {
        setError("The booking could not be found. Try again shortly.");
      } else {
        setBooking(latest);
        setNotice(
          latest.status === "confirmed"
            ? "Payment received and appointment confirmed."
            : latest.status === "payment_conflict"
              ? "Payment was received after the slot expired. Contact support for a refund."
              : latest.status === "expired"
                ? "The payment window expired. Please choose another time."
                : "Payment has not been confirmed yet.",
        );
      }
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Could not refresh payment status.");
    } finally {
      setSaving(false);
    }
  }

  return (
    <Screen>
      <BackLink label={shop.name} onPress={onBack} />
      <Text style={[styles.title, { color: colors.text }]}>Choose a time</Text>
      <Text style={[styles.services, { color: colors.text }]}>
        {services.map((service) => service.name).join(" + ")}
      </Text>
      <Text style={[styles.detail, { color: colors.muted }]}>
        {totalMinutes} min · {formatRupees(totalPrice)}
      </Text>

      <Text style={[styles.sectionTitle, { color: colors.text }]}>Select a date</Text>
      <View style={styles.dateGrid}>
        {dates.map((date) => {
          const selected = selectedDate === date.value;
          return (
            <Pressable
              key={date.value}
              onPress={() => {
                if (!selected) {
                  setLoading(true);
                  setError("");
                  setAvailability(null);
                  setSelectedDate(date.value);
                  onHold(null);
                  setBooking(null);
                }
              }}
              style={[
                styles.dateButton,
                {
                  backgroundColor: selected ? colors.accent : colors.card,
                  borderColor: selected ? colors.accent : colors.line,
                },
              ]}
            >
              <Text style={{ color: selected ? colors.accentText : colors.text, fontWeight: "700" }}>
                {date.label}
              </Text>
            </Pressable>
          );
        })}
      </View>

      <Text style={[styles.sectionTitle, { color: colors.text }]}>Available times</Text>
      {loading ? <ActivityIndicator color={colors.accent} /> : null}
      {!loading && availability?.slots.length === 0 ? (
        <Text style={[styles.note, { color: colors.muted }]}>
          No times are available on this date. Try another date.
        </Text>
      ) : null}
      <View style={styles.grid}>
        {availability?.slots.map((slot) => {
          const selected = heldSlot?.id === slot.id;
          return (
            <Pressable
              key={slot.id}
              onPress={() => {
                setBooking(null);
                setNotice("");
                onHold(slot);
              }}
              style={[
                styles.slot,
                {
                  width: slotWidth,
                  backgroundColor: selected ? colors.accent : colors.card,
                  borderColor: selected ? colors.accent : colors.line,
                },
              ]}
            >
              <Text style={[styles.slotText, { color: selected ? colors.accentText : colors.text }]}>
                {slot.label}
              </Text>
              <Text style={[styles.slotState, { color: selected ? colors.accentText : colors.muted }]}>
                {slot.remainingCapacity} chair{slot.remainingCapacity === 1 ? "" : "s"} left
              </Text>
            </Pressable>
          );
        })}
      </View>

      <Text style={[styles.sectionTitle, { color: colors.text }]}>Payment</Text>
      <View style={styles.paymentOptions}>
        {([
          ["pay_at_shop", "Pay at shop"],
          ["razorpay", "Pay online"],
        ] as const).map(([method, label]) => {
          const selected = paymentMethod === method;
          return (
            <Pressable
              key={method}
              onPress={() => setPaymentMethod(method)}
              style={[
                styles.paymentOption,
                { backgroundColor: selected ? colors.accent : colors.card, borderColor: selected ? colors.accent : colors.line },
              ]}
            >
              <Text style={{ color: selected ? colors.accentText : colors.text, fontWeight: "700" }}>{label}</Text>
            </Pressable>
          );
        })}
      </View>
      <Text style={[styles.note, { color: colors.muted }]}>
        Pay at shop bookings confirm immediately if a chair is available. Online bookings confirm after Razorpay verifies payment.
      </Text>

      {error ? <Text style={styles.error}>{error}</Text> : null}
      {notice ? <Text style={[styles.note, { color: colors.accent }]}>{notice}</Text> : null}
      {booking ? (
        <View style={[styles.confirmPanel, { backgroundColor: colors.card }]}>
          <Text style={[styles.confirmedTitle, { color: colors.accent }]}>
            {booking.status === "confirmed"
              ? "Appointment confirmed"
              : booking.status === "payment_conflict"
                ? "Payment needs support"
                : booking.status === "expired"
                  ? "Payment window expired"
                  : "Booking awaiting payment"}
          </Text>
          <Text style={[styles.note, { color: colors.text }]}>
            {shop.name} · {heldSlot?.label ?? new Intl.DateTimeFormat("en-IN", {
              hour: "numeric",
              minute: "2-digit",
              timeZone: "Asia/Kolkata",
            }).format(new Date(booking.startsAt))}
            {" · "}{formatRupees(booking.totalPrice)}
          </Text>
          {booking.paymentUrl ? (
            <Pressable
              onPress={() => void Linking.openURL(booking.paymentUrl!).catch(() => setError("Could not open the payment link."))}
              style={[styles.confirmButton, { backgroundColor: colors.accent }]}
            >
              <Text style={[styles.confirmButtonText, { color: colors.accentText }]}>Open payment page</Text>
            </Pressable>
          ) : null}
          {booking.paymentMethod === "razorpay" && booking.status === "pending_payment" ? (
            <Pressable
              disabled={saving}
              onPress={() => void refreshPaymentStatus()}
              style={[styles.confirmButton, { borderColor: colors.accent, borderWidth: 1 }]}
            >
              <Text style={[styles.confirmButtonText, { color: colors.accent }]}>
                {saving ? "Checking..." : "Check payment status"}
              </Text>
            </Pressable>
          ) : null}
        </View>
      ) : null}
      {!booking ? (
        <Pressable
          accessibilityRole="button"
          disabled={!heldSlot || loading || saving}
          onPress={() => void submitBooking()}
          style={[
            styles.confirmButton,
            { backgroundColor: colors.accent, opacity: !heldSlot || loading || saving ? 0.6 : 1 },
          ]}
        >
          <Text style={[styles.confirmButtonText, { color: colors.accentText }]}>
            {saving ? "Booking..." : paymentMethod === "pay_at_shop" ? "Confirm booking" : "Continue to payment"}
          </Text>
        </Pressable>
      ) : null}
    </Screen>
  );
}

const styles = StyleSheet.create({
  title: {
    fontSize: 30,
    fontWeight: "700",
  },
  services: {
    marginTop: 8,
    fontSize: 16,
    fontWeight: "600",
  },
  detail: {
    marginTop: 6,
    fontSize: 16,
  },
  sectionTitle: {
    marginTop: 22,
    marginBottom: 10,
    fontSize: 18,
    fontWeight: "700",
  },
  dateGrid: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 8,
  },
  dateButton: {
    borderWidth: 1,
    borderRadius: 12,
    paddingHorizontal: 10,
    paddingVertical: 10,
  },
  grid: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 10,
  },
  slot: {
    borderWidth: 1,
    borderRadius: 14,
    paddingVertical: 12,
    alignItems: "center",
    gap: 2,
  },
  slotText: {
    fontSize: 14,
    fontWeight: "700",
  },
  slotState: {
    fontSize: 12,
  },
  paymentOptions: {
    flexDirection: "row",
    gap: 10,
  },
  paymentOption: {
    flex: 1,
    alignItems: "center",
    borderWidth: 1,
    borderRadius: 12,
    padding: 14,
  },
  note: {
    marginTop: 8,
    fontSize: 14,
    lineHeight: 20,
  },
  error: {
    color: "#9B2C2C",
    fontSize: 14,
    lineHeight: 20,
  },
  confirmPanel: {
    marginTop: 18,
    borderRadius: 14,
    padding: 14,
    gap: 12,
  },
  confirmButton: {
    alignItems: "center",
    borderRadius: 12,
    paddingVertical: 13,
  },
  confirmButtonText: {
    fontSize: 15,
    fontWeight: "700",
  },
  confirmedTitle: {
    fontSize: 17,
    fontWeight: "800",
  },
});
