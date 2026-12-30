import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  ActivityIndicator,
  FlatList,
  Linking,
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from "react-native";
import { MaterialCommunityIcons } from "@expo/vector-icons";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { formatRupees, type Service, type Shop } from "../data/shops";
import {
  bookingDateChoices,
  createCustomerBooking,
  getAvailability,
  getCustomerBookings,
  type CustomerBooking,
  type TimeSlot,
} from "../data/slots";
import { BackLink, Screen } from "../ui/Screen";
import { useTheme } from "../ui/theme";
import { getUserFacingError } from "../../../shared/api";
import { getSupabaseClient } from "../../../shared/supabase";
import { getBookingPriceBreakdownFromRupees } from "../../../shared/bookingPricing";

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
    return "The shop approved your chair. Any remaining balance is payable at the shop.";
  }
  if (booking.status === "pending_approval") {
    return "Payment is complete. Waiting for the shop to check chair availability.";
  }
  if (booking.status === "pending_payment") {
    return "Complete payment to send your request to the shop.";
  }
  if (booking.platformFeeStatus === "refunded") {
    return "The shop could not confirm availability. Your payment has been refunded.";
  }
  if (booking.platformFeeStatus === "refund_initiated") {
    return "The shop could not confirm availability. Your refund has been started.";
  }
  if (booking.platformFeeStatus === "refund_required") {
    return "The shop could not confirm availability. Your fee refund needs support.";
  }
  if (booking.platformFeeStatus === "refund_failed") {
    return "The payment refund could not be processed. Contact support.";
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
  const [refreshingAvailability, setRefreshingAvailability] = useState(false);
  const [timePickerOpen, setTimePickerOpen] = useState(false);
  const [availability, setAvailability] = useState<Awaited<ReturnType<typeof getAvailability>> | null>(null);
  const [booking, setBooking] = useState<CustomerBooking | null>(null);
  const [clockNow, setClockNow] = useState(0);
  const paymentRedirected = useRef(false);
  const availabilityRequestId = useRef(0);
  const bookingRequest = useRef<{ fingerprint: string; idempotencyKey: string } | null>(null);
  const serviceIdsKey = useMemo(() => services.map((service) => service.id).join(","), [services]);
  const totalPrice = availability?.totalPrice ?? services.reduce((total, service) => total + service.price, 0);
  const priceBreakdown = getBookingPriceBreakdownFromRupees(totalPrice);
  const totalMinutes = availability?.totalMinutes ?? services.reduce((total, service) => total + service.minutes, 0);
  const selectedSlot = availability?.slots.find((slot) => slot.id === heldSlot?.id) ?? null;
  const approvalSecondsLeft = booking?.approvalExpiresAt && clockNow > 0
    ? Math.max(0, Math.ceil((new Date(booking.approvalExpiresAt).getTime() - clockNow) / 1000))
    : null;
  const bookingId = booking?.id;
  const bookingStatus = booking?.status;
  const insets = useSafeAreaInsets();

  const loadAvailability = useCallback(async (silent = false) => {
    const requestId = ++availabilityRequestId.current;
    if (!silent) {
      setRefreshingAvailability(true);
    }
    setError("");
    try {
      const result = await getAvailability(shop.id, selectedDate, serviceIdsKey.split(",").filter(Boolean));
      if (requestId !== availabilityRequestId.current) {
        return null;
      }
      setAvailability(result);
      return result;
    } catch (reason: unknown) {
      if (requestId === availabilityRequestId.current) {
        setError(getUserFacingError(reason, "Could not load available times. Please try again."));
      }
      return null;
    } finally {
      if (requestId === availabilityRequestId.current) {
        if (!silent) {
          setRefreshingAvailability(false);
        }
      }
    }
  }, [shop.id, selectedDate, serviceIdsKey]);

  useEffect(() => {
    const requestId = ++availabilityRequestId.current;
    let active = true;
    getAvailability(shop.id, selectedDate, serviceIdsKey.split(",").filter(Boolean))
      .then((result) => {
        if (active && requestId === availabilityRequestId.current) {
          setAvailability(result);
        }
      })
      .catch((reason: unknown) => {
        if (active && requestId === availabilityRequestId.current) {
          setError(getUserFacingError(reason, "Could not load available times. Please try again."));
        }
      })
      .finally(() => {
        if (active && requestId === availabilityRequestId.current) {
          setLoading(false);
        }
      });
    return () => {
      active = false;
      availabilityRequestId.current += 1;
    };
  }, [shop.id, selectedDate, serviceIdsKey]);

  useEffect(() => {
    const supabase = getSupabaseClient();
    if (!supabase) return;

    const channel = supabase.channel(`groomx-bookings-${shop.id}-${selectedDate}`);
    channel
      .on(
        "postgres_changes",
        {
          event: "*",
          schema: "public",
          table: "bookings",
          filter: `shop_id=eq.${shop.id}`,
        },
        () => {
          void loadAvailability(true);
        },
      )
      .subscribe();

    return () => {
      void supabase.removeChannel(channel).catch((reason: unknown) => {
        console.warn("Could not clean up booking availability realtime channel.", {
          errorName: reason instanceof Error ? reason.name : "unknown",
        });
      });
    };
  }, [shop.id, selectedDate, loadAvailability]);

  useEffect(() => {
    if (!timePickerOpen) {
      return;
    }
    const timer = setInterval(() => {
      void loadAvailability(true).then((latest) => {
        if (latest && heldSlot && !latest.slots.some((slot) => slot.id === heldSlot.id && slot.remainingCapacity > 0)) {
          onHold(null);
        }
      });
    }, 15000);
    return () => clearInterval(timer);
  }, [timePickerOpen, loadAvailability, heldSlot, onHold]);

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
          setError(getUserFacingError(reason, "Could not check the booking status. Please try again."));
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
    if (selectedSlot?.remainingCapacity === 0) {
      setError("That time is full. Choose another appointment time.");
      return;
    }
    setError("");
    setNotice("");
    setSaving(true);
    const fingerprint = `${shop.id}|${heldSlot.startsAt}|${serviceIdsKey}`;
    if (bookingRequest.current?.fingerprint !== fingerprint) {
      bookingRequest.current = {
        fingerprint,
        idempotencyKey: `${Date.now().toString(36)}-${Math.random().toString(36).slice(2)}`,
      };
    }
    try {
      const created = await createCustomerBooking(customerToken, {
        shopId: shop.id,
        startsAt: heldSlot.startsAt,
        serviceIds: serviceIdsKey.split(",").filter(Boolean),
        paymentMethod: "pay_at_shop",
        idempotencyKey: bookingRequest.current.idempotencyKey,
      });
      bookingRequest.current = null;
      setBooking(created);
      if (created.paymentUrl) {
        try {
          await Linking.openURL(created.paymentUrl);
          setNotice("The Razorpay checkout is open. The shop will have up to 3 minutes to approve availability after payment.");
        } catch {
          setNotice("The request is waiting for payment. Use the payment link below to continue.");
        }
      }
    } catch (reason) {
      const message = getUserFacingError(reason, "Could not create this booking. Please try again.");
      await loadAvailability(true);
      setError(message);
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
      setError(getUserFacingError(reason, "Could not refresh payment status. Please try again."));
    } finally {
      setSaving(false);
    }
  }

  async function openTimePicker() {
    setTimePickerOpen(true);
    const latest = await loadAvailability();
    if (latest && heldSlot && !latest.slots.some((slot) => slot.id === heldSlot.id && slot.remainingCapacity > 0)) {
      onHold(null);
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
        {totalMinutes} min · {formatRupees(priceBreakdown.customerTotalPaise / 100)} incl. booking fee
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

      <Text style={[styles.sectionTitle, { color: colors.text }]}>Available Time</Text>
      {loading ? <ActivityIndicator color={colors.accent} /> : null}
      {!loading && !refreshingAvailability && availability?.slots.length === 0 ? (
        <Text style={[styles.note, { color: colors.muted }]}>
          No times are available on this date. Try another date.
        </Text>
      ) : null}
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={
          selectedSlot
            ? `${selectedSlot.label}, ${selectedSlot.remainingCapacity} chairs left. Change time`
            : "Select a time"
        }
        accessibilityState={{ disabled: loading || refreshingAvailability }}
        disabled={loading || refreshingAvailability}
        onPress={() => void openTimePicker()}
        style={[
          styles.timeSelector,
          {
            backgroundColor: colors.card,
            borderColor: selectedSlot ? colors.accent : colors.line,
            opacity: loading || refreshingAvailability ? 0.7 : 1,
          },
        ]}
      >
        <Text
          numberOfLines={1}
          style={[styles.timeSelectorText, { color: selectedSlot ? colors.text : colors.muted }]}
        >
          {selectedSlot
            ? `${selectedSlot.label}  ·  ${selectedSlot.remainingCapacity} chair${selectedSlot.remainingCapacity === 1 ? "" : "s"} left`
            : loading ? "Loading available times..." : "Select a time"}
        </Text>
        <MaterialCommunityIcons name="chevron-down" size={24} color={colors.accent} />
      </Pressable>

      <Text style={[styles.sectionTitle, { color: colors.text }]}>Payment</Text>
      {heldSlot ? (
        <View style={[styles.confirmPanel, { backgroundColor: colors.card }]}>
          <Text style={[styles.confirmedTitle, { color: colors.text }]}>Payment breakdown</Text>
          <Text style={[styles.note, { color: colors.muted }]}>Partner service price: {formatRupees(totalPrice)}</Text>
          <Text style={[styles.note, { color: colors.muted }]}>
            GroomX booking fee (30%): {formatRupees(priceBreakdown.platformFeePaise / 100)}
          </Text>
          <Text style={[styles.note, { color: colors.muted }]}>
            Pay directly to salon: {formatRupees(totalPrice)}
          </Text>
          <Text style={[styles.confirmedTitle, { color: colors.accent }]}>
            Customer total: {formatRupees(priceBreakdown.customerTotalPaise / 100)}
          </Text>
          <Text style={[styles.confirmedTitle, { color: colors.accent }]}>
            Amount payable now: {formatRupees(priceBreakdown.platformFeePaise / 100)}
          </Text>
        </View>
      ) : null}
      <Text style={[styles.note, { color: colors.muted }]}>
        Razorpay will show the exact payable amount. The shop then has 3 minutes to approve chair availability.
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
            {" · "}{formatRupees((booking.totalPrice * 100 + booking.platformFeePaise) / 100)} total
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
              <Text style={[styles.confirmButtonText, { color: colors.accentText }]}>Complete Payment</Text>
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
            {saving ? "Preparing payment..." : "Complete Payment"}
          </Text>
        </Pressable>
      ) : null}
      <Modal
        visible={timePickerOpen}
        transparent
        animationType="slide"
        onRequestClose={() => setTimePickerOpen(false)}
      >
        <View style={styles.timePickerBackdrop}>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Close available times"
            onPress={() => setTimePickerOpen(false)}
            style={StyleSheet.absoluteFill}
          />
          <View
            style={[
              styles.timePickerSheet,
              {
                backgroundColor: colors.background,
                borderColor: colors.line,
                paddingBottom: Math.max(20, insets.bottom + 12),
              },
            ]}
          >
            <View style={styles.timePickerHeader}>
              <View style={styles.timePickerHeading}>
                <Text style={[styles.timePickerTitle, { color: colors.text }]}>Available Time</Text>
                <Text style={[styles.timePickerSubtitle, { color: colors.muted }]}>
                  {shop.name} · {dates.find((date) => date.value === selectedDate)?.weekday ?? ""}
                </Text>
              </View>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel="Close available times"
                hitSlop={10}
                onPress={() => setTimePickerOpen(false)}
              >
                <MaterialCommunityIcons name="close" size={24} color={colors.text} />
              </Pressable>
            </View>
            {refreshingAvailability ? (
              <View style={styles.timePickerMessage}>
                <ActivityIndicator color={colors.accent} />
                <Text style={[styles.note, { color: colors.muted }]}>Refreshing available times...</Text>
              </View>
            ) : error ? (
              <Text style={[styles.error, styles.timePickerError]}>{error}</Text>
            ) : availability?.slots.length ? (
              <FlatList
                data={availability.slots}
                keyExtractor={(slot) => slot.id}
                style={styles.timeOptionsList}
                contentContainerStyle={styles.timeOptionsContent}
                showsVerticalScrollIndicator
                nestedScrollEnabled
                renderItem={({ item: slot }) => {
                  const selected = heldSlot?.id === slot.id;
                  return (
                    <Pressable
                      accessibilityRole="button"
                      accessibilityLabel={`${slot.label}, ${slot.remainingCapacity} chair${slot.remainingCapacity === 1 ? "" : "s"} left`}
                      accessibilityState={{ selected, disabled: slot.remainingCapacity === 0 }}
                      disabled={slot.remainingCapacity === 0}
                      onPress={() => {
                        onHold(slot);
                        setBooking(null);
                        setNotice("");
                        setTimePickerOpen(false);
                      }}
                      style={[
                        styles.timeOption,
                        {
                          backgroundColor: selected ? colors.pressed : colors.card,
                          borderColor: selected ? colors.accent : colors.line,
                          opacity: slot.remainingCapacity === 0 ? 0.5 : 1,
                        },
                      ]}
                    >
                      <Text style={[styles.timeOptionLabel, { color: colors.text }]}>{slot.label}</Text>
                      <Text style={[styles.timeOptionAvailability, { color: colors.muted }]}>
                        {slot.remainingCapacity === 0 ? "Full" : `${slot.remainingCapacity} chair${slot.remainingCapacity === 1 ? "" : "s"} left`}
                      </Text>
                      {selected ? (
                        <MaterialCommunityIcons name="check" size={20} color={colors.accent} />
                      ) : null}
                    </Pressable>
                  );
                }}
              />
            ) : (
              <Text style={[styles.note, styles.timePickerEmpty, { color: colors.muted }]}>
                No times are available on this date. Try another date.
              </Text>
            )}
          </View>
        </View>
      </Modal>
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
  timeSelector: {
    minHeight: 56,
    borderWidth: 1,
    borderRadius: 14,
    paddingHorizontal: 16,
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
  },
  timeSelectorText: {
    flex: 1,
    fontSize: 15,
    fontWeight: "700",
  },
  timePickerBackdrop: {
    flex: 1,
    justifyContent: "flex-end",
    backgroundColor: "rgba(0,0,0,0.45)",
  },
  timePickerSheet: {
    maxHeight: "82%",
    borderTopLeftRadius: 24,
    borderTopRightRadius: 24,
    borderTopWidth: StyleSheet.hairlineWidth,
    paddingHorizontal: 20,
    paddingTop: 22,
  },
  timePickerHeader: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    gap: 12,
    marginBottom: 14,
  },
  timePickerHeading: {
    flex: 1,
    gap: 4,
  },
  timePickerTitle: {
    fontSize: 20,
    fontWeight: "800",
  },
  timePickerSubtitle: {
    fontSize: 13,
  },
  timePickerMessage: {
    alignItems: "center",
    justifyContent: "center",
    gap: 8,
    minHeight: 120,
  },
  timePickerError: {
    marginTop: 4,
    marginBottom: 12,
  },
  timePickerEmpty: {
    marginTop: 4,
    marginBottom: 16,
  },
  timeOptionsList: {
    flexGrow: 0,
    flexShrink: 1,
    maxHeight: 460,
  },
  timeOptionsContent: {
    gap: 8,
    paddingBottom: 4,
  },
  timeOption: {
    minHeight: 58,
    borderWidth: 1,
    borderRadius: 14,
    paddingHorizontal: 14,
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
  },
  timeOptionLabel: {
    flex: 1,
    fontSize: 15,
    fontWeight: "700",
  },
  timeOptionAvailability: {
    fontSize: 13,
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
