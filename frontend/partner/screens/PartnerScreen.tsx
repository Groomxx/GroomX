import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  ActivityIndicator,
  Image,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  type StyleProp,
  type ViewStyle,
  View,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { MaterialCommunityIcons } from "@expo/vector-icons";
import type { ImagePickerAsset } from "expo-image-picker";
import { getUserFacingError } from "../../shared/api";
import { deleteSession, getSession, setSession } from "../../shared/sessionStorage";
import { getSupabaseClient } from "../../shared/supabase";
import {
  getPartnerNotifications,
  markPartnerNotificationsRead,
  subscribeGroomXNotifications,
  type GroomXNotification,
} from "../../shared/notifications";
import { ShopApplicationForm } from "../components/ShopApplicationForm";
import { PartnerAnalyticsPanel } from "../components/PartnerAnalytics";
import { PasswordUpdateScreen } from "../../customer/src/screens/PasswordUpdateScreen";
import { PARTNER_TERMS_VERSION } from "../lib/partner-terms";
import { dummyReviewsForShop } from "../lib/dummy-reviews";
import { useTheme, type AppColors } from "../../customer/src/ui/theme";
import {
  beginGoogleSignIn,
  GOOGLE_INTENDED_ROLE_KEY,
  type GoogleProfile,
} from "../../shared/googleAuth";
import {
  getMyShops,
  getPartnerAccount,
  getPartnerBookings,
  getPartnerVisitHistory,
  markPartnerBookingPaid,
  signUpPartner,
  deleteIncompletePartnerShop,
  updatePartnerAccountName,
  updatePartnerShopDetails,
  submitShopApplication,
  submitGoogleShopApplication,
  updatePartnerShopPhotos,
  uploadPartnerShopPhotos,
  PARTNER_PENDING_ERROR,
  type PartnerAccountNameUpdate,
  type PartnerAccountProfile,
  type PartnerShopProfileUpdate,
  updatePartnerBooking,
  type PartnerBooking,
  type PartnerVisitHistory,
  type PartnerVisitStatus,
  type PartnerShop,
  type ShopApplicationInput,
} from "../lib/partner-api";
import { normalizeIndianPhone } from "../../shared/identity";
import { pickShopPhotoAssets } from "../lib/shop-photos";

type ScreenMode = "login" | "signup" | "application" | "pending" | "dashboard" | "shops" | "shop_management" | "bookings" | "history" | "analytics";

const sessionKey = "groomx-partner-session";
const weekdays = ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"];
const photoPlaceholderBase = StyleSheet.create({
  photoPlaceholder: {
    alignItems: "center",
    justifyContent: "center",
  },
}).photoPlaceholder;

function ShopPhotoPreview({
  uri,
  style,
  backgroundColor,
  iconColor,
}: {
  uri: string | null | undefined;
  style: StyleProp<ViewStyle>;
  backgroundColor: string;
  iconColor: string;
}) {
  const [failedUri, setFailedUri] = useState<string | null>(null);
  const showImage = Boolean(uri) && failedUri !== uri;

  return (
    <View style={style}>
      {showImage ? (
        <Image
          source={{ uri: uri!, cache: "force-cache" }}
          resizeMode="cover"
          onError={() => setFailedUri(uri!)}
          style={StyleSheet.absoluteFill}
        />
      ) : (
        <View
          style={[
            StyleSheet.absoluteFill,
            photoPlaceholderBase,
            { backgroundColor },
          ]}
        >
          <MaterialCommunityIcons name="storefront-outline" size={36} color={iconColor} />
        </View>
      )}
    </View>
  );
}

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

function createShopSubmissionKey(): string {
  return `${Date.now().toString(36)}-${Math.random().toString(36).slice(2)}-${Math.random().toString(36).slice(2)}`;
}

function shopSubmissionStorageKey(partnerId: string): string {
  return `groomx-partner-shop-submission-${partnerId}`;
}

async function loadShopSubmissionKey(partnerId: string): Promise<string> {
  const storageKey = shopSubmissionStorageKey(partnerId);
  const savedKey = await getSession(storageKey);
  if (savedKey) return savedKey;
  const key = createShopSubmissionKey();
  await setSession(storageKey, key);
  return key;
}

function formatMemberSince(value: string): string {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "Unavailable";
  return new Intl.DateTimeFormat("en-IN", {
    day: "numeric",
    month: "short",
    year: "numeric",
  }).format(date);
}

async function verifyPartnerSupabaseSession(account: PartnerAccountProfile): Promise<void> {
  const supabase = getSupabaseClient();
  if (!supabase) {
    throw new Error("Supabase Auth is not configured in this app build.");
  }
  const { data, error } = await supabase.auth.getSession();
  if (error || !data.session || data.session.user.id !== account.supabaseAuthUserId) {
    throw new Error("Your secure Partner session is unavailable. Please log in again.");
  }
}

export default function PartnerHomeScreen({
  onBack,
  onLogout,
  onRequestLogin,
  googleRegistration,
  onRegistrationSubmitted,
  initialPartnerName,
  onPartnerNameChange,
  onPartnerTokenChange,
  initialPartnerToken = "",
  initialMode = "login",
  initialNotificationTarget = null,
}: {
  onBack: () => void;
  onLogout?: () => void;
  onRequestLogin: () => void;
  googleRegistration?: GoogleProfile;
  onRegistrationSubmitted?: () => void | Promise<void>;
  initialPartnerName?: string;
  onPartnerNameChange?: (name: string) => void;
  onPartnerTokenChange?: (token: string) => void;
  initialPartnerToken?: string;
  initialMode?: "login" | "signup" | "application" | "pending";
  initialNotificationTarget?: { shopId: string; bookingId: string } | null;
}) {
  const { colors } = useTheme();
  const styles = useMemo(() => createPartnerStyles(colors), [colors]);
  const googleNameParts = (googleRegistration?.name ?? "").trim().split(/\s+/);
  const [mode, setMode] = useState<ScreenMode>(initialMode);
  const [showPasswordScreen, setShowPasswordScreen] = useState(false);
  const [restoring, setRestoring] = useState(initialMode === "login");
  const [localToken, setLocalToken] = useState(initialPartnerToken);
  const token = initialPartnerToken || localToken;
  const [shops, setShops] = useState<PartnerShop[]>([]);
  const [partnerAccount, setPartnerAccount] = useState<PartnerAccountProfile | null>(null);
  const [bookings, setBookings] = useState<PartnerBooking[]>([]);
  const [bookingShopId, setBookingShopId] = useState("");
  const [updatingBookingId, setUpdatingBookingId] = useState("");
  const [loading, setLoading] = useState(false);
  const [googleLoading, setGoogleLoading] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [firstName, setFirstName] = useState(googleNameParts[0] ?? "");
  const [lastName, setLastName] = useState(googleNameParts.slice(1).join(" "));
  const [phone, setPhone] = useState("");
  const [email, setEmail] = useState(googleRegistration?.email ?? "");
  const [password, setPassword] = useState("");
  const [shop, setShop] = useState<ShopApplicationInput>(createEmptyShop);
  const [shopSubmissionKey, setShopSubmissionKey] = useState("");
  const [shopPhotos, setShopPhotos] = useState<ImagePickerAsset[]>([]);
  const [termsAccepted, setTermsAccepted] = useState(false);
  const [history, setHistory] = useState<PartnerVisitHistory | null>(null);
  const [historyShopId, setHistoryShopId] = useState("");
  const [historySearch, setHistorySearch] = useState("");
  const [historyStatus, setHistoryStatus] = useState<PartnerVisitStatus | "all">("all");
  const [historyDatePreset, setHistoryDatePreset] = useState("30");
  const [historyDateFrom, setHistoryDateFrom] = useState("");
  const [historyDateTo, setHistoryDateTo] = useState("");
  const [selectedNotificationBookingId, setSelectedNotificationBookingId] = useState("");
  const handledNotificationBookingId = useRef("");
  const [partnerName, setPartnerName] = useState(initialPartnerName ?? "");
  const [selectedShopId, setSelectedShopId] = useState("");
  const [editingPartnerProfile, setEditingPartnerProfile] = useState(false);
  const [savingPartnerProfile, setSavingPartnerProfile] = useState(false);
  const [partnerProfileDraft, setPartnerProfileDraft] = useState<PartnerAccountNameUpdate>({
    firstName: "",
    secondName: "",
    lastName: "",
  });
  const [editingShopDetails, setEditingShopDetails] = useState(false);
  const [savingShopDetails, setSavingShopDetails] = useState(false);
  const [shopProfileDraft, setShopProfileDraft] = useState<PartnerShopProfileUpdate | null>(null);
  const [notifications, setNotifications] = useState<GroomXNotification[]>([]);
  const [notificationsError, setNotificationsError] = useState("");
  const [notificationsOpen, setNotificationsOpen] = useState(false);

  useEffect(() => {
    if (partnerName) onPartnerNameChange?.(partnerName);
  }, [onPartnerNameChange, partnerName]);

  async function loadShops(accessToken: string) {
    const [shopResult, accountResult] = await Promise.all([
      getMyShops(accessToken),
      getPartnerAccount(accessToken),
    ]);
    await verifyPartnerSupabaseSession(accountResult.account);
    setShopSubmissionKey(await loadShopSubmissionKey(accountResult.account.id));
    setShops(shopResult.shops);
    setPartnerAccount(accountResult.account);
    setPartnerName([accountResult.account.firstName, accountResult.account.secondName, accountResult.account.lastName]
      .filter(Boolean).join(" "));
    setPhone(accountResult.account.phone);
    setShop((current) => ({ ...current, phone: current.phone || accountResult.account.phone }));
    setMode(accountResult.account.isVerified
      ? shopResult.shops.length > 0 ? "dashboard" : "application"
      : shopResult.shops.length > 0 ? "pending" : "application");
  }

  const openBookings = useCallback(async (shopId: string) => {
    setError("");
    setNotice("");
    setLoading(true);
    try {
      const result = await getPartnerBookings(token, shopId);
      setBookings(result.bookings);
      setBookingShopId(shopId);
      setMode("bookings");
    } catch (reason) {
      setError(getUserFacingError(reason, "Could not load shop bookings. Please try again."));
    } finally {
      setLoading(false);
    }
  }, [setBookingShopId, setBookings, setError, setLoading, setMode, setNotice, token]);

  useEffect(() => {
    if (googleRegistration || initialMode === "signup" || initialMode === "pending") {
      return;
    }
    let active = true;
    getSession(sessionKey)
      .then(async (savedToken) => {
        if (!savedToken) {
          return;
        }
        try {
          const [shopResult, accountResult] = await Promise.all([
            getMyShops(savedToken),
            getPartnerAccount(savedToken),
          ]);
          await verifyPartnerSupabaseSession(accountResult.account);
          const submissionKey = await loadShopSubmissionKey(accountResult.account.id);
          if (active) {
            setShopSubmissionKey(submissionKey);
            setLocalToken(savedToken);
            onPartnerTokenChange?.(savedToken);
            setShops(shopResult.shops);
            setPartnerAccount(accountResult.account);
            setPartnerName([accountResult.account.firstName, accountResult.account.secondName, accountResult.account.lastName]
              .filter(Boolean).join(" "));
            setPhone(accountResult.account.phone);
            setShop((current) => ({ ...current, phone: current.phone || accountResult.account.phone }));
            setMode(accountResult.account.isVerified
              ? shopResult.shops.length > 0 ? "dashboard" : "application"
              : shopResult.shops.length > 0 ? "pending" : "application");
          }
        } catch (reason) {
          if (active) {
            const message = getUserFacingError(reason, "Could not load your shop applications. Please try again.");
            setError(message);
            if (message.includes("secure Partner session")) {
              await deleteSession(sessionKey);
            }
          }
        }
      })
      .catch((reason: unknown) => {
        if (active) {
          setError(getUserFacingError(reason, "Could not read the saved sign-in. Please try again."));
        }
      })
      .finally(() => {
        if (active) {
          setRestoring(false);
        }
      });

    return () => {
      active = false;
    };
  }, [googleRegistration, initialMode, onPartnerTokenChange]);

  useEffect(() => {
    if (
      !initialNotificationTarget ||
      !token ||
      !shops.some((shop) => shop.id === initialNotificationTarget.shopId) ||
      handledNotificationBookingId.current === initialNotificationTarget.bookingId
    ) {
      return;
    }
    handledNotificationBookingId.current = initialNotificationTarget.bookingId;
    setSelectedNotificationBookingId(initialNotificationTarget.bookingId);
    void openBookings(initialNotificationTarget.shopId);
  }, [initialNotificationTarget, openBookings, shops, token]);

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
          setError(getUserFacingError(reason, "Could not refresh shop bookings. Please try again."));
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

  useEffect(() => {
    if (!token || !partnerAccount?.id) return;
    let active = true;
    const refresh = async () => {
      try {
        const result = await getPartnerNotifications(token);
        if (active) {
          setNotifications(result.notifications);
          setNotificationsError("");
        }
      } catch (reason) {
        if (active) {
          setNotificationsError(getUserFacingError(reason, "Could not load notifications."));
        }
      }
    };
    void refresh();
    const unsubscribe = subscribeGroomXNotifications(partnerAccount.id, () => void refresh());
    return () => {
      active = false;
      unsubscribe();
    };
  }, [partnerAccount?.id, token]);

  async function togglePartnerNotifications() {
    const opening = !notificationsOpen;
    setNotificationsOpen(opening);
    if (!opening) return;
    const unread = notifications.filter((item) => !item.isRead).map((item) => item.id);
    if (unread.length === 0) return;
    try {
      await markPartnerNotificationsRead(token, unread);
      setNotifications((current) => current.map((item) =>
        unread.includes(item.id) ? { ...item, isRead: true } : item,
      ));
    } catch (reason) {
      setNotificationsError(getUserFacingError(reason, "Could not update notifications."));
    }
  }

  async function openPartnerNotification(item: GroomXNotification) {
    setNotificationsOpen(false);
    if (!item.isRead) {
      try {
        await markPartnerNotificationsRead(token, [item.id]);
        setNotifications((current) => current.map((notification) =>
          notification.id === item.id ? { ...notification, isRead: true } : notification,
        ));
      } catch (reason) {
        setNotificationsError(getUserFacingError(reason, "Could not update notification status."));
      }
    }
    const shopId = typeof item.data.shopId === "string" ? item.data.shopId : "";
    if (shopId && shops.some((shop) => shop.id === shopId)) {
      setSelectedNotificationBookingId(item.bookingId ?? "");
      await openBookings(shopId);
    } else {
      setMode("shops");
    }
  }

  async function retryLoadPartnerAccount() {
    setError("");
    setLoading(true);
    try {
      await loadShops(token);
    } catch (reason) {
      setError(getUserFacingError(reason, "Could not load your Partner account. Please try again."));
    } finally {
      setLoading(false);
    }
  }

  async function refreshPendingAccount() {
    setError("");
    setNotice("");
    setLoading(true);
    try {
      await loadShops(token);
      setNotice("Partner approval status refreshed.");
    } catch (reason) {
      setError(getUserFacingError(reason, "Could not refresh Partner approval. Please try again."));
    } finally {
      setLoading(false);
    }
  }

  function startEditingPartnerProfile() {
    if (!partnerAccount) return;
    setPartnerProfileDraft({
      firstName: partnerAccount.firstName,
      secondName: partnerAccount.secondName ?? "",
      lastName: partnerAccount.lastName,
    });
    setError("");
    setNotice("");
    setEditingPartnerProfile(true);
  }

  async function savePartnerProfile() {
    if (!token) return;
    setError("");
    setNotice("");
    setSavingPartnerProfile(true);
    try {
      const result = await updatePartnerAccountName(token, partnerProfileDraft);
      setPartnerAccount(result.account);
      setPartnerName([result.account.firstName, result.account.secondName, result.account.lastName]
        .filter(Boolean).join(" "));
      setEditingPartnerProfile(false);
      setNotice("Partner profile updated.");
    } catch (reason) {
      setError(getUserFacingError(reason, "Could not save your Partner profile. Please try again."));
    } finally {
      setSavingPartnerProfile(false);
    }
  }

  function startEditingShopDetails(target: PartnerShop) {
    setShopProfileDraft({
      name: target.name,
      description: target.description,
      phone: target.phone,
      address: target.address,
      area: target.area,
      city: target.city,
      state: target.state,
      postalCode: target.postalCode,
      openingHours: weekdays.map((day) => {
        const hours = target.openingHours.find((item) => item.day === day);
        return {
          day,
          open: hours?.open ?? false,
          opensAt: hours?.open ? (hours.opensAt ?? "09:00") : null,
          closesAt: hours?.open ? (hours.closesAt ?? "18:00") : null,
        };
      }),
    });
    setError("");
    setNotice("");
    setEditingShopDetails(true);
  }

  async function saveShopDetails(shopId: string) {
    if (!token || !shopProfileDraft) return;
    setError("");
    setNotice("");
    setSavingShopDetails(true);
    try {
      const result = await updatePartnerShopDetails(token, shopId, shopProfileDraft);
      let refreshedShop = result.shop;
      let refreshFailed = false;
      try {
        const refreshed = await getMyShops(token);
        refreshedShop = refreshed.shops.find((item) => item.id === shopId) ?? result.shop;
        setShops(refreshed.shops);
      } catch {
        refreshFailed = true;
        setShops((current) => current.map((item) => item.id === shopId ? refreshedShop : item));
      }
      setEditingShopDetails(false);
      setShopProfileDraft(null);
      setNotice(refreshFailed
        ? "Shop details saved, but the refreshed shop data could not be loaded."
        : "Shop details updated.");
    } catch (reason) {
      setError(getUserFacingError(reason, "Could not save your shop details. Please try again."));
    } finally {
      setSavingShopDetails(false);
    }
  }

  async function getShopSubmissionKey(account: PartnerAccountProfile): Promise<string> {
    const storageKey = shopSubmissionStorageKey(account.id);
    if (shopSubmissionKey) {
      await setSession(storageKey, shopSubmissionKey);
      return shopSubmissionKey;
    }
    const key = await loadShopSubmissionKey(account.id);
    setShopSubmissionKey(key);
    return key;
  }

  function startNewShopApplication() {
    const nextSubmissionKey = createShopSubmissionKey();
    setShopSubmissionKey(nextSubmissionKey);
    if (partnerAccount) {
      void setSession(shopSubmissionStorageKey(partnerAccount.id), nextSubmissionKey);
    }
    setError("");
    setNotice("");
    setShop({ ...createEmptyShop(), phone: partnerAccount?.phone ?? phone });
    setShopPhotos([]);
    setTermsAccepted(false);
    setMode("application");
  }

  async function submitAccount() {
    setError("");
    setNotice("");
    const normalizedPhone = normalizeIndianPhone(phone);
    if (firstName.trim().length < 2 || lastName.trim().length < 2) {
      setError("Enter your first and last name.");
      return;
    }
    if (!/^[6-9]\d{9}$/.test(normalizedPhone)) {
      setError("Enter a valid 10-digit Indian mobile number.");
      return;
    }
    setLoading(true);
    try {
      const result = await signUpPartner({ firstName, lastName, phone: normalizedPhone, email, password });
      setEmail(result.email);
      setNotice(`We sent a confirmation link to ${result.email}. Verify your email, then log in.`);
      setMode("login");
    } catch (reason) {
      setError(getUserFacingError(reason, "Could not sign in. Please try again."));
    } finally {
      setLoading(false);
    }
  }

  async function googleLogin() {
    setError("");
    setNotice("");
    setGoogleLoading(true);
    try {
      await setSession(GOOGLE_INTENDED_ROLE_KEY, "partner");
      const result = await beginGoogleSignIn();
      if (result === "cancelled") {
        await deleteSession(GOOGLE_INTENDED_ROLE_KEY);
        setNotice("Google Sign-In was cancelled.");
      }
    } catch (reason) {
      await deleteSession(GOOGLE_INTENDED_ROLE_KEY);
      setError(getUserFacingError(reason, "Could not complete Google Sign-In. Please try again."));
    } finally {
      setGoogleLoading(false);
    }
  }

  async function submitApplication() {
    setError("");
    setNotice("");
    if (!googleRegistration && (!token || !partnerAccount)) {
      setError("Could not load your Partner account. Retry loading your account before submitting.");
      return;
    }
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
      if (googleRegistration) {
        const supabase = getSupabaseClient();
        if (!supabase) {
          throw new Error("Supabase Auth is not configured in this app build.");
        }
        const { data: sessionData, error: sessionError } = await supabase.auth.getSession();
        const authSession = sessionData.session;
        if (sessionError || !authSession || authSession.user.email?.toLowerCase() !== googleRegistration.email.toLowerCase()) {
          throw new Error("Your Google session is unavailable. Sign in again to submit this application.");
        }

        const submissionOwnerKey = `auth-${authSession.user.id}`;
        const submissionKey = await loadShopSubmissionKey(submissionOwnerKey);
        const result = await submitGoogleShopApplication(authSession.access_token, {
          ...shop,
          submissionKey,
          termsAccepted: true,
          termsVersion: PARTNER_TERMS_VERSION,
        });
        const { account } = await getPartnerAccount(result.token);
        await verifyPartnerSupabaseSession(account);

        let photoUrls = result.shop.photoUrls;
        let photoPaths = result.shop.photoPaths;
        const photosToUpload = shopPhotos.slice(photoPaths.length);
        if (photosToUpload.length > 0) {
          try {
            const uploaded = await uploadPartnerShopPhotos(
              result.token,
              account,
              result.shop.id,
              photosToUpload,
              photoPaths,
              (uploaded, total) => setNotice(`Uploading shop photo ${uploaded} of ${total}...`),
            );
            photoUrls = uploaded.photoUrls;
            photoPaths = uploaded.photoPaths;
          } catch (reason) {
            try {
              await deleteIncompletePartnerShop(result.token, result.shop.id);
            } catch (cleanupReason) {
              throw new Error(
                `${getUserFacingError(reason, "Shop photo upload failed.")} ` +
                `The incomplete shop could not be cleaned up: ${getUserFacingError(cleanupReason, "Contact support.")}`,
              );
            }
            throw reason;
          }
        }

        const completedShop = {
          ...result.shop,
          photoUrl: photoUrls[0] ?? result.shop.photoUrl,
          photoUrls,
          photoPaths,
        };
        await setSession(sessionKey, result.token);
        await deleteSession(shopSubmissionStorageKey(submissionOwnerKey));
        setLocalToken(result.token);
        onPartnerTokenChange?.(result.token);
        setPartnerAccount(account);
        setPartnerName([account.firstName, account.secondName, account.lastName].filter(Boolean).join(" "));
        setPhone(account.phone);
        setShops((current) => [completedShop, ...current.filter((item) => item.id !== completedShop.id)]);
        setShopSubmissionKey("");
        setShopPhotos([]);
        setMode(account.isVerified ? "dashboard" : "pending");
        setNotice(account.isVerified
          ? "Shop application submitted. It will appear to customers after shop approval."
          : "Your shop application was submitted successfully and is awaiting review.");
        if (!account.isVerified) {
          await onRegistrationSubmitted?.();
        }
        return;
      }

      if (!partnerAccount || !token) {
        throw new Error("Could not load your Partner account. Retry loading your account before submitting.");
      }
      const submissionKey = await getShopSubmissionKey(partnerAccount);
      const result = await submitShopApplication(token, {
        ...shop,
        phone: partnerAccount.phone,
        submissionKey,
        termsAccepted: true,
        termsVersion: PARTNER_TERMS_VERSION,
      });
      let photoUrls: string[] = [];
      let photoPaths: string[] = [];
      if (shopPhotos.length > 0) {
        try {
          const uploaded = await uploadPartnerShopPhotos(
            token,
            partnerAccount,
            result.shop.id,
            shopPhotos,
            [],
            (uploaded, total) => setNotice(`Uploading shop photo ${uploaded} of ${total}...`),
          );
          photoUrls = uploaded.photoUrls;
          photoPaths = uploaded.photoPaths;
        } catch (reason) {
          try {
            await deleteIncompletePartnerShop(token, result.shop.id);
          } catch (cleanupReason) {
            throw new Error(
              `${getUserFacingError(reason, "Shop photo upload failed.")} ` +
              `The incomplete shop could not be cleaned up: ${getUserFacingError(cleanupReason, "Contact support.")}`,
            );
          }
          throw reason;
        }
      }
      if (!partnerAccount.isVerified) {
        await deleteSession(sessionKey);
        await deleteSession(shopSubmissionStorageKey(partnerAccount.id));
        setShopSubmissionKey("");
        await getSupabaseClient()?.auth.signOut();
        setLocalToken("");
        onPartnerTokenChange?.("");
        await onRegistrationSubmitted?.();
        return;
      }
      await deleteSession(shopSubmissionStorageKey(partnerAccount.id));
      setShopSubmissionKey("");
      setShops((current) => [{
        ...result.shop,
        photoUrl: photoUrls[0] ?? result.shop.photoUrl,
        photoUrls,
        photoPaths,
      }, ...current]);
      setMode("dashboard");
      setShop(createEmptyShop());
      setShopPhotos([]);
      setTermsAccepted(false);
      setNotice("Application sent. Your shop will appear to customers after verification.");
    } catch (reason) {
      setError(getUserFacingError(reason, "Could not submit the shop application. Please try again."));
    } finally {
      setLoading(false);
    }
  }

  function localDateInput(date: Date): string {
    const offset = date.getTimezoneOffset();
    return new Date(date.getTime() - offset * 60000).toISOString().slice(0, 10);
  }

  function presetDates(preset: string): { dateFrom: string; dateTo: string } {
    const now = new Date();
    const today = localDateInput(now);
    if (preset === "today") return { dateFrom: today, dateTo: today };
    if (preset === "yesterday") {
      const yesterday = new Date(now);
      yesterday.setDate(yesterday.getDate() - 1);
      const value = localDateInput(yesterday);
      return { dateFrom: value, dateTo: value };
    }
    const days = preset === "7" ? 7 : 30;
    const start = new Date(now);
    start.setDate(start.getDate() - (days - 1));
    return { dateFrom: localDateInput(start), dateTo: today };
  }

  async function loadVisitHistory(
    shopId = historyShopId,
    status = historyStatus,
    search = historySearch,
    preset = historyDatePreset,
  ) {
    setLoading(true);
    setError("");
    try {
      const range = preset === "custom"
        ? { dateFrom: historyDateFrom, dateTo: historyDateTo }
        : presetDates(preset);
      const result = await getPartnerVisitHistory(token, {
        shopId: shopId || undefined,
        status,
        search,
        dateFrom: range.dateFrom || undefined,
        dateTo: range.dateTo || undefined,
      });
      setHistory(result);
    } catch (reason) {
      setError(getUserFacingError(reason, "Could not load visit history. Please try again."));
    } finally {
      setLoading(false);
    }
  }

  async function changeHistoryStatus(
    bookingId: string,
    status: "checked_in" | "completed" | "no_show",
  ) {
    setError("");
    setUpdatingBookingId(bookingId);
    try {
      await updatePartnerBooking(token, bookingId, status);
      await loadVisitHistory();
    } catch (reason) {
      setError(getUserFacingError(reason, "Could not update this appointment. Please try again."));
    } finally {
      setUpdatingBookingId("");
    }
  }

  function openAnalytics() {
    setError("");
    setNotice("");
    setMode("analytics");
  }

  async function openHistory() {
    setMode("history");
    await loadVisitHistory(historyShopId, "all", "");
  }

  async function openShopManagement(shopId: string) {
    setLoading(true);
    setError("");
    try {
      const result = await getPartnerBookings(token, shopId);
      setBookings(result.bookings);
      setBookingShopId(shopId);
      setSelectedShopId(shopId);
      setMode("shop_management");
    } catch (reason) {
      setError(getUserFacingError(reason, "Could not open shop management. Please try again."));
    } finally {
      setLoading(false);
    }
  }

  async function changeBookingStatus(
    bookingId: string,
    status: "cancelled" | "completed" | "checked_in" | "no_show" | "approved" | "declined",
  ) {
    setError("");
    setUpdatingBookingId(bookingId);
    try {
      await updatePartnerBooking(token, bookingId, status);
      const result = await getPartnerBookings(token, bookingShopId);
      setBookings(result.bookings);
    } catch (reason) {
      setError(getUserFacingError(reason, "Could not update this booking. Please try again."));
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
      setError(getUserFacingError(reason, "Could not record this payment. Please try again."));
    } finally {
      setUpdatingBookingId("");
    }
  }

  async function signOut() {
    await deleteSession(sessionKey);
    setLocalToken("");
    onPartnerTokenChange?.("");
    setShops([]);
    setMode("login");
    setNotice("");
    setError("");
    setTermsAccepted(false);
    setPartnerName("");
    onLogout?.();
  }

  async function addShopPhotos(target: PartnerShop) {
    setError("");
    setNotice("");
    if (!partnerAccount) {
      setError("Could not load your Partner account. Please log in again.");
      return;
    }
    setLoading(true);
    try {
      const selected = await pickShopPhotoAssets(target.photoPaths.length);
      if (selected.length === 0) return;
      const saved = await uploadPartnerShopPhotos(
        token,
        partnerAccount,
        target.id,
        selected,
        target.photoPaths,
        (uploaded, total) => setNotice(`Uploading shop photo ${uploaded} of ${total}...`),
      );
      setShops((current) => current.map((item) =>
        item.id === target.id
          ? {
              ...item,
              photoPaths: saved.photoPaths,
              photoUrls: saved.photoUrls,
              photoUrl: saved.photoUrls[0] ?? null,
            }
          : item,
      ));
      setNotice("Shop photos updated.");
    } catch (reason) {
      setError(getUserFacingError(reason, "Could not upload shop photos. Please try again."));
    } finally {
      setLoading(false);
    }
  }

  async function removeShopPhoto(target: PartnerShop, path: string) {
    setError("");
    setNotice("");
    setLoading(true);
    try {
      const saved = await updatePartnerShopPhotos(
        token,
        target.id,
        target.photoPaths.filter((photoPath) => photoPath !== path),
      );
      setShops((current) => current.map((item) =>
        item.id === target.id
          ? {
              ...item,
              photoPaths: saved.photoPaths,
              photoUrls: saved.photoUrls,
              photoUrl: saved.photoUrls[0] ?? null,
            }
          : item,
      ));
      setNotice("Shop photo removed.");
    } catch (reason) {
      setError(getUserFacingError(reason, "Could not remove this shop photo. Please try again."));
    } finally {
      setLoading(false);
    }
  }

  const inputStyle = [styles.input];
  const dashboardActions = [
    {
      title: "Visit history",
      description: "Track customer arrivals and visits",
      icon: "history" as const,
      onPress: () => void openHistory(),
    },
    {
      title: "Business analytics",
      description: "Explore revenue and performance",
      icon: "chart-box-outline" as const,
      onPress: openAnalytics,
    },
    {
      title: "Add a shop",
      description: "Create another shop application",
      icon: "plus-circle-outline" as const,
      onPress: startNewShopApplication,
    },
    {
      title: "Manage shops",
      description: "View and update your locations",
      icon: "storefront-outline" as const,
      onPress: () => setMode("shops"),
    },
  ];

  if (showPasswordScreen) {
    return (
      <PasswordUpdateScreen
        mode="account"
        onBack={() => setShowPasswordScreen(false)}
        onComplete={() => {
          setShowPasswordScreen(false);
          setNotice("Your password has been updated.");
        }}
      />
    );
  }

  return (
    <SafeAreaView style={styles.safe}>
      <View style={styles.content}>
        <Pressable onPress={onBack} style={styles.back}>
          <MaterialCommunityIcons name="arrow-left" size={18} color={colors.accent} />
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
                : mode === "pending"
                  ? "Partner account under review"
                : mode === "dashboard"
                  ? (partnerName ? `Welcome, ${partnerName}` : "Partner Dashboard")
                : mode === "bookings"
                  ? "Shop bookings"
                  : mode === "history"
                    ? "Customer Visit History"
                  : mode === "analytics"
                    ? "Business Analytics"
                  : "Your shop applications"}
        </Text>
        <Text style={styles.subtitle}>
          {mode === "login" || mode === "signup"
            ? "Manage your salon and reach customers in your area."
            : mode === "application"
              ? "Shop details are reviewed before they appear in customer search."
              : mode === "pending"
                ? "Your application is with the GroomX admin team."
              : mode === "dashboard"
                ? "Manage your shops, appointments, history, and business performance."
              : mode === "shop_management"
                ? "View this shop's bookings and illustrative customer reviews."
              : mode === "bookings"
                ? "Customers pay the 30% platform fee first. Approve chair availability within 3 minutes."
                : mode === "history"
                  ? "Review appointments and manage customer arrivals for your own shops."
                : mode === "analytics"
                  ? "Understand revenue, customer footfall, peak hours, and appointment performance."
                : "Verified shops are visible to customers in the GroomX app."}
        </Text>

        {mode === "signup" ? (
          <ScrollView contentContainerStyle={styles.form} keyboardShouldPersistTaps="handled">
            <TextInput value={firstName} onChangeText={setFirstName} placeholder="First name" autoCapitalize="words" style={inputStyle} />
            <TextInput value={lastName} onChangeText={setLastName} placeholder="Last name" autoCapitalize="words" style={inputStyle} />
            <TextInput value={phone} onChangeText={setPhone} placeholder="Mobile number" keyboardType="phone-pad" style={inputStyle} />
            <TextInput
              value={email}
              onChangeText={googleRegistration ? undefined : setEmail}
              placeholder="Email"
              keyboardType="email-address"
              autoCapitalize="none"
              editable={!googleRegistration}
              style={inputStyle}
            />
            {!googleRegistration ? (
              <TextInput value={password} onChangeText={setPassword} placeholder="Password" secureTextEntry style={inputStyle} />
            ) : null}
            {error ? <Text style={styles.error}>{error}</Text> : null}
            <ActionButton
              title={loading ? "Please wait..." : googleRegistration ? "Continue" : "Create account"}
              disabled={loading}
              onPress={() => void submitAccount()}
            />
            {!googleRegistration ? (
              <>
                <ActionButton
                  title={googleLoading ? "Connecting..." : "Continue with Google"}
                  disabled={loading || googleLoading}
                  onPress={() => void googleLogin()}
                />
                <Pressable onPress={onRequestLogin}>
                  <Text style={styles.link}>Already a partner? Log in</Text>
                </Pressable>
              </>
            ) : null}
          </ScrollView>
        ) : null}
        {mode === "login" && restoring ? <ActivityIndicator color={colors.accent} /> : null}
        {mode === "login" && !restoring ? (
          <View style={styles.form}>
            {error ? <Text style={styles.error}>{error}</Text> : null}
            {notice ? <Text style={styles.notice}>{notice}</Text> : null}
            <ActionButton
              title="Continue to log in"
              onPress={onRequestLogin}
            />
            <ActionButton
              title={googleLoading ? "Connecting..." : "Continue with Google"}
              disabled={loading || googleLoading}
              onPress={() => void googleLogin()}
            />
            <Pressable onPress={() => setMode("signup")}>
              <Text style={styles.link}>New partner? Create an account</Text>
            </Pressable>
          </View>
        ) : null}

        {mode === "pending" ? (
          <View style={styles.form}>
            {error ? <Text style={styles.error}>{error}</Text> : null}
            {notice ? <Text style={styles.notice}>{notice}</Text> : null}
            <Text style={styles.pendingMessage}>{PARTNER_PENDING_ERROR}</Text>
            <ActionButton
              title={loading ? "Refreshing..." : "Refresh approval status"}
              disabled={loading || !token}
              onPress={() => void refreshPendingAccount()}
            />
            <ActionButton title="Return to GroomX" onPress={onBack} />
            <ActionButton title="Sign out" onPress={() => void signOut()} />
          </View>
        ) : null}

        {mode === "application" ? (
          <View style={styles.flex}>
            {error ? <Text style={styles.error}>{error}</Text> : null}
            {!partnerAccount && !googleRegistration ? (
              <ActionButton
                title={loading ? "Loading account..." : "Retry loading Partner account"}
                disabled={loading || !token}
                onPress={() => void retryLoadPartnerAccount()}
              />
            ) : null}
            <ShopApplicationForm
              shop={shop}
              loading={loading}
              error=""
              notice={notice}
              termsAccepted={termsAccepted}
              onChange={setShop}
              onTermsAcceptedChange={setTermsAccepted}
              photos={shopPhotos}
              onPhotosChange={setShopPhotos}
              onSubmit={() => void submitApplication()}
            />
          </View>
        ) : null}

        {mode === "dashboard" ? (
          <ScrollView contentContainerStyle={[styles.form, styles.dashboardContent]}>
            {error ? <Text style={styles.error}>{error}</Text> : null}
            <View style={styles.dashboardHero}>
              <View style={styles.dashboardHeroIcon}>
                <MaterialCommunityIcons name="view-dashboard-outline" size={26} color={colors.accentText} />
              </View>
              <View style={styles.dashboardHeroCopy}>
                <Text style={styles.dashboardEyebrow}>BUSINESS OVERVIEW</Text>
                <Text style={styles.dashboardHeroTitle}>Your partner hub</Text>
                <Text style={styles.dashboardHeroText}>Everything you need to manage your shops, visits, and growth.</Text>
              </View>
            </View>

            <Text style={styles.dashboardSectionTitle}>Partner Account Details</Text>
            {notice ? <Text style={styles.notice}>{notice}</Text> : null}
            {editingPartnerProfile ? (
              <View style={styles.profileEditForm}>
                <TextInput
                  accessibilityLabel="First name"
                  autoCapitalize="words"
                  editable={!savingPartnerProfile}
                  onChangeText={(firstName) => setPartnerProfileDraft((current) => ({ ...current, firstName }))}
                  placeholder="First name"
                  placeholderTextColor={colors.muted}
                  style={inputStyle}
                  value={partnerProfileDraft.firstName}
                />
                <TextInput
                  accessibilityLabel="Second name"
                  autoCapitalize="words"
                  editable={!savingPartnerProfile}
                  onChangeText={(secondName) => setPartnerProfileDraft((current) => ({ ...current, secondName }))}
                  placeholder="Second name (optional)"
                  placeholderTextColor={colors.muted}
                  style={inputStyle}
                  value={partnerProfileDraft.secondName}
                />
                <TextInput
                  accessibilityLabel="Last name"
                  autoCapitalize="words"
                  editable={!savingPartnerProfile}
                  onChangeText={(lastName) => setPartnerProfileDraft((current) => ({ ...current, lastName }))}
                  placeholder="Last name"
                  placeholderTextColor={colors.muted}
                  style={inputStyle}
                  value={partnerProfileDraft.lastName}
                />
                <Text style={styles.shopAddress}>
                  Email and phone changes require verification and aren&apos;t available here yet.
                </Text>
                <ActionButton
                  title={savingPartnerProfile ? "Saving..." : "Save profile"}
                  disabled={savingPartnerProfile}
                  onPress={() => void savePartnerProfile()}
                />
                <ActionButton
                  title="Cancel"
                  disabled={savingPartnerProfile}
                  onPress={() => setEditingPartnerProfile(false)}
                />
              </View>
            ) : (
              <>
                <View style={styles.accountDetailGrid}>
                  {[
                    { label: "Full Name", value: partnerAccount ? [partnerAccount.firstName, partnerAccount.secondName, partnerAccount.lastName].filter(Boolean).join(" ") : "Loading..." },
                    { label: "First Name", value: partnerAccount?.firstName ?? "Loading..." },
                    { label: "Second Name", value: partnerAccount?.secondName || "Not provided" },
                    { label: "Last Name", value: partnerAccount?.lastName ?? "Loading..." },
                    { label: "Email Address", value: partnerAccount?.email ?? "Loading..." },
                    { label: "Phone Number", value: partnerAccount?.phone ?? "Loading..." },
                    { label: "Account Verification Status", value: partnerAccount ? partnerAccount.isVerified ? "Verified" : "Not verified" : "Loading..." },
                    { label: "Member Since", value: partnerAccount ? formatMemberSince(partnerAccount.createdAt) : "Loading..." },
                  ].map((item) => (
                    <View key={item.label} style={styles.accountDetailCard}>
                      <Text style={styles.accountDetailLabel}>{item.label}</Text>
                      <Text style={styles.accountDetailValue}>{item.value}</Text>
                    </View>
                  ))}
                </View>
                <ActionButton
                  title="Edit partner profile"
                  disabled={!partnerAccount}
                  onPress={startEditingPartnerProfile}
                />
                <ActionButton
                  title="Set or change password"
                  disabled={!partnerAccount}
                  onPress={() => {
                    setNotice("");
                    setShowPasswordScreen(true);
                  }}
                />
              </>
            )}

            <Text style={styles.dashboardSectionTitle}>Manage your business</Text>
            <ActionButton
              title={`Notifications${notifications.some((item) => !item.isRead) ? ` (${notifications.filter((item) => !item.isRead).length} new)` : ""}`}
              onPress={() => void togglePartnerNotifications()}
            />
            {notificationsOpen ? (
              <View style={styles.shopCard}>
                {notificationsError ? <Text style={styles.error}>{notificationsError}</Text> : null}
                {notifications.length === 0 ? (
                  <Text style={styles.shopAddress}>No notifications yet.</Text>
                ) : notifications.slice(0, 25).map((item) => (
                  <Pressable
                    key={item.id}
                    accessibilityRole="button"
                    onPress={() => void openPartnerNotification(item)}
                    style={styles.dashboardTile}
                  >
                    <Text style={styles.shopName}>{item.title}</Text>
                    <Text style={styles.shopAddress}>{item.message}</Text>
                    {!item.isRead ? <Text style={styles.status}>New</Text> : null}
                  </Pressable>
                ))}
              </View>
            ) : null}
            <View style={styles.dashboardGrid}>
              {dashboardActions.map((action) => (
                <Pressable
                  key={action.title}
                  accessibilityRole="button"
                  accessibilityLabel={action.title}
                  onPress={action.onPress}
                  style={({ pressed }) => [styles.dashboardTile, pressed && styles.dashboardTilePressed]}
                >
                  <View style={styles.dashboardTileTop}>
                    <View style={styles.dashboardTileIcon}>
                      <MaterialCommunityIcons name={action.icon} size={22} color={colors.accent} />
                    </View>
                    <MaterialCommunityIcons name="arrow-top-right" size={18} color={colors.muted} />
                  </View>
                  <View style={styles.dashboardTileCopy}>
                    <Text style={styles.dashboardTileTitle}>{action.title}</Text>
                    <Text style={styles.dashboardTileDescription}>{action.description}</Text>
                  </View>
                </Pressable>
              ))}
            </View>

            <Text style={styles.dashboardSectionTitle}>Shop status</Text>
            <View style={styles.dashboardSummaryGrid}>
              {[
                { label: "Total shops", value: shops.length, icon: "store-outline" as const },
                { label: "Verified", value: shops.filter((item) => item.verificationStatus === "verified").length, icon: "check-circle-outline" as const },
                { label: "In review", value: shops.filter((item) => item.verificationStatus === "pending").length, icon: "clock-outline" as const },
                { label: "Needs updates", value: shops.filter((item) => item.verificationStatus === "rejected").length, icon: "alert-circle-outline" as const },
              ].map((item) => (
                <View key={item.label} style={styles.dashboardSummaryCard}>
                  <View style={styles.dashboardSummaryIcon}>
                    <MaterialCommunityIcons name={item.icon} size={18} color={colors.accent} />
                  </View>
                  <Text style={styles.dashboardSummaryValue}>{item.value}</Text>
                  <Text style={styles.dashboardSummaryLabel}>{item.label}</Text>
                </View>
              ))}
            </View>

            <Pressable onPress={() => void signOut()}>
              <Text style={styles.link}>Log out</Text>
            </Pressable>
          </ScrollView>
        ) : null}

        {mode === "shops" ? (
          <ScrollView contentContainerStyle={styles.form}>
            {notice ? <Text style={styles.notice}>{notice}</Text> : null}
            {error ? <Text style={styles.error}>{error}</Text> : null}
            <View style={styles.dashboardNav}>
              <Text style={styles.navLabel}>Existing Shops</Text>
            </View>
            {shops.map((item) => (
              <View key={item.id} style={styles.shopCard}>
                <Text style={styles.shopName}>{item.name}</Text>
                <Text style={styles.shopAddress}>{item.area}, {item.city}, {item.state}</Text>
                <Text style={styles.status}>Status: {item.verificationStatus}</Text>
                <Text style={styles.shopAddress}>
                  {item.services.length} services · {item.bookingCapacity} simultaneous appointments · {item.openingHours.filter((hours) => hours.open).length} open days
                </Text>
                <ShopPhotoPreview
                  uri={item.photoUrls[0] ?? item.photoUrl}
                  style={styles.shopCardPhoto}
                  backgroundColor={colors.surface}
                  iconColor={colors.muted}
                />
                <ActionButton
                  title="Manage shop"
                  onPress={() => void openShopManagement(item.id)}
                />
              </View>
            ))}
            <ActionButton
              title="Add another shop"
              onPress={startNewShopApplication}
            />
            <ActionButton title="Back to partner dashboard" onPress={() => setMode("dashboard")} />
            <Pressable onPress={() => void signOut()}>
              <Text style={styles.link}>Log out</Text>
            </Pressable>
          </ScrollView>
        ) : null}

        {mode === "shop_management" ? (
          (() => {
            const selectedShop = shops.find((shop) => shop.id === selectedShopId);
            if (!selectedShop) {
              return <Text style={styles.shopAddress}>This shop is not available for your account.</Text>;
            }
            const reviews = dummyReviewsForShop(selectedShop.id, selectedShop.name);
            const average = reviews.reduce((total, review) => total + review.rating, 0) / reviews.length;
            return (
              <ScrollView contentContainerStyle={styles.form}>
                {error ? <Text style={styles.error}>{error}</Text> : null}
                {notice ? <Text style={styles.notice}>{notice}</Text> : null}
                <View style={styles.shopCard}>
                  <Text style={styles.shopName}>{selectedShop.name}</Text>
                  {selectedShop.photoUrls.length > 0 ? (
                    <View style={styles.photoGrid}>
                      {selectedShop.photoUrls.map((photoUrl, index) => {
                        const photoPath = selectedShop.photoPaths[index];
                        return (
                          <View key={`${photoPath ?? photoUrl}-${index}`} style={styles.photoItem}>
                            <ShopPhotoPreview
                              uri={photoUrl}
                              style={styles.photoImage}
                              backgroundColor={colors.surface}
                              iconColor={colors.muted}
                            />
                            {photoPath ? (
                              <Pressable
                                accessibilityRole="button"
                                disabled={loading}
                                onPress={() => void removeShopPhoto(selectedShop, photoPath)}
                              >
                                <Text style={styles.removePhotoLink}>Remove photo</Text>
                              </Pressable>
                            ) : null}
                          </View>
                        );
                      })}
                    </View>
                  ) : null}
                  {selectedShop.photoUrls.length === 0 ? (
                    <ShopPhotoPreview
                      uri={selectedShop.photoUrl}
                      style={styles.photoImage}
                      backgroundColor={colors.surface}
                      iconColor={colors.muted}
                    />
                  ) : null}
                  <ActionButton
                    title={loading ? "Updating photos..." : `Add photos (${selectedShop.photoPaths.length}/4)`}
                    disabled={loading || selectedShop.photoPaths.length >= 4}
                    onPress={() => void addShopPhotos(selectedShop)}
                  />
                  {editingShopDetails && shopProfileDraft ? (
                    <View style={styles.profileEditForm}>
                      <TextInput
                        accessibilityLabel="Shop name"
                        editable={!savingShopDetails}
                        onChangeText={(name) => setShopProfileDraft((current) => current ? { ...current, name } : current)}
                        placeholder="Shop name"
                        placeholderTextColor={colors.muted}
                        style={inputStyle}
                        value={shopProfileDraft.name}
                      />
                      <TextInput
                        accessibilityLabel="Shop description"
                        editable={!savingShopDetails}
                        multiline
                        onChangeText={(description) => setShopProfileDraft((current) => current ? { ...current, description } : current)}
                        placeholder="Shop description"
                        placeholderTextColor={colors.muted}
                        style={[inputStyle, styles.descriptionInput]}
                        value={shopProfileDraft.description}
                      />
                      <TextInput
                        accessibilityLabel="Shop contact phone"
                        editable={!savingShopDetails}
                        keyboardType="phone-pad"
                        onChangeText={(phone) => setShopProfileDraft((current) => current ? { ...current, phone } : current)}
                        placeholder="Shop contact phone"
                        placeholderTextColor={colors.muted}
                        style={inputStyle}
                        value={shopProfileDraft.phone}
                      />
                      <TextInput
                        accessibilityLabel="Street address"
                        editable={!savingShopDetails}
                        onChangeText={(address) => setShopProfileDraft((current) => current ? { ...current, address } : current)}
                        placeholder="Street address"
                        placeholderTextColor={colors.muted}
                        style={inputStyle}
                        value={shopProfileDraft.address}
                      />
                      <TextInput
                        accessibilityLabel="Area"
                        editable={!savingShopDetails}
                        onChangeText={(area) => setShopProfileDraft((current) => current ? { ...current, area } : current)}
                        placeholder="Area"
                        placeholderTextColor={colors.muted}
                        style={inputStyle}
                        value={shopProfileDraft.area}
                      />
                      <TextInput
                        accessibilityLabel="City"
                        editable={!savingShopDetails}
                        onChangeText={(city) => setShopProfileDraft((current) => current ? { ...current, city } : current)}
                        placeholder="City"
                        placeholderTextColor={colors.muted}
                        style={inputStyle}
                        value={shopProfileDraft.city}
                      />
                      <TextInput
                        accessibilityLabel="State"
                        editable={!savingShopDetails}
                        onChangeText={(state) => setShopProfileDraft((current) => current ? { ...current, state } : current)}
                        placeholder="State"
                        placeholderTextColor={colors.muted}
                        style={inputStyle}
                        value={shopProfileDraft.state}
                      />
                      <TextInput
                        accessibilityLabel="Postal code"
                        editable={!savingShopDetails}
                        keyboardType="number-pad"
                        onChangeText={(postalCode) => setShopProfileDraft((current) => current ? { ...current, postalCode } : current)}
                        placeholder="6-digit PIN code"
                        placeholderTextColor={colors.muted}
                        style={inputStyle}
                        value={shopProfileDraft.postalCode}
                      />
                        <Text style={styles.profileSectionTitle}>Opening hours</Text>
                        {shopProfileDraft.openingHours.map((hours, index) => (
                          <View key={hours.day} style={styles.profileEditForm}>
                            <Pressable
                              accessibilityRole="switch"
                              accessibilityState={{ checked: hours.open }}
                              onPress={() => setShopProfileDraft((current) => {
                                if (!current) return current;
                                const openingHours = current.openingHours.map((item, itemIndex) =>
                                  itemIndex === index
                                    ? {
                                        ...item,
                                        open: !item.open,
                                        opensAt: item.open ? null : (item.opensAt ?? "09:00"),
                                        closesAt: item.open ? null : (item.closesAt ?? "18:00"),
                                      }
                                    : item,
                                );
                                return { ...current, openingHours };
                              })}
                              style={styles.profileAction}
                            >
                              <Text style={styles.profileActionText}>
                                {hours.day}: {hours.open ? "Open" : "Closed"}
                              </Text>
                            </Pressable>
                            {hours.open ? (
                              <View style={styles.profileEditForm}>
                                <TextInput
                                  accessibilityLabel={`${hours.day} opening time`}
                                  editable={!savingShopDetails}
                                  onChangeText={(opensAt) => setShopProfileDraft((current) => {
                                    if (!current) return current;
                                    const openingHours = current.openingHours.map((item, itemIndex) =>
                                      itemIndex === index ? { ...item, opensAt } : item,
                                    );
                                    return { ...current, openingHours };
                                  })}
                                  placeholder="09:00"
                                  placeholderTextColor={colors.muted}
                                  style={inputStyle}
                                  value={hours.opensAt ?? "09:00"}
                                />
                                <TextInput
                                  accessibilityLabel={`${hours.day} closing time`}
                                  editable={!savingShopDetails}
                                  onChangeText={(closesAt) => setShopProfileDraft((current) => {
                                    if (!current) return current;
                                    const openingHours = current.openingHours.map((item, itemIndex) =>
                                      itemIndex === index ? { ...item, closesAt } : item,
                                    );
                                    return { ...current, openingHours };
                                  })}
                                  placeholder="18:00"
                                  placeholderTextColor={colors.muted}
                                  style={inputStyle}
                                  value={hours.closesAt ?? "18:00"}
                                />
                              </View>
                            ) : null}
                          </View>
                        ))}
                      <Text style={styles.shopAddress}>
                          Category, pricing, services, chair capacity, and map location are not changed here.
                      </Text>
                      <ActionButton
                        title={savingShopDetails ? "Saving..." : "Save shop details"}
                        disabled={savingShopDetails}
                        onPress={() => void saveShopDetails(selectedShop.id)}
                      />
                      <ActionButton
                        title="Cancel"
                        disabled={savingShopDetails}
                        onPress={() => {
                          setEditingShopDetails(false);
                          setShopProfileDraft(null);
                        }}
                      />
                    </View>
                  ) : (
                    <>
                      <Text style={styles.shopAddress}>{selectedShop.description}</Text>
                      <Text style={styles.shopAddress}>
                        {selectedShop.address}, {selectedShop.area}, {selectedShop.city}, {selectedShop.state} {selectedShop.postalCode}
                      </Text>
                      <ActionButton
                        title="Edit shop details"
                        onPress={() => startEditingShopDetails(selectedShop)}
                      />
                    </>
                  )}
                  <ActionButton title="View bookings" onPress={() => void openBookings(selectedShop.id)} />
                </View>

                <View style={styles.dashboardNav}>
                  <Text style={styles.navLabel}>Customer Reviews</Text>
                  <Text style={styles.shopAddress}>{average.toFixed(1)} stars · {reviews.length} illustrative reviews</Text>
                  <Text style={styles.notice}>Dummy data only. Real customer review submission is not enabled.</Text>
                </View>
                {reviews.map((review) => (
                  <View key={review.id} style={styles.shopCard}>
                    <Text style={styles.shopName}>{review.customerName} · {review.rating}/5</Text>
                    <Text style={styles.shopAddress}>{review.comment}</Text>
                    <Text style={styles.shopAddress}>{review.date}</Text>
                  </View>
                ))}
                <ActionButton title="Back to existing shops" onPress={() => setMode("shops")} />
              </ScrollView>
            );
          })()
        ) : null}

        {mode === "bookings" ? (
          <ScrollView contentContainerStyle={styles.form}>
            {error ? <Text style={styles.error}>{error}</Text> : null}
            {bookings.length === 0 ? (
              <Text style={styles.shopAddress}>No bookings for this shop yet.</Text>
            ) : null}
            {[...bookings].sort((a, b) =>
              Number(b.id === selectedNotificationBookingId) - Number(a.id === selectedNotificationBookingId),
            ).map((booking) => (
              <View key={booking.id} style={[
                styles.shopCard,
                booking.id === selectedNotificationBookingId
                  ? { borderWidth: 2, borderColor: colors.accent }
                  : null,
              ]}>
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
                      title={updatingBookingId === booking.id ? "Updating..." : "Mark checked-in"}
                      disabled={Boolean(updatingBookingId)}
                      onPress={() => void changeBookingStatus(booking.id, "checked_in")}
                    />
                    <ActionButton
                      title={updatingBookingId === booking.id ? "Updating..." : "Cancel booking"}
                      disabled={Boolean(updatingBookingId)}
                      onPress={() => void changeBookingStatus(booking.id, "cancelled")}
                    />
                    <ActionButton
                      title={updatingBookingId === booking.id ? "Updating..." : "Mark no-show"}
                      disabled={Boolean(updatingBookingId)}
                      onPress={() => void changeBookingStatus(booking.id, "no_show")}
                    />
                  </View>
                ) : null}
                {booking.status === "checked_in" ? (
                  <View style={styles.bookingActions}>
                    <ActionButton
                      title={updatingBookingId === booking.id ? "Updating..." : "Mark completed"}
                      disabled={Boolean(updatingBookingId)}
                      onPress={() => void changeBookingStatus(booking.id, "completed")}
                    />
                  </View>
                ) : null}
                {booking.paymentMethod === "pay_at_shop" &&
                booking.paymentStatus === "unpaid" &&
                (booking.status === "confirmed" || booking.status === "checked_in" || booking.status === "completed") ? (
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

        {mode === "analytics" ? (
          <PartnerAnalyticsPanel
            token={token}
            shops={shops}
            onBack={() => setMode("shops")}
          />
        ) : null}

        {mode === "history" ? (
          <ScrollView contentContainerStyle={styles.form}>
            {error ? <Text style={styles.error}>{error}</Text> : null}
            <TextInput
              value={historySearch}
              onChangeText={setHistorySearch}
              placeholder="Search customer name"
              style={styles.input}
              onSubmitEditing={() => void loadVisitHistory(historyShopId, historyStatus, historySearch)}
            />
            {shops.length > 1 ? (
              <View style={styles.filterRow}>
                <Pressable onPress={() => { setHistoryShopId(""); void loadVisitHistory("", historyStatus, historySearch); }} style={[styles.filterPill, !historyShopId && styles.filterPillActive]}>
                  <Text style={[styles.filterText, !historyShopId && styles.filterTextActive]}>All shops</Text>
                </Pressable>
                {shops.map((shop) => (
                  <Pressable
                    key={shop.id}
                    onPress={() => { setHistoryShopId(shop.id); void loadVisitHistory(shop.id, historyStatus, historySearch); }}
                    style={[styles.filterPill, historyShopId === shop.id && styles.filterPillActive]}
                  >
                    <Text style={[styles.filterText, historyShopId === shop.id && styles.filterTextActive]}>{shop.name}</Text>
                  </Pressable>
                ))}
              </View>
            ) : null}
            <View style={styles.filterRow}>
              {(["today", "yesterday", "7", "30", "custom"] as const).map((preset) => (
                <Pressable
                  key={preset}
                  onPress={() => {
                    setHistoryDatePreset(preset);
                    if (preset !== "custom") void loadVisitHistory(historyShopId, historyStatus, historySearch, preset);
                  }}
                  style={[styles.filterPill, historyDatePreset === preset && styles.filterPillActive]}
                >
                  <Text style={[styles.filterText, historyDatePreset === preset && styles.filterTextActive]}>
                    {preset === "today" ? "Today" : preset === "yesterday" ? "Yesterday" : preset === "7" ? "Last 7 days" : preset === "30" ? "Last 30 days" : "Custom"}
                  </Text>
                </Pressable>
              ))}
            </View>
            {historyDatePreset === "custom" ? (
              <View style={styles.filterRow}>
                <TextInput value={historyDateFrom} onChangeText={setHistoryDateFrom} placeholder="From YYYY-MM-DD" style={[styles.input, styles.dateInput]} />
                <TextInput value={historyDateTo} onChangeText={setHistoryDateTo} placeholder="To YYYY-MM-DD" style={[styles.input, styles.dateInput]} />
                <ActionButton title="Apply dates" onPress={() => void loadVisitHistory()} />
              </View>
            ) : null}
            <View style={styles.filterRow}>
              <Pressable onPress={() => setHistoryStatus("all")} style={[styles.filterPill, historyStatus === "all" && styles.filterPillActive]}><Text style={styles.filterText}>All status</Text></Pressable>
              {(["pending", "checked_in", "completed_on_time", "completed_late", "no_show", "cancelled"] as const).map((status) => (
                <Pressable
                  key={status}
                  onPress={() => {
                    setHistoryStatus(status);
                    void loadVisitHistory(historyShopId, status, historySearch);
                  }}
                  style={[styles.filterPill, historyStatus === status && styles.filterPillActive]}
                >
                  <Text style={styles.filterText}>{status.replaceAll("_", " ")}</Text>
                </Pressable>
              ))}
            </View>
            {history?.summary ? (
              <View style={styles.summaryGrid}>
                {[
                  ["Total", history.summary.total],
                  ["Completed", history.summary.completed],
                  ["On time", history.summary.onTime],
                  ["Late", history.summary.late],
                  ["No-shows", history.summary.noShows],
                  ["Cancelled", history.summary.cancelled],
                ].map(([label, value]) => (
                  <View key={String(label)} style={styles.summaryCard}>
                    <Text style={styles.summaryValue}>{value}</Text>
                    <Text style={styles.summaryLabel}>{label}</Text>
                  </View>
                ))}
              </View>
            ) : null}
            {history?.records.length === 0 ? <Text style={styles.shopAddress}>No appointment records match these filters.</Text> : null}
            {history?.records.map((record) => (
              <View key={record.id} style={styles.shopCard}>
                <Text style={styles.shopName}>{record.customerName}</Text>
                <Text style={styles.shopAddress}>{record.customerPhone}</Text>
                <Text style={styles.shopAddress}>Shop: {record.shopName}</Text>
                <Text style={styles.shopAddress}>Services: {record.services.map((service) => service.name).join(" + ")}</Text>
                <Text style={styles.shopAddress}>Customer category: Not collected · Barber/stylist: Not applicable</Text>
                <Text style={styles.shopAddress}>
                  Scheduled: {new Intl.DateTimeFormat("en-IN", { dateStyle: "medium", timeStyle: "short", timeZone: "Asia/Kolkata" }).format(new Date(record.scheduledAt))}
                </Text>
                <Text style={styles.shopAddress}>
                  Arrival: {record.actualArrivalAt
                    ? new Intl.DateTimeFormat("en-IN", { timeStyle: "short", timeZone: "Asia/Kolkata" }).format(new Date(record.actualArrivalAt))
                    : "No arrival"}
                </Text>
                <Text style={styles.shopAddress}>Arrival delay: {record.arrivalDelayMinutes ?? "—"} minutes</Text>
                <Text style={styles.status}>Status: {record.status.replaceAll("_", " ")}</Text>
                {record.status === "pending" ? (
                  <View style={styles.bookingActions}>
                    <ActionButton title="Mark checked-in" disabled={Boolean(updatingBookingId)} onPress={() => void changeHistoryStatus(record.id, "checked_in")} />
                    <ActionButton title="Mark no-show" disabled={Boolean(updatingBookingId)} onPress={() => void changeHistoryStatus(record.id, "no_show")} />
                  </View>
                ) : null}
                {record.status === "checked_in" ? (
                  <View style={styles.bookingActions}>
                    <ActionButton title="Mark completed" disabled={Boolean(updatingBookingId)} onPress={() => void changeHistoryStatus(record.id, "completed")} />
                  </View>
                ) : null}
              </View>
            ))}
            <ActionButton title="Back to partner dashboard" onPress={() => setMode("shops")} />
          </ScrollView>
        ) : null}

        {loading && mode !== "login" && mode !== "signup" ? (
          <ActivityIndicator color={colors.accent} />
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
  const { colors } = useTheme();
  const styles = useMemo(() => createPartnerStyles(colors), [colors]);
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

function createPartnerStyles(colors: AppColors) {
  return StyleSheet.create({
  safe: {
    flex: 1,
    backgroundColor: colors.background,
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
    color: colors.accent,
    fontSize: 16,
    fontWeight: "800",
    letterSpacing: 0.5,
    marginTop: 16,
  },
  back: {
    alignSelf: "flex-start",
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
  },
  heading: {
    color: colors.text,
    fontSize: 30,
    fontWeight: "800",
    marginTop: 12,
  },
  subtitle: {
    color: colors.muted,
    fontSize: 16,
    lineHeight: 23,
    marginBottom: 12,
  },
  form: {
    gap: 12,
    paddingBottom: 24,
  },
  profileEditForm: {
    gap: 10,
  },
  profileSectionTitle: {
    fontSize: 15,
    fontWeight: "800",
  },
  profileAction: {
    borderRadius: 10,
    paddingHorizontal: 12,
    paddingVertical: 10,
  },
  profileActionText: {
    fontSize: 14,
    fontWeight: "700",
  },
  input: {
    backgroundColor: colors.card,
    borderColor: colors.line,
    borderWidth: 1,
    borderRadius: 12,
    color: colors.text,
    fontSize: 16,
    minHeight: 50,
    paddingHorizontal: 14,
  },
  descriptionInput: {
    minHeight: 84,
    paddingTop: 12,
    textAlignVertical: "top",
  },
  button: {
    backgroundColor: colors.accent,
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
    color: colors.accentText,
    fontSize: 16,
    fontWeight: "700",
  },
  link: {
    color: colors.accent,
    fontSize: 15,
    fontWeight: "700",
    paddingVertical: 10,
    textAlign: "center",
  },
  notice: {
    color: colors.accent,
    fontSize: 14,
    lineHeight: 20,
  },
  bookingActions: {
    gap: 8,
  },
  error: {
    color: colors.mode === "dark" ? "#F28B82" : "#9B2C2C",
    fontSize: 14,
    lineHeight: 20,
  },
  pendingMessage: {
    color: colors.text,
    fontSize: 16,
    lineHeight: 24,
    backgroundColor: colors.card,
    borderColor: colors.line,
    borderWidth: 1,
    borderRadius: 14,
    padding: 18,
  },
  photoGrid: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 12,
    marginVertical: 8,
  },
  photoItem: {
    width: 130,
    gap: 4,
  },
  photoImage: {
    width: 130,
    height: 96,
    borderRadius: 10,
    backgroundColor: colors.surface,
    overflow: "hidden",
  },
  shopCardPhoto: {
    width: "100%",
    height: 152,
    borderRadius: 12,
    backgroundColor: colors.surface,
    marginVertical: 6,
    overflow: "hidden",
  },
  removePhotoLink: {
    color: colors.mode === "dark" ? "#F28B82" : "#9B2C2C",
    fontSize: 13,
    fontWeight: "700",
  },
  shopCard: {
    backgroundColor: colors.card,
    borderRadius: 14,
    padding: 16,
    gap: 5,
  },
  shopName: {
    color: colors.text,
    fontSize: 18,
    fontWeight: "800",
  },
  shopAddress: {
    color: colors.muted,
    fontSize: 14,
  },
  status: {
    color: colors.accent,
    fontSize: 14,
    fontWeight: "700",
    textTransform: "capitalize",
  },
  dashboardNav: {
    backgroundColor: colors.card,
    borderRadius: 14,
    padding: 12,
    gap: 8,
  },
  navLabel: {
    color: colors.text,
    fontSize: 14,
    fontWeight: "800",
  },
  filterRow: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 8,
  },
  filterPill: {
    borderColor: colors.line,
    borderWidth: 1,
    borderRadius: 999,
    paddingHorizontal: 12,
    paddingVertical: 9,
    backgroundColor: colors.card,
  },
  filterPillActive: {
    backgroundColor: colors.accent,
    borderColor: colors.accent,
  },
  filterText: {
    color: colors.text,
    fontSize: 13,
    textTransform: "capitalize",
  },
  filterTextActive: {
    color: colors.accentText,
  },
  dateInput: {
    flexGrow: 1,
    minWidth: 150,
  },
  summaryGrid: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 8,
  },
  summaryCard: {
    backgroundColor: colors.card,
    borderRadius: 12,
    padding: 12,
    minWidth: 145,
    flexGrow: 1,
  },
  summaryValue: {
    color: colors.accent,
    fontSize: 22,
    fontWeight: "800",
  },
  summaryLabel: {
    color: colors.muted,
    fontSize: 13,
  },
  dashboardContent: {
    gap: 16,
  },
  dashboardHero: {
    alignItems: "center",
    backgroundColor: colors.surface,
    borderColor: colors.line,
    borderWidth: 1,
    borderRadius: 18,
    flexDirection: "row",
    gap: 14,
    padding: 16,
  },
  dashboardHeroIcon: {
    alignItems: "center",
    backgroundColor: colors.accent,
    borderRadius: 16,
    height: 50,
    justifyContent: "center",
    width: 50,
  },
  dashboardHeroCopy: {
    flex: 1,
    gap: 3,
  },
  dashboardEyebrow: {
    color: colors.accent,
    fontSize: 10,
    fontWeight: "800",
    letterSpacing: 1,
  },
  dashboardHeroTitle: {
    color: colors.text,
    fontSize: 19,
    fontWeight: "800",
  },
  dashboardHeroText: {
    color: colors.muted,
    fontSize: 12,
    lineHeight: 17,
  },
  dashboardSectionTitle: {
    color: colors.text,
    fontSize: 17,
    fontWeight: "800",
    marginTop: 2,
  },
  accountDetailGrid: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 10,
  },
  accountDetailCard: {
    backgroundColor: colors.surface,
    borderRadius: 13,
    flexBasis: "45%",
    flexGrow: 1,
    gap: 6,
    minWidth: 0,
    padding: 13,
  },
  accountDetailLabel: {
    color: colors.muted,
    fontSize: 12,
  },
  accountDetailValue: {
    color: colors.text,
    fontSize: 14,
    fontWeight: "700",
  },
  dashboardGrid: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 10,
  },
  dashboardTile: {
    backgroundColor: colors.card,
    borderColor: colors.line,
    borderRadius: 16,
    borderWidth: 1,
    flexBasis: "45%",
    flexGrow: 1,
    justifyContent: "space-between",
    minHeight: 140,
    padding: 14,
  },
  dashboardTilePressed: {
    backgroundColor: colors.pressed,
  },
  dashboardTileTop: {
    alignItems: "center",
    flexDirection: "row",
    justifyContent: "space-between",
  },
  dashboardTileIcon: {
    alignItems: "center",
    backgroundColor: colors.surface,
    borderRadius: 13,
    height: 42,
    justifyContent: "center",
    width: 42,
  },
  dashboardTileCopy: {
    gap: 4,
    marginTop: 16,
  },
  dashboardTileTitle: {
    color: colors.text,
    fontSize: 14,
    fontWeight: "800",
  },
  dashboardTileDescription: {
    color: colors.muted,
    fontSize: 11,
    lineHeight: 15,
  },
  dashboardSummaryGrid: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 10,
  },
  dashboardSummaryCard: {
    alignItems: "flex-start",
    backgroundColor: colors.card,
    borderColor: colors.line,
    borderRadius: 14,
    borderWidth: 1,
    flexBasis: "45%",
    flexGrow: 1,
    minHeight: 108,
    padding: 12,
  },
  dashboardSummaryIcon: {
    alignItems: "center",
    backgroundColor: colors.surface,
    borderRadius: 10,
    height: 30,
    justifyContent: "center",
    marginBottom: 8,
    width: 30,
  },
  dashboardSummaryValue: {
    color: colors.text,
    fontSize: 21,
    fontWeight: "800",
  },
  dashboardSummaryLabel: {
    color: colors.muted,
    fontSize: 11,
    marginTop: 1,
  },
  });
}
