import { useEffect, useMemo, useState } from "react";
import {
  ActivityIndicator,
  Image,
  Linking,
  Modal,
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  View,
} from "react-native";
import { MaterialCommunityIcons } from "@expo/vector-icons";
import type { ImagePickerAsset } from "expo-image-picker";
import { getUserFacingError } from "../../../shared/api";
import { PasswordUpdateScreen } from "./PasswordUpdateScreen";
import {
  getCustomerAccountProfile,
  updateCustomerProfilePhoto,
  updateCustomerAccountProfile,
  type CustomerAccountProfile,
  type SignedInCustomer,
} from "../data/account";
import {
  getCustomerProfilePhotoUrl,
  pickCustomerProfilePhoto,
  removeCustomerProfilePhoto,
  uploadCustomerProfilePhoto,
  type CustomerPhotoSource,
} from "../data/profilePhoto";
import { formatRupees } from "../data/shops";
import { cancelCustomerBooking, getCustomerBookings, type CustomerBooking } from "../data/slots";
import { BackLink, Screen } from "../ui/Screen";
import { useTheme, type AppColors } from "../ui/theme";
import {
  getCustomerNotifications,
  markCustomerNotificationsRead,
  subscribeGroomXNotifications,
  type GroomXNotification,
} from "../../../shared/notifications";

type AccountScreenProps = {
  customer: SignedInCustomer;
  customerToken: string;
  onBack: () => void;
  onLogout: () => void;
  onProfilePhotoPathChange: (photoPath: string | null) => void;
  initialBookingId?: string | null;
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

export function AccountScreen({
  customer,
  customerToken,
  onBack,
  onLogout,
  onProfilePhotoPathChange,
  initialBookingId,
}: AccountScreenProps) {
  const { colors } = useTheme();
  const styles = useMemo(() => createAccountStyles(colors), [colors]);
  const [bookings, setBookings] = useState<CustomerBooking[]>([]);
  const [accountProfile, setAccountProfile] = useState<CustomerAccountProfile | null>(null);
  const [error, setError] = useState("");
  const [profileError, setProfileError] = useState("");
  const [loading, setLoading] = useState(true);
  const [profileLoading, setProfileLoading] = useState(true);
  const [editingProfile, setEditingProfile] = useState(false);
  const [savingProfile, setSavingProfile] = useState(false);
  const [firstName, setFirstName] = useState("");
  const [secondName, setSecondName] = useState("");
  const [lastName, setLastName] = useState("");
  const [profilePhotoUrl, setProfilePhotoUrl] = useState("");
  const [selectedPhoto, setSelectedPhoto] = useState<ImagePickerAsset | null>(null);
  const [photoPickerOpen, setPhotoPickerOpen] = useState(false);
  const [savingPhoto, setSavingPhoto] = useState(false);
  const [photoError, setPhotoError] = useState("");
  const [photoNotice, setPhotoNotice] = useState("");
  const [showBookings, setShowBookings] = useState(false);
  const [settingPassword, setSettingPassword] = useState(false);
  const [passwordNotice, setPasswordNotice] = useState("");
  const [notificationsOpen, setNotificationsOpen] = useState(false);
  const [notifications, setNotifications] = useState<GroomXNotification[]>([]);
  const [notificationsError, setNotificationsError] = useState("");
  const [selectedBookingId, setSelectedBookingId] = useState<string | null>(null);
  const [dismissedInitialBookingId, setDismissedInitialBookingId] = useState<string | null>(null);
  const [dashboardRetryKey, setDashboardRetryKey] = useState(0);
  const activeInitialBookingId = initialBookingId && initialBookingId !== dismissedInitialBookingId
    ? initialBookingId
    : null;
  function retryDashboard() {
    setLoading(true);
    setProfileLoading(true);
    setError("");
    setProfileError("");
    setNotificationsError("");
    setDashboardRetryKey((current) => current + 1);
  }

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
          setError(getUserFacingError(reason, "Could not load your bookings. Please try again."));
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
  }, [customerToken, dashboardRetryKey]);

  useEffect(() => {
    let active = true;
    getCustomerAccountProfile(customerToken)
      .then((result) => {
        if (active) {
          setAccountProfile(result);
          setProfileError("");
          setProfilePhotoUrl("");
          setPhotoError("");
          if (result.photoPath) {
            void getCustomerProfilePhotoUrl(customerToken)
              .then((url) => {
                if (active) setProfilePhotoUrl(url ?? "");
              })
              .catch((reason: unknown) => {
                if (active) {
                  setPhotoError(getUserFacingError(reason, "Could not load your profile photo. Please try again."));
                }
              });
          }
        }
      })
      .catch((reason: unknown) => {
        if (active) {
          setProfileError(getUserFacingError(reason, "Could not load account details. Please try again."));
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
  }, [customerToken, dashboardRetryKey]);

  useEffect(() => {
    let active = true;
    async function loadNotifications() {
      try {
        const result = await getCustomerNotifications(customerToken);
        if (active) {
          setNotifications(result.notifications);
          setNotificationsError("");
        }
      } catch (reason) {
        if (active) {
          setNotificationsError(getUserFacingError(reason, "Could not load notifications."));
        }
      }
    }
    void loadNotifications();
    const unsubscribe = accountProfile?.id
      ? subscribeGroomXNotifications(accountProfile.id, () => void loadNotifications())
      : () => undefined;
    return () => {
      active = false;
      unsubscribe();
    };
  }, [customerToken, accountProfile?.id, dashboardRetryKey]);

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
  const displayedBookings = activeInitialBookingId || selectedBookingId
    ? [...bookings].sort((a, b) =>
      Number(b.id === (activeInitialBookingId ?? selectedBookingId)) -
      Number(a.id === (activeInitialBookingId ?? selectedBookingId)),
    )
    : bookings;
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
  ];

  function startEditingProfile() {
    if (!accountProfile) return;
    setFirstName(accountProfile.firstName);
    setSecondName(accountProfile.secondName ?? "");
    setLastName(accountProfile.lastName);
    setProfileError("");
    setPhotoError("");
    setPhotoNotice("");
    setSelectedPhoto(null);
    setEditingProfile(true);
  }

  async function saveProfile() {
    setProfileError("");
    setSavingProfile(true);
    try {
      const updated = await updateCustomerAccountProfile(customerToken, {
        firstName,
        secondName,
        lastName,
      });
      setAccountProfile(updated);
      setEditingProfile(false);
    } catch (reason) {
      setProfileError(getUserFacingError(reason, "Could not save your profile. Please try again."));
    } finally {
      setSavingProfile(false);
    }
  }

  async function chooseProfilePhoto(source: CustomerPhotoSource) {
    setPhotoPickerOpen(false);
    setPhotoError("");
    setPhotoNotice("");
    try {
      const photo = await pickCustomerProfilePhoto(source);
      if (photo) setSelectedPhoto(photo);
    } catch (reason) {
      setPhotoError(getUserFacingError(reason, "Could not select a profile photo. Please try again."));
    }
  }

  async function cancelBooking(bookingId: string) {
    setError("");
    try {
      await cancelCustomerBooking(customerToken, bookingId);
      setBookings(await getCustomerBookings(customerToken));
    } catch (reason) {
      setError(getUserFacingError(reason, "Could not cancel this booking."));
    }
  }

  async function saveProfilePhoto() {
    if (!accountProfile || !selectedPhoto) return;
    setSavingPhoto(true);
    setPhotoError("");
    setPhotoNotice("");
    let uploadedPath = "";
    try {
      uploadedPath = await uploadCustomerProfilePhoto(accountProfile.id, selectedPhoto);
      let updated: CustomerAccountProfile;
      try {
        updated = await updateCustomerProfilePhoto(customerToken, uploadedPath);
      } catch (reason) {
        try {
          const current = await getCustomerAccountProfile(customerToken);
          if (current.photoPath === uploadedPath) {
            updated = current;
          } else {
            await removeCustomerProfilePhoto(accountProfile.id, uploadedPath);
            throw reason;
          }
        } catch (verificationError) {
          if (verificationError !== reason) {
            console.error("Could not verify customer profile photo persistence:", {
              errorName: verificationError instanceof Error ? verificationError.name : "unknown",
            });
            setPhotoNotice("Upload status could not be confirmed; your previous photo has been kept.");
          }
          throw reason;
        }
      }

      setAccountProfile(updated);
      onProfilePhotoPathChange(updated.photoPath);
      setProfilePhotoUrl(selectedPhoto.uri);
      setSelectedPhoto(null);
      setPhotoNotice("Profile photo updated.");
      if (accountProfile.photoPath && accountProfile.photoPath !== uploadedPath) {
        try {
          await removeCustomerProfilePhoto(accountProfile.id, accountProfile.photoPath);
        } catch {
          setPhotoNotice("Profile photo updated. The previous photo could not be removed right now.");
        }
      }
      try {
        const profilePhotoUrl = await getCustomerProfilePhotoUrl(customerToken);
        if (!profilePhotoUrl) {
          throw new Error("Could not load your profile photo. Please try again.");
        }
        setProfilePhotoUrl(profilePhotoUrl);
      } catch (reason) {
        setPhotoError(getUserFacingError(reason, "Could not refresh the profile photo preview."));
      }
    } catch (reason) {
      setPhotoError(getUserFacingError(reason, "Could not upload your profile photo. Please try again."));
    } finally {
      setSavingPhoto(false);
    }
  }

  if (settingPassword) {
    return (
      <PasswordUpdateScreen
        mode="account"
        onBack={() => setSettingPassword(false)}
        onComplete={() => {
          setSettingPassword(false);
          setPasswordNotice("Your password has been updated.");
        }}
      />
    );
  }

  return (
    <Screen>
      {showBookings || activeInitialBookingId ? (
        <>
          <BackLink
            label="Dashboard"
            onPress={() => {
              setShowBookings(false);
              if (initialBookingId) setDismissedInitialBookingId(initialBookingId);
            }}
          />
          <Text style={styles.bookingPageTitle}>My bookings</Text>
          <Text style={styles.bookingPageSubtitle}>Your appointments, payment details, and booking status.</Text>
          <View style={styles.sectionHeading}>
            <Text style={styles.sectionTitle}>All appointments</Text>
            <Text style={styles.bookingCount}>{bookings.length}</Text>
          </View>
          {error ? <Text style={styles.error}>{error}</Text> : null}
          {error ? (
            <Pressable
              accessibilityRole="button"
              onPress={retryDashboard}
              style={styles.profileAction}
            >
              <Text style={styles.profileActionText}>Retry</Text>
            </Pressable>
          ) : null}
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
          {displayedBookings.map((booking) => (
            <View key={booking.id} style={[
              styles.bookingCard,
              booking.id === (activeInitialBookingId ?? selectedBookingId)
                ? { borderColor: colors.accent, borderWidth: 2 }
                : null,
            ]}>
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
                      {booking.paymentStatus === "unpaid"
                        ? "Payment pending"
                        : booking.platformFeeStatus.replace(/_/g, " ")}
                    </Text>
                  ) : booking.paymentStatus === "refund_required" ? (
                    <Text style={styles.paymentNote}>Refund requires support</Text>
                  ) : null}
                </View>
                <Text style={styles.totalValue}>
                  {formatRupees(booking.totalPrice + booking.platformFeePaise / 100)}
                </Text>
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
                  <Text style={styles.paymentButtonText}>Complete Payment</Text>
                </Pressable>
              ) : null}
              {["pending_payment", "pending_approval", "confirmed"].includes(booking.status) ? (
                <Pressable
                  accessibilityRole="button"
                  onPress={() => void cancelBooking(booking.id)}
                  style={[styles.profileAction, styles.profileActionSecondary]}
                >
                  <Text style={styles.profileActionSecondaryText}>Cancel booking</Text>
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
          <View style={{ alignItems: "flex-end" }}>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={`${notifications.filter((item) => !item.isRead).length} unread notifications`}
              onPress={async () => {
                setNotificationsOpen((open) => !open);
                const unread = notifications.filter((item) => !item.isRead).map((item) => item.id);
                if (!notificationsOpen && unread.length > 0) {
                  try {
                    await markCustomerNotificationsRead(customerToken, unread);
                    setNotifications((current) => current.map((item) =>
                      unread.includes(item.id) ? { ...item, isRead: true } : item,
                    ));
                  } catch (reason) {
                    setNotificationsError(getUserFacingError(reason, "Could not update notifications."));
                  }
                }
              }}
              style={styles.profileAction}
            >
              <MaterialCommunityIcons name="bell-outline" size={22} color={colors.accent} />
              {notifications.some((item) => !item.isRead) ? (
                <View style={styles.notificationBadge}>
                  <Text style={styles.notificationBadgeText}>
                    {notifications.filter((item) => !item.isRead).length}
                  </Text>
                </View>
              ) : null}
            </Pressable>
          </View>
          {notificationsOpen ? (
            <View style={styles.profileCard}>
              <Text style={styles.detailLabel}>Notifications</Text>
              {notificationsError ? (
                <>
                  <Text style={styles.error}>{notificationsError}</Text>
                  <Pressable
                    accessibilityRole="button"
                    onPress={retryDashboard}
                    style={styles.profileAction}
                  >
                    <Text style={styles.profileActionText}>Retry notifications</Text>
                  </Pressable>
                </>
              ) : null}
              {notifications.length === 0 ? (
                <Text style={styles.profileNote}>No notifications yet.</Text>
              ) : notifications.slice(0, 20).map((item) => (
                <Pressable
                  key={item.id}
                  accessibilityRole="button"
                  onPress={() => {
                    setNotificationsOpen(false);
                    setSelectedBookingId(item.bookingId);
                    setShowBookings(Boolean(item.bookingId));
                  }}
                  style={[styles.detailCard, !item.isRead && { borderColor: colors.accent }]}
                >
                  <Text style={styles.detailLabel}>{item.title}</Text>
                  <Text style={styles.detailValue}>{item.message}</Text>
                </Pressable>
              ))}
            </View>
          ) : null}

          <View style={styles.hero}>
            <View style={styles.avatarContainer}>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel="Edit customer profile photo"
                onPress={() => setPhotoPickerOpen(true)}
                style={styles.avatar}
              >
                {selectedPhoto || profilePhotoUrl ? (
                  <Image
                    accessibilityLabel="Customer profile photo preview"
                    source={{ uri: selectedPhoto?.uri ?? profilePhotoUrl }}
                    style={styles.avatarImage}
                  />
                ) : (
                  <Text style={styles.avatarText}>{initials}</Text>
                )}
                <View style={styles.avatarEditBadge}>
                  <MaterialCommunityIcons name="camera-outline" size={14} color={colors.accentText} />
                </View>
              </Pressable>
              <Pressable
                accessibilityRole="button"
                onPress={() => setPhotoPickerOpen(true)}
                style={styles.editPhotoButton}
              >
                <Text style={styles.editPhotoText}>Edit Photo</Text>
              </Pressable>
            </View>
            <View style={styles.heroCopy}>
              <Text style={styles.eyebrow}>CUSTOMER ACCOUNT</Text>
              <Text style={styles.name}>{profileName}</Text>
              <Text style={styles.heroText}>Your GroomX bookings and account details, all in one place.</Text>
            </View>
          </View>
          {selectedPhoto ? (
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Save profile photo"
              disabled={!accountProfile || savingPhoto}
              onPress={() => void saveProfilePhoto()}
              style={[styles.photoSaveButton, savingPhoto && styles.profileActionDisabled]}
            >
              <Text style={styles.profileActionText}>
                {savingPhoto ? "Saving photo..." : "Save Photo"}
              </Text>
            </Pressable>
          ) : null}
          {photoNotice ? <Text style={styles.profileNote}>{photoNotice}</Text> : null}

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
              {profileLoading ? (
                <ActivityIndicator color={colors.accent} size="small" />
              ) : editingProfile ? null : (
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel="Edit profile"
                  disabled={!accountProfile}
                  onPress={startEditingProfile}
                  style={styles.editProfileButton}
                >
                  <MaterialCommunityIcons name="pencil-outline" size={17} color={colors.accent} />
                  <Text style={styles.editProfileText}>Edit</Text>
                </Pressable>
              )}
            </View>
            {profileError ? (
              <>
                <Text style={styles.error}>{profileError}</Text>
                <Pressable
                  accessibilityRole="button"
                  onPress={retryDashboard}
                  style={styles.profileAction}
                >
                  <Text style={styles.profileActionText}>Retry account details</Text>
                </Pressable>
              </>
            ) : null}
            {!editingProfile && photoError ? <Text style={styles.error}>{photoError}</Text> : null}
            {editingProfile ? (
              <View style={styles.profileForm}>
                {photoError ? <Text style={styles.error}>{photoError}</Text> : null}
                <TextInput
                  accessibilityLabel="First name"
                  autoCapitalize="words"
                  editable={!savingProfile}
                  onChangeText={setFirstName}
                  placeholder="First name"
                  style={styles.profileInput}
                  value={firstName}
                />
                <TextInput
                  accessibilityLabel="Second name"
                  autoCapitalize="words"
                  editable={!savingProfile}
                  onChangeText={setSecondName}
                  placeholder="Second name (optional)"
                  style={styles.profileInput}
                  value={secondName}
                />
                <TextInput
                  accessibilityLabel="Last name"
                  autoCapitalize="words"
                  editable={!savingProfile}
                  onChangeText={setLastName}
                  placeholder="Last name"
                  style={styles.profileInput}
                  value={lastName}
                />
                <Text style={styles.profileNote}>
                  Email and phone changes require verification and aren&apos;t available here yet.
                </Text>
                <View style={styles.profileActions}>
                  <Pressable
                    accessibilityRole="button"
                    disabled={savingProfile || savingPhoto}
                    onPress={() => {
                      setEditingProfile(false);
                      setSelectedPhoto(null);
                      setPhotoError("");
                      setPhotoNotice("");
                    }}
                    style={[styles.profileAction, styles.profileActionSecondary]}
                  >
                    <Text style={styles.profileActionSecondaryText}>Cancel</Text>
                  </Pressable>
                  <Pressable
                    accessibilityRole="button"
                    disabled={savingProfile || savingPhoto}
                    onPress={() => void saveProfile()}
                    style={[styles.profileAction, savingProfile && styles.profileActionDisabled]}
                  >
                    <Text style={styles.profileActionText}>{savingProfile ? "Saving..." : "Save changes"}</Text>
                  </Pressable>
                </View>
              </View>
            ) : (
              <View style={styles.detailGrid}>
                {profileDetails.map((item) => (
                  <View key={item.label} style={styles.detailCard}>
                    <MaterialCommunityIcons name={item.icon} size={18} color={colors.accent} />
                    <Text style={styles.detailLabel}>{item.label}</Text>
                    <Text style={styles.detailValue}>{item.value}</Text>
                  </View>
                ))}
              </View>
            )}
          </View>

          {passwordNotice ? <Text style={styles.profileNote}>{passwordNotice}</Text> : null}
          <Pressable
            accessibilityRole="button"
            onPress={() => {
              setPasswordNotice("");
              setSettingPassword(true);
            }}
            style={styles.profileAction}
          >
            <Text style={styles.profileActionText}>Set or change password</Text>
          </Pressable>

          {error ? <Text style={styles.error}>{error}</Text> : null}
          {error ? (
            <Pressable
              accessibilityRole="button"
              onPress={retryDashboard}
              style={styles.profileAction}
            >
              <Text style={styles.profileActionText}>Retry dashboard data</Text>
            </Pressable>
          ) : null}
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
      <Modal
        animationType="slide"
        onRequestClose={() => setPhotoPickerOpen(false)}
        transparent
        visible={photoPickerOpen}
      >
        <View style={styles.photoModalBackdrop}>
          <Pressable
            accessibilityLabel="Close photo options"
            onPress={() => setPhotoPickerOpen(false)}
            style={styles.photoModalDismiss}
          />
          <View style={styles.photoModalSheet}>
            <Text style={styles.photoModalTitle}>Profile photo</Text>
            <Pressable
              accessibilityRole="button"
              onPress={() => void chooseProfilePhoto("gallery")}
              style={styles.photoOption}
            >
              <Text style={styles.photoOptionText}>Choose from gallery</Text>
            </Pressable>
            <Pressable
              accessibilityRole="button"
              onPress={() => void chooseProfilePhoto("camera")}
              style={styles.photoOption}
            >
              <Text style={styles.photoOptionText}>Take a photo</Text>
            </Pressable>
            <Pressable
              accessibilityRole="button"
              onPress={() => setPhotoPickerOpen(false)}
              style={[styles.photoOption, styles.photoCancelOption]}
            >
              <Text style={styles.photoCancelText}>Cancel</Text>
            </Pressable>
          </View>
        </View>
      </Modal>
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
    avatarContainer: {
      alignItems: "center",
      gap: 4,
    },
    avatar: {
      alignItems: "center",
      backgroundColor: colors.accent,
      borderRadius: 40,
      height: 58,
      justifyContent: "center",
      overflow: "hidden",
      position: "relative",
      width: 58,
    },
    avatarEditBadge: {
      alignItems: "center",
      backgroundColor: colors.accent,
      borderColor: colors.surface,
      borderRadius: 12,
      borderWidth: 2,
      bottom: 0,
      height: 24,
      justifyContent: "center",
      position: "absolute",
      right: 0,
      width: 24,
    },
    editPhotoButton: {
      paddingHorizontal: 4,
      paddingVertical: 2,
    },
    editPhotoText: {
      color: colors.accent,
      fontSize: 11,
      fontWeight: "800",
    },
    notificationBadge: {
      alignItems: "center",
      backgroundColor: "#b42318",
      borderRadius: 9,
      height: 18,
      justifyContent: "center",
      minWidth: 18,
      position: "absolute",
      right: -2,
      top: -2,
    },
    notificationBadgeText: {
      color: colors.accentText,
      fontSize: 10,
      fontWeight: "800",
      paddingHorizontal: 4,
    },
    avatarImage: {
      height: "100%",
      width: "100%",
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
    editProfileButton: {
      alignItems: "center",
      flexDirection: "row",
      gap: 5,
      paddingHorizontal: 8,
      paddingVertical: 6,
    },
    editProfileText: {
      color: colors.accent,
      fontSize: 13,
      fontWeight: "700",
    },
    profileForm: {
      gap: 10,
    },
    profileInput: {
      backgroundColor: colors.surface,
      borderColor: colors.line,
      borderRadius: 10,
      borderWidth: 1,
      color: colors.text,
      minHeight: 46,
      paddingHorizontal: 12,
    },
    profileNote: {
      color: colors.muted,
      fontSize: 12,
      lineHeight: 17,
    },
    profileActions: {
      flexDirection: "row",
      gap: 10,
      marginTop: 2,
    },
    profileAction: {
      alignItems: "center",
      backgroundColor: colors.accent,
      borderRadius: 10,
      flex: 1,
      justifyContent: "center",
      minHeight: 44,
      paddingHorizontal: 10,
    },
    photoSaveButton: {
      alignItems: "center",
      backgroundColor: colors.accent,
      borderRadius: 10,
      justifyContent: "center",
      minHeight: 46,
      paddingHorizontal: 16,
    },
    profileActionSecondary: {
      backgroundColor: colors.surface,
      borderColor: colors.line,
      borderWidth: 1,
    },
    profileActionText: {
      color: colors.accentText,
      fontSize: 13,
      fontWeight: "700",
    },
    profileActionSecondaryText: {
      color: colors.text,
      fontSize: 13,
      fontWeight: "700",
    },
    profileActionDisabled: {
      opacity: 0.6,
    },
    photoModalBackdrop: {
      backgroundColor: "rgba(0, 0, 0, 0.4)",
      flex: 1,
      justifyContent: "flex-end",
    },
    photoModalDismiss: {
      bottom: 0,
      left: 0,
      position: "absolute",
      right: 0,
      top: 0,
    },
    photoModalSheet: {
      backgroundColor: colors.card,
      borderColor: colors.line,
      borderTopLeftRadius: 20,
      borderTopRightRadius: 20,
      borderWidth: 1,
      gap: 8,
      padding: 18,
      paddingBottom: 28,
    },
    photoModalTitle: {
      color: colors.text,
      fontSize: 18,
      fontWeight: "800",
      marginBottom: 4,
    },
    photoOption: {
      alignItems: "center",
      backgroundColor: colors.surface,
      borderRadius: 11,
      justifyContent: "center",
      minHeight: 48,
      paddingHorizontal: 12,
    },
    photoOptionText: {
      color: colors.text,
      fontSize: 14,
      fontWeight: "700",
    },
    photoCancelOption: {
      backgroundColor: "transparent",
    },
    photoCancelText: {
      color: colors.accent,
      fontSize: 14,
      fontWeight: "700",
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
