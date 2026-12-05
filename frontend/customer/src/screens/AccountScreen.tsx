import { useEffect, useMemo, useState } from "react";
import { ActivityIndicator, Linking, Pressable, StyleSheet, Text, View } from "react-native";
import { MaterialCommunityIcons } from "@expo/vector-icons";
import { getCustomerAccountProfile, type CustomerAccountProfile, type SignedInCustomer } from "../data/account";
import { formatRupees } from "../data/shops";
import { getCustomerBookings, type CustomerBooking } from "../data/slots";
import { BackLink, Screen } from "../ui/Screen";
import { useTheme, type AppColors } from "../ui/theme";

type AccountScreenProps = {
  customer: SignedInCustomer;
  customerToken: string;
  onBack: () => void;
  onLogout: () => void;
};

function formatBookingDate(value: string): string {
  return new Intl.DateTimeFormat("en-IN", {
    weekday: "short",
    day: "numeric",
    month: "short",
    year: "numeric",
    hour: "numeric",
    minute: "2-digit",
    timeZone: "Asia/Kolkata",
  }).format(new Date(value));
}

function formatAccountDate(value: string): string {
  return new Intl.DateTimeFormat("en-IN", {
    day: "numeric",
    month: "short",
    year: "numeric",
    timeZone: "Asia/Kolkata",
  }).format(new Date(value));
}

function bookingStatusLabel(status: CustomerBooking["status"]): string {
  if (status === "pending_approval") return "Waiting for approval";
  if (status === "payment_conflict") return "Payment support needed";
  return status.replace(/_/g, " ");
}

export function AccountScreen({ customer, customerToken, onBack, onLogout }: AccountScreenProps) {
  const { colors } = useTheme();
  const styles = useMemo(() => createAccountStyles(colors), [colors]);
  const [bookings, setBookings] = useState<CustomerBooking[]>([]);
  const [accountProfile, setAccountProfile] = useState<CustomerAccountProfile | null>(null);
  const [error, setError] = useState("");
  const [profileError, setProfileError] = useState("");
  const [loading, setLoading] = useState(true);
  const [profileLoading, setProfileLoading] = useState(true);
  const [showBookings, setShowBookings] = useState(false);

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

  useEffect(() => {
    let active = true;
    getCustomerAccountProfile(customerToken)
      .then((result) => {
        if (active) {
          setAccountProfile(result);
          setProfileError("");
        }
      })
      .catch((reason: unknown) => {
        if (active) {
          setProfileError(reason instanceof Error ? reason.message : "Could not load account details.");
        }
      })
      .finally(() => {
        if (active) {
          setProfileLoading(false);
        }
      });
    return () => {
      active = false;
    };
  }, [customerToken]);

  const activeCount = bookings.filter((booking) => (
    ["pending_payment", "pending_approval", "confirmed"].includes(booking.status)
  )).length;
  const completedCount = bookings.filter((booking) => booking.status === "completed").length;
  const attentionCount = bookings.filter((booking) => (
    booking.status === "pending_payment" || booking.status === "payment_conflict"
  )).length;
  const initials = (accountProfile
    ? [accountProfile.firstName, accountProfile.secondName, accountProfile.lastName].filter(Boolean).join(" ")
    : customer.name)
    .trim()
    .split(/\s+/)
    .slice(0, 2)
    .map((part) => part[0] ?? "")
    .join("")
    .toUpperCase() || "G";

  const summary = [
    { label: "My bookings", value: bookings.length, icon: "calendar-month-outline" as const },
    { label: "Active", value: activeCount, icon: "calendar-clock-outline" as const },
    { label: "Completed", value: completedCount, icon: "check-circle-outline" as const },
    { label: "Payment action", value: attentionCount, icon: "credit-card-clock-outline" as const },
  ];
  const profileName = accountProfile
    ? [accountProfile.firstName, accountProfile.secondName, accountProfile.lastName].filter(Boolean).join(" ")
    : customer.name;
  const unavailable = profileLoading ? "Loading..." : "Unavailable";
  const profileDetails = [
    { label: "Full name", value: profileName || unavailable, icon: "account-outline" as const },
    { label: "First name", value: accountProfile?.firstName || unavailable, icon: "account-outline" as const },
    { label: "Second name", value: accountProfile ? accountProfile.secondName || "Not provided" : unavailable, icon: "account-outline" as const },
    { label: "Last name", value: accountProfile?.lastName || unavailable, icon: "account-outline" as const },
    { label: "Email", value: accountProfile?.email || customer.email || unavailable, icon: "email-outline" as const },
    { label: "Phone", value: accountProfile?.phone || customer.phone || unavailable, icon: "phone-outline" as const },
    {
      label: "Account status",
      value: accountProfile ? (accountProfile.isVerified ? "Verified" : "Not verified") : unavailable,
      icon: "shield-check-outline" as const,
    },
    {
      label: "Member since",
      value: accountProfile ? formatAccountDate(accountProfile.createdAt) : unavailable,
      icon: "calendar-month-outline" as const,
    },
    { label: "Account ID", value: accountProfile?.id || unavailable, icon: "card-account-details-outline" as const },
  ];

  return (
    <Screen>
      {showBookings ? (
        <>
          <BackLink label="Dashboard" onPress={() => setShowBookings(false)} />
          <Text style={styles.bookingPageTitle}>My bookings</Text>
          <Text style={styles.bookingPageSubtitle}>Your appointments, payment details, and booking status.</Text>
          <View style={styles.sectionHeading}>
            <Text style={styles.sectionTitle}>All appointments</Text>
            <Text style={styles.bookingCount}>{bookings.length}</Text>
          </View>
          {error ? <Text style={styles.error}>{error}</Text> : null}
          {loading ? <ActivityIndicator color={colors.accent} /> : null}
          {bookings.length === 0 && !error && !loading ? (
            <View style={styles.emptyCard}>
              <View style={styles.emptyIcon}>
                <MaterialCommunityIcons name="calendar-blank-outline" size={26} color={colors.accent} />
              </View>
              <Text style={styles.emptyTitle}>No bookings yet</Text>
              <Text style={styles.emptyText}>Your appointments will appear here after you book a shop.</Text>
            </View>
          ) : null}
          {bookings.map((booking) => (
            <View key={booking.id} style={styles.bookingCard}>
              <View style={styles.bookingHeader}>
                <View style={styles.shopIcon}>
                  <MaterialCommunityIcons name="storefront-outline" size={21} color={colors.accent} />
                </View>
                <View style={styles.bookingHeading}>
                  <Text style={styles.bookingTitle}>{booking.shopName}</Text>
                  <Text style={styles.bookingDate}>{formatBookingDate(booking.startsAt)}</Text>
                </View>
                <View style={styles.statusBadge}>
                  <Text style={styles.bookingStatus}>{bookingStatusLabel(booking.status)}</Text>
                </View>
              </View>

              <View style={styles.bookingDetails}>
                <View style={styles.bookingInfoRow}>
                  <MaterialCommunityIcons name="content-cut" size={17} color={colors.muted} />
                  <Text style={styles.bookingInfo}>{booking.services.map((service) => service.name).join(" + ")}</Text>
                </View>
                <View style={styles.bookingInfoRow}>
                  <MaterialCommunityIcons name="credit-card-outline" size={17} color={colors.muted} />
                  <Text style={styles.bookingInfo}>
                    {booking.paymentMethod === "razorpay" ? "Online payment" : "Pay at shop"}
                    {" · "}
                    {booking.paymentStatus.replace(/_/g, " ")}
                  </Text>
                </View>
              </View>

              <View style={styles.paymentSummary}>
                <View style={styles.paymentText}>
                  <Text style={styles.paymentLabel}>Total</Text>
                  {booking.platformFeePaise > 0 ? (
                    <Text style={styles.paymentNote}>
                      Platform fee {formatRupees(booking.platformFeePaise / 100)}
                      {booking.paymentStatus === "unpaid"
                        ? ` · ${formatRupees(booking.totalPrice - booking.platformFeePaise / 100)} due at shop`
                        : ` · ${booking.platformFeeStatus.replace(/_/g, " ")}`}
                    </Text>
                  ) : booking.paymentStatus === "refund_required" ? (
                    <Text style={styles.paymentNote}>Refund requires support</Text>
                  ) : null}
                </View>
                <Text style={styles.totalValue}>{formatRupees(booking.totalPrice)}</Text>
              </View>

              {booking.razorpayPaymentId || booking.paidAt ? (
                <View style={styles.bookingInfoRow}>
                  <MaterialCommunityIcons name="receipt-text-outline" size={17} color={colors.muted} />
                  <Text style={styles.bookingInfo}>
                    {booking.razorpayPaymentId ? `Payment reference: ${booking.razorpayPaymentId}` : "Payment received"}
                    {booking.paidAt ? ` · ${formatBookingDate(booking.paidAt)}` : ""}
                  </Text>
                </View>
              ) : null}

              {booking.paymentUrl && booking.status === "pending_payment" ? (
                <Pressable
                  accessibilityRole="button"
                  onPress={() => void Linking.openURL(booking.paymentUrl!).catch(() => setError("Could not open the payment link."))}
                  style={({ pressed }) => [styles.paymentButton, pressed && styles.paymentButtonPressed]}
                >
                  <MaterialCommunityIcons name="lock-check-outline" size={18} color={colors.accentText} />
                  <Text style={styles.paymentButtonText}>Continue payment</Text>
                </Pressable>
              ) : null}
            </View>
          ))}
          <Pressable
            accessibilityRole="button"
            onPress={onLogout}
            style={({ pressed }) => [styles.logoutButton, pressed && styles.logoutButtonPressed]}
          >
            <MaterialCommunityIcons name="logout" size={18} color={colors.accent} />
            <Text style={styles.logoutText}>Log out</Text>
          </Pressable>
        </>
      ) : (
        <>
          <BackLink label="Home" onPress={onBack} />

          <View style={styles.hero}>
            <View style={styles.avatar}>
              <Text style={styles.avatarText}>{initials}</Text>
            </View>
            <View style={styles.heroCopy}>
              <Text style={styles.eyebrow}>CUSTOMER ACCOUNT</Text>
              <Text style={styles.name}>{profileName}</Text>
              <Text style={styles.heroText}>Your GroomX bookings and account details, all in one place.</Text>
            </View>
          </View>

          <View style={styles.sectionHeading}>
            <Text style={styles.sectionTitle}>Booking overview</Text>
            {loading ? <ActivityIndicator color={colors.accent} size="small" /> : null}
          </View>
          <View style={styles.summaryGrid}>
            {summary.map((item, index) => {
              const content = (
                <>
                  <View style={styles.summaryIcon}>
                    <MaterialCommunityIcons name={item.icon} size={19} color={colors.accent} />
                  </View>
                  <Text style={styles.summaryValue}>{item.value}</Text>
                  <Text style={styles.summaryLabel}>{item.label}</Text>
                  {index === 0 ? (
                    <View style={styles.bookingTileFooter}>
                      <Text style={styles.bookingTileHint}>Tap to view appointments</Text>
                      <MaterialCommunityIcons name="arrow-right" size={16} color={colors.accent} />
                    </View>
                  ) : null}
                </>
              );

              return index === 0 ? (
                <Pressable
                  key={item.label}
                  accessibilityRole="button"
                  accessibilityLabel={`Open my bookings, ${item.value} total`}
                  onPress={() => setShowBookings(true)}
                  style={({ pressed }) => [styles.summaryCard, styles.bookingTile, pressed && styles.bookingTilePressed]}
                >
                  {content}
                </Pressable>
              ) : (
                <View key={item.label} style={styles.summaryCard}>
                  {content}
                </View>
              );
            })}
          </View>

          <View style={styles.profileCard}>
            <View style={styles.sectionHeading}>
              <Text style={styles.sectionTitle}>Account details</Text>
              {profileLoading
                ? <ActivityIndicator color={colors.accent} size="small" />
                : <MaterialCommunityIcons name="account-circle-outline" size={22} color={colors.accent} />}
            </View>
            {profileError ? <Text style={styles.error}>{profileError}</Text> : null}
            <View style={styles.detailGrid}>
              {profileDetails.map((item) => (
                <View key={item.label} style={styles.detailCard}>
                  <MaterialCommunityIcons name={item.icon} size={18} color={colors.accent} />
                  <Text style={styles.detailLabel}>{item.label}</Text>
                  <Text
                    selectable={item.label === "Account ID"}
                    numberOfLines={item.label === "Account ID" ? 2 : undefined}
                    style={[styles.detailValue, item.label === "Account ID" && styles.accountId]}
                  >
                    {item.value}
                  </Text>
                </View>
              ))}
            </View>
          </View>

          {error ? <Text style={styles.error}>{error}</Text> : null}
          <Pressable
            accessibilityRole="button"
            onPress={onLogout}
            style={({ pressed }) => [styles.logoutButton, pressed && styles.logoutButtonPressed]}
          >
            <MaterialCommunityIcons name="logout" size={18} color={colors.accent} />
            <Text style={styles.logoutText}>Log out</Text>
          </Pressable>
        </>
      )}
    </Screen>
  );
}

function createAccountStyles(colors: AppColors) {
  return StyleSheet.create({
    hero: {
      alignItems: "center",
      backgroundColor: colors.surface,
      borderColor: colors.line,
      borderRadius: 18,
      borderWidth: 1,
      flexDirection: "row",
      gap: 14,
      padding: 16,
    },
    avatar: {
      alignItems: "center",
      backgroundColor: colors.accent,
      borderRadius: 18,
      height: 58,
      justifyContent: "center",
      width: 58,
    },
    avatarText: {
      color: colors.accentText,
      fontSize: 20,
      fontWeight: "800",
    },
    heroCopy: {
      flex: 1,
      gap: 3,
    },
    eyebrow: {
      color: colors.accent,
      fontSize: 10,
      fontWeight: "800",
      letterSpacing: 1,
    },
    name: {
      color: colors.text,
      fontSize: 20,
      fontWeight: "800",
    },
    heroText: {
      color: colors.muted,
      fontSize: 12,
      lineHeight: 17,
    },
    sectionHeading: {
      alignItems: "center",
      flexDirection: "row",
      justifyContent: "space-between",
      marginTop: 16,
      marginBottom: 10,
    },
    sectionTitle: {
      color: colors.text,
      fontSize: 18,
      fontWeight: "800",
    },
    bookingPageTitle: {
      color: colors.text,
      fontSize: 28,
      fontWeight: "800",
      marginTop: 4,
    },
    bookingPageSubtitle: {
      color: colors.muted,
      fontSize: 13,
      lineHeight: 19,
      marginTop: 4,
    },
    summaryGrid: {
      flexDirection: "row",
      flexWrap: "wrap",
      gap: 10,
    },
    summaryCard: {
      backgroundColor: colors.card,
      borderColor: colors.line,
      borderRadius: 15,
      borderWidth: 1,
      flexBasis: "45%",
      flexGrow: 1,
      minHeight: 112,
      padding: 12,
    },
    summaryIcon: {
      alignItems: "center",
      backgroundColor: colors.surface,
      borderRadius: 10,
      height: 32,
      justifyContent: "center",
      marginBottom: 8,
      width: 32,
    },
    summaryValue: {
      color: colors.text,
      fontSize: 22,
      fontWeight: "800",
    },
    summaryLabel: {
      color: colors.muted,
      fontSize: 11,
      marginTop: 2,
    },
    bookingTile: {
      justifyContent: "space-between",
    },
    bookingTilePressed: {
      backgroundColor: colors.pressed,
    },
    bookingTileFooter: {
      alignItems: "center",
      flexDirection: "row",
      justifyContent: "space-between",
      marginTop: 8,
    },
    bookingTileHint: {
      color: colors.accent,
      fontSize: 10,
      fontWeight: "700",
    },
    profileCard: {
      backgroundColor: colors.card,
      borderColor: colors.line,
      borderRadius: 16,
      borderWidth: 1,
      marginTop: 16,
      padding: 14,
    },
    detailGrid: {
      flexDirection: "row",
      flexWrap: "wrap",
      gap: 10,
    },
    detailCard: {
      backgroundColor: colors.surface,
      borderRadius: 12,
      flexBasis: "45%",
      flexGrow: 1,
      gap: 5,
      minWidth: 0,
      padding: 12,
    },
    detailLabel: {
      color: colors.muted,
      fontSize: 11,
    },
    detailValue: {
      color: colors.text,
      fontSize: 13,
      fontWeight: "600",
    },
    accountId: {
      fontSize: 10,
    },
    bookingCount: {
      backgroundColor: colors.surface,
      borderRadius: 999,
      color: colors.accent,
      fontSize: 12,
      fontWeight: "800",
      overflow: "hidden",
      paddingHorizontal: 10,
      paddingVertical: 5,
    },
    bookingCard: {
      backgroundColor: colors.card,
      borderColor: colors.line,
      borderRadius: 16,
      borderWidth: 1,
      marginBottom: 10,
      padding: 14,
    },
    bookingHeader: {
      alignItems: "center",
      flexDirection: "row",
      gap: 10,
    },
    shopIcon: {
      alignItems: "center",
      backgroundColor: colors.surface,
      borderRadius: 12,
      height: 42,
      justifyContent: "center",
      width: 42,
    },
    bookingHeading: {
      flex: 1,
      gap: 3,
    },
    bookingTitle: {
      color: colors.text,
      fontSize: 15,
      fontWeight: "800",
    },
    bookingDate: {
      color: colors.muted,
      fontSize: 11,
    },
    statusBadge: {
      alignSelf: "flex-start",
      backgroundColor: colors.surface,
      borderRadius: 999,
      maxWidth: 112,
      paddingHorizontal: 8,
      paddingVertical: 5,
    },
    bookingStatus: {
      color: colors.accent,
      fontSize: 10,
      fontWeight: "800",
      textAlign: "center",
      textTransform: "capitalize",
    },
    bookingDetails: {
      borderBottomColor: colors.line,
      borderBottomWidth: 1,
      borderTopColor: colors.line,
      borderTopWidth: 1,
      gap: 9,
      marginTop: 13,
      paddingVertical: 12,
    },
    bookingInfoRow: {
      alignItems: "flex-start",
      flexDirection: "row",
      gap: 8,
    },
    bookingInfo: {
      color: colors.muted,
      flex: 1,
      fontSize: 12,
      lineHeight: 17,
    },
    paymentSummary: {
      alignItems: "center",
      flexDirection: "row",
      justifyContent: "space-between",
      gap: 8,
      paddingTop: 11,
    },
    paymentText: {
      flex: 1,
      gap: 3,
    },
    paymentLabel: {
      color: colors.muted,
      fontSize: 11,
    },
    paymentNote: {
      color: colors.muted,
      fontSize: 10,
      lineHeight: 14,
    },
    totalValue: {
      color: colors.accent,
      fontSize: 17,
      fontWeight: "800",
    },
    paymentButton: {
      alignItems: "center",
      backgroundColor: colors.accent,
      borderRadius: 11,
      flexDirection: "row",
      gap: 7,
      justifyContent: "center",
      marginTop: 12,
      minHeight: 44,
      paddingHorizontal: 14,
    },
    paymentButtonPressed: {
      opacity: 0.82,
    },
    paymentButtonText: {
      color: colors.accentText,
      fontSize: 13,
      fontWeight: "700",
    },
    emptyCard: {
      alignItems: "center",
      backgroundColor: colors.card,
      borderColor: colors.line,
      borderRadius: 16,
      borderWidth: 1,
      padding: 22,
    },
    emptyIcon: {
      alignItems: "center",
      backgroundColor: colors.surface,
      borderRadius: 16,
      height: 52,
      justifyContent: "center",
      width: 52,
    },
    emptyTitle: {
      color: colors.text,
      fontSize: 16,
      fontWeight: "800",
      marginTop: 12,
    },
    emptyText: {
      color: colors.muted,
      fontSize: 12,
      lineHeight: 18,
      marginTop: 5,
      textAlign: "center",
    },
    error: {
      color: colors.mode === "dark" ? "#F28B82" : "#9B2C2C",
      fontSize: 13,
      lineHeight: 18,
    },
    logoutButton: {
      alignItems: "center",
      backgroundColor: colors.card,
      borderColor: colors.line,
      borderRadius: 13,
      borderWidth: 1,
      flexDirection: "row",
      gap: 8,
      justifyContent: "center",
      marginTop: 8,
      minHeight: 48,
    },
    logoutButtonPressed: {
      backgroundColor: colors.pressed,
    },
    logoutText: {
      color: colors.accent,
      fontSize: 14,
      fontWeight: "700",
    },
  });
}
