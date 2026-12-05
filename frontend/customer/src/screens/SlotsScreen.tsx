import { useEffect, useMemo, useRef, useState } from "react";
import {
  ActivityIndicator,
  Linking,
  Pressable,
  ScrollView,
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
  onPaymentSettled: () => void;
};

const dates = bookingDateChoices();

function bookingStatusNotice(booking: CustomerBooking): string {
  if (booking.status === "confirmed") {
    return "The shop approved your chair. Your 70% balance is payable at the shop.";
  }
  if (booking.status === "pending_approval") {
    return "Your platform fee is paid. Waiting for the shop to check chair availability.";
  }
  if (booking.status === "pending_payment") {
    return "Pay the 30% platform fee to send your request to the shop.";
  }
  if (booking.platformFeeStatus === "refunded") {
    return "The shop could not confirm availability. Your platform fee has been refunded.";
  }
  if (booking.platformFeeStatus === "refund_initiated") {
    return "The shop could not confirm availability. Your platform-fee refund has been started.";
  }
  if (booking.platformFeeStatus === "refund_required") {
    return "The shop could not confirm availability. Your fee refund needs support.";
  }
  if (booking.platformFeeStatus === "refund_failed") {
    return "The platform-fee refund could not be processed. Contact support.";
  }
  if (booking.status === "expired") {
    return "The payment or shop-approval window expired. Please choose another time.";
  }
  if (booking.status === "payment_conflict") {
    return "We could not verify the payment. Contact support before trying again.";
  }
  return "This booking was cancelled.";
}

function hasVerifiedPayment(booking: CustomerBooking): boolean {
  return booking.paymentStatus === "paid" ||
    booking.platformFeeStatus === "paid" ||
    (Boolean(booking.razorpayPaymentId) &&
      ["refund_required", "refund_initiated", "refund_failed", "refunded"].includes(booking.platformFeeStatus));
}

export function SlotsScreen({
  shop,
  services,
  customerToken,
  heldSlot,
  onBack,
  onHold,
  onPaymentSettled,
}: SlotsScreenProps) {
  const { colors } = useTheme();
  const [selectedDate, setSelectedDate] = useState(dates[0]?.value ?? "");
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [availability, setAvailability] = useState<Awaited<ReturnType<typeof getAvailability>> | null>(null);
  const [booking, setBooking] = useState<CustomerBooking | null>(null);
  const [clockNow, setClockNow] = useState(0);
  const paymentRedirected = useRef(false);
  const serviceIdsKey = useMemo(() => services.map((service) => service.id).join(","), [services]);
  const totalPrice = availability?.totalPrice ?? services.reduce((total, service) => total + service.price, 0);
  const totalMinutes = availability?.totalMinutes ?? services.reduce((total, service) => total + service.minutes, 0);
  const platformFeePaise = booking?.platformFeePaise ?? totalPrice * 30;
  const balanceDue = totalPrice - platformFeePaise / 100;
  const approvalSecondsLeft = booking?.approvalExpiresAt && clockNow > 0
    ? Math.max(0, Math.ceil((new Date(booking.approvalExpiresAt).getTime() - clockNow) / 1000))
    : null;
  const bookingId = booking?.id;
  const bookingStatus = booking?.status;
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

  useEffect(() => {
    if (!bookingId || (bookingStatus !== "pending_payment" && bookingStatus !== "pending_approval")) {
      return;
    }
    let active = true;
    let checking = false;
    const refresh = async () => {
      if (checking) {
        return;
      }
      checking = true;
      try {
        const customerBookings = await getCustomerBookings(customerToken);
        const latest = customerBookings.find((item) => item.id === bookingId);
        if (active && latest) {
          setBooking(latest);
          setNotice(bookingStatusNotice(latest));
          setError("");
          if (hasVerifiedPayment(latest) && !paymentRedirected.current) {
            paymentRedirected.current = true;
            onPaymentSettled();
          }
        }
      } catch (reason) {
        if (active) {
          setError(reason instanceof Error ? reason.message : "Could not check the booking status.");
        }
      } finally {
        checking = false;
      }
    };
    const timer = setInterval(() => void refresh(), 5000);
    return () => {
      active = false;
      clearInterval(timer);
    };
  }, [bookingId, bookingStatus, customerToken, onPaymentSettled]);

  useEffect(() => {
    if (!booking?.approvalExpiresAt) {
      return;
    }
    const updateClock = () => setClockNow(Date.now());
    updateClock();
    const timer = setInterval(updateClock, 1000);
    return () => clearInterval(timer);
  }, [booking?.approvalExpiresAt]);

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
        paymentMethod: "pay_at_shop",
      });
      setBooking(created);
      if (created.paymentUrl) {
        try {
          await Linking.openURL(created.paymentUrl);
          setNotice("Pay the 30% platform fee. The shop will then have up to 3 minutes to approve chair availability.");
        } catch {
          setNotice("The request is waiting for payment. Use the payment link below to continue.");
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
        setNotice(bookingStatusNotice(latest));
        if (hasVerifiedPayment(latest) && !paymentRedirected.current) {
          paymentRedirected.current = true;
          onPaymentSettled();
        }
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
      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        contentContainerStyle={styles.dateRow}
      >
        {dates.map((date) => {
          const selected = selectedDate === date.value;
          return (
            <Pressable
              key={date.value}
              accessibilityRole="button"
              accessibilityLabel={`${date.weekday}, ${date.day} ${date.month}`}
              accessibilityState={{ selected }}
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
              <Text style={[styles.dateWeekday, { color: selected ? colors.accentText : colors.muted }]}>
                {date.weekday}
              </Text>
              <Text style={[styles.dateDay, { color: selected ? colors.accentText : colors.text }]}>
                {date.day}
              </Text>
              <Text style={[styles.dateMonth, { color: selected ? colors.accentText : colors.muted }]}>
                {date.month}
              </Text>
            </Pressable>
          );
        })}
      </ScrollView>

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
      <View style={[styles.paymentSummary, { backgroundColor: colors.card, borderColor: colors.line }]}>
        <View style={styles.paymentLine}>
          <Text style={[styles.paymentLabel, { color: colors.text }]}>Pay now · 30% platform fee</Text>
          <Text style={[styles.paymentAmount, { color: colors.text }]}>
            {formatRupees(platformFeePaise / 100)}
          </Text>
        </View>
        <View style={styles.paymentLine}>
          <Text style={[styles.paymentLabel, { color: colors.muted }]}>Remaining balance · pay at shop</Text>
          <Text style={[styles.paymentAmount, { color: colors.muted }]}>{formatRupees(balanceDue)}</Text>
        </View>
      </View>
      <Text style={[styles.note, { color: colors.muted }]}>
        Pay the platform fee securely first. The shop then has 3 minutes to approve chair availability. If it declines or does not respond, the fee refund is started automatically.
      </Text>

      {error ? <Text style={styles.error}>{error}</Text> : null}
      {notice ? <Text style={[styles.note, { color: colors.accent }]}>{notice}</Text> : null}
      {booking ? (
        <View style={[styles.confirmPanel, { backgroundColor: colors.card }]}>
          <Text style={[styles.confirmedTitle, { color: colors.accent }]}>
            {booking.status === "confirmed"
              ? "Appointment confirmed"
              : booking.status === "pending_approval"
                ? "Checking chair availability"
                : booking.status === "pending_payment"
                  ? "Waiting for platform-fee payment"
                  : booking.platformFeeStatus === "refund_required" || booking.platformFeeStatus === "refund_failed"
                    ? "Fee refund needs support"
                    : booking.platformFeeStatus === "refund_initiated"
                      ? "Fee refund started"
                      : booking.platformFeeStatus === "refunded"
                        ? "Platform fee refunded"
                        : booking.status === "payment_conflict"
                          ? "Payment needs support"
                          : booking.status === "expired"
                            ? "Booking request expired"
                            : "Booking cancelled"}
          </Text>
          <Text style={[styles.note, { color: colors.text }]}>
            {shop.name} · {heldSlot?.label ?? new Intl.DateTimeFormat("en-IN", {
              hour: "numeric",
              minute: "2-digit",
              timeZone: "Asia/Kolkata",
            }).format(new Date(booking.startsAt))}
            {" · "}{formatRupees(booking.totalPrice)}
          </Text>
          {booking.status === "pending_approval" ? (
            <View style={styles.waitingRow}>
              <ActivityIndicator color={colors.accent} />
              <Text style={[styles.note, styles.waitingText, { color: colors.muted }]}>
                {approvalSecondsLeft === null
                  ? "Waiting for the shop to approve your chair."
                  : `Waiting for the shop · ${Math.floor(approvalSecondsLeft / 60)}:${String(approvalSecondsLeft % 60).padStart(2, "0")} left`}
              </Text>
            </View>
          ) : null}
          <Text style={[styles.note, { color: colors.muted }]}>{bookingStatusNotice(booking)}</Text>
          {booking.paymentUrl ? (
            <Pressable
              onPress={() => void Linking.openURL(booking.paymentUrl!).catch(() => setError("Could not open the payment link."))}
              style={[styles.confirmButton, { backgroundColor: colors.accent }]}
            >
              <Text style={[styles.confirmButtonText, { color: colors.accentText }]}>Open payment page</Text>
            </Pressable>
          ) : null}
          {booking.status === "pending_payment" || booking.status === "pending_approval" ? (
            <Pressable
              disabled={saving}
              onPress={() => void refreshPaymentStatus()}
              style={[styles.confirmButton, { borderColor: colors.accent, borderWidth: 1 }]}
            >
              <Text style={[styles.confirmButtonText, { color: colors.accent }]}>
                {saving ? "Checking..." : "Check booking status"}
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
            {saving ? "Preparing payment..." : "Pay 30% platform fee"}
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
  dateRow: {
    flexDirection: "row",
    gap: 10,
    paddingVertical: 2,
  },
  dateButton: {
    width: 64,
    minHeight: 82,
    borderWidth: 1,
    borderRadius: 16,
    alignItems: "center",
    justifyContent: "center",
    gap: 2,
  },
  dateWeekday: {
    fontSize: 12,
    fontWeight: "600",
    textTransform: "uppercase",
  },
  dateDay: {
    fontSize: 22,
    fontWeight: "800",
    lineHeight: 26,
  },
  dateMonth: {
    fontSize: 12,
    fontWeight: "600",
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
  paymentSummary: {
    borderWidth: 1,
    borderRadius: 14,
    padding: 14,
    gap: 12,
  },
  paymentLine: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    gap: 8,
  },
  paymentLabel: {
    flex: 1,
    fontSize: 14,
    fontWeight: "600",
  },
  paymentAmount: {
    fontSize: 15,
    fontWeight: "700",
  },
  waitingRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
  },
  waitingText: {
    flex: 1,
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
