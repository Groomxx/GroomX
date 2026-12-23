import { useCallback, useEffect, useRef, useState } from "react";
import { StatusBar } from "expo-status-bar";
import { ActivityIndicator, AppState, BackHandler, Modal, Platform, Pressable, StyleSheet, Text, View } from "react-native";
import * as Linking from "expo-linking";
import * as Updates from "expo-updates";
import { SafeAreaProvider } from "react-native-safe-area-context";
import {
  shops,
  type Category,
  type Service,
  type ServiceAudience,
  type Shop,
} from "./customer/src/data/shops";
import { getVerifiedShops } from "./customer/src/data/marketplace";
import { getCustomerBookings, type TimeSlot } from "./customer/src/data/slots";
import { getCustomerAccountProfile, type SignedInCustomer } from "./customer/src/data/account";
import { getCustomerProfilePhotoUrl } from "./customer/src/data/profilePhoto";
import { ThemeProvider, useTheme } from "./customer/src/ui/theme";
import { AccountScreen } from "./customer/src/screens/AccountScreen";
import { AuthScreen } from "./customer/src/screens/AuthScreen";
import { PasswordUpdateScreen } from "./customer/src/screens/PasswordUpdateScreen";
import { GoogleAccountConflictScreen } from "./customer/src/screens/GoogleAccountConflictScreen";
import { GoogleRoleScreen } from "./customer/src/screens/GoogleRoleScreen";
import { AboutScreen } from "./customer/src/screens/AboutScreen";
import { DiscoverScreen } from "./customer/src/screens/DiscoverScreen";
import { HomeScreen } from "./customer/src/screens/HomeScreen";
import { ShopScreen } from "./customer/src/screens/ShopScreen";
import { SlotsScreen } from "./customer/src/screens/SlotsScreen";
import PartnerScreen from "./partner/screens/PartnerScreen";
import AdminScreen from "./admin/screens/AdminScreen";
import { deleteSession, getSession, setSession } from "./shared/sessionStorage";
import {
  getSupabaseClient,
  getSupabaseConfigurationError,
} from "./shared/supabase";
import {
  GOOGLE_INTENDED_ROLE_KEY,
  persistGoogleOnboardingRole,
  resolveGoogleAccount,
  type GoogleProfile,
} from "./shared/googleAuth";
import {
  deactivateGroomXPushToken,
  getCustomerNotifications,
  getPartnerNotifications,
  registerGroomXPushToken,
  subscribeGroomXNotifications,
  type GroomXNotification,
} from "./shared/notifications";
import { restoreBackendSession } from "./shared/sessionRestore";
import * as Notifications from "expo-notifications";

export default function App() {
  return (
    <SafeAreaProvider>
      <ThemeProvider>
        <AppRoot />
      </ThemeProvider>
    </SafeAreaProvider>
  );
}

function AppRoot() {
  const { colors } = useTheme();
  const [initialGoogleCallback] = useState(getInitialGoogleCallbackState);
  const [signedIn, setSignedIn] = useState(false);
  const [customer, setCustomer] = useState<SignedInCustomer | null>(null);
  const [customerToken, setCustomerToken] = useState("");
  const [customerActivitySummary, setCustomerActivitySummary] = useState<{
    unreadNotifications: number;
    activeBookings: number;
  } | null>(null);
  const [partnerUnreadNotifications, setPartnerUnreadNotifications] = useState(0);
  const [customerPhoto, setCustomerPhoto] = useState<{ token: string; url: string } | null>(null);
  const [notificationBookingId, setNotificationBookingId] = useState<string | null>(null);
  const [partnerNotificationTarget, setPartnerNotificationTarget] = useState<{
    shopId: string;
    bookingId: string;
  } | null>(null);
  const handledNotificationResponse = useRef("");
  const customerPhotoRequest = useRef(0);
  const customerProfileRequest = useRef(0);
  const loadCustomerPhoto = useCallback(async (photoPath: string | null, token: string) => {
    const request = ++customerPhotoRequest.current;
    if (!photoPath) {
      setCustomerPhoto({ token, url: "" });
      return;
    }
    try {
      const url = await getCustomerProfilePhotoUrl(token);
      if (customerPhotoRequest.current === request) {
        setCustomerPhoto({ token, url: url ?? "" });
      }
    } catch (reason) {
      if (customerPhotoRequest.current === request) {
        setCustomerPhoto({ token, url: "" });
        console.warn("Could not load the customer profile photo for the landing page.", {
          errorName: reason instanceof Error ? reason.name : "unknown",
        });
      }
    }
  }, []);
  const [partnerDisplayName, setPartnerDisplayName] = useState("");
  const [partnerInitialToken, setPartnerInitialToken] = useState("");
  const [partnerRegistrationSubmitted, setPartnerRegistrationSubmitted] = useState(false);
  const [googleOnboarding, setGoogleOnboarding] = useState<{
    profile: GoogleProfile;
    role: "customer" | "partner" | null;
  } | null>(null);
  const [googleResolving, setGoogleResolving] = useState(initialGoogleCallback.pending);
  const [googleAuthError, setGoogleAuthError] = useState(initialGoogleCallback.error);
  const [googleAccountConflict, setGoogleAccountConflict] = useState("");
  const [googleAccountConflictCredentialOnly, setGoogleAccountConflictCredentialOnly] = useState(false);
  const [googleRoleSaving, setGoogleRoleSaving] = useState(false);
  const [googleRoleError, setGoogleRoleError] = useState("");
  const [passwordRecovery, setPasswordRecovery] = useState<{
    status: "opening" | "ready" | "error";
    message?: string;
  } | null>(null);
  const handledGoogleUserId = useRef("");
  const handledPasswordRecoveryUrl = useRef("");
  const passwordRecoveryInProgress = useRef(false);
  const pendingWebGoogleCallback = useRef(
    initialGoogleCallback.pending || Boolean(initialGoogleCallback.error),
  );
  const [accountOpen, setAccountOpen] = useState(false);
  const [loginOpen, setLoginOpen] = useState(Boolean(initialGoogleCallback.error));
  const [partnerOpen, setPartnerOpen] = useState(false);
  const [partnerInitialMode, setPartnerInitialMode] = useState<"login" | "signup" | "application" | "pending">("login");
  const [aboutOpen, setAboutOpen] = useState(false);
  const [adminOpen, setAdminOpen] = useState(false);
  const [adminLoginOnly, setAdminLoginOnly] = useState(false);
  const [adminLoginReturnTo, setAdminLoginReturnTo] = useState<"admin" | "general">("general");
  const [selectedCategory, setSelectedCategory] = useState<Category | null>(null);
  const [selectedShop, setSelectedShop] = useState<Shop | null>(null);
  const [selectedServices, setSelectedServices] = useState<Service[]>([]);
  const [selectedAudience, setSelectedAudience] = useState<ServiceAudience>("men");
  const [bookingOpen, setBookingOpen] = useState(false);
  const [heldSlot, setHeldSlot] = useState<TimeSlot | null>(null);
  const [partnerShops, setPartnerShops] = useState<Shop[]>([]);
  const [shopLoadError, setShopLoadError] = useState("");
  const [shopsLoading, setShopsLoading] = useState(true);

  useEffect(() => {
    if (!Updates.isEnabled) return;

    let active = true;
    async function downloadAvailableUpdate() {
      try {
        const result = await Updates.checkForUpdateAsync();
        if (active && result.isAvailable) {
          await Updates.fetchUpdateAsync();
          if (active) {
            await Updates.reloadAsync();
          }
        }
      } catch (error) {
        console.warn("Could not check for or download an app update.", error);
      }
    }

    void downloadAvailableUpdate();
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    if (!customerToken) return;
    const supabase = getSupabaseClient();
    if (!supabase) return;
    let active = true;
    const registerCustomerToken = () => {
      void supabase.auth.getSession().then(({ data, error }) => {
      if (!active || error || !data.session) return;
      void registerGroomXPushToken(data.session.access_token, "customer").catch((reason) => {
        console.warn("Customer notification registration could not complete.", reason);
      });
      });
    };
    registerCustomerToken();
    const appStateSubscription = AppState.addEventListener("change", (state) => {
      if (state === "active") registerCustomerToken();
    });
    return () => {
      active = false;
      appStateSubscription.remove();
    };
  }, [customerToken]);

  useEffect(() => {
    if (!partnerInitialToken) return;
    const supabase = getSupabaseClient();
    if (!supabase) return;
    let active = true;
    const registerPartnerToken = () => {
      void supabase.auth.getSession().then(({ data, error }) => {
      if (!active || error || !data.session) return;
      void registerGroomXPushToken(data.session.access_token, "partner").catch((reason) => {
        console.warn("Partner notification registration could not complete.", reason);
      });
      });
    };
    registerPartnerToken();
    const appStateSubscription = AppState.addEventListener("change", (state) => {
      if (state === "active") registerPartnerToken();
    });
    return () => {
      active = false;
      appStateSubscription.remove();
    };
  }, [partnerInitialToken]);

  useEffect(() => {
    if (!partnerInitialToken) return;
    let active = true;
    const refreshPartnerNotifications = async () => {
      try {
        const result = await getPartnerNotifications(partnerInitialToken);
        if (active) {
          setPartnerUnreadNotifications(result.notifications.filter((item) => !item.isRead).length);
        }
      } catch {
        if (active) setPartnerUnreadNotifications(0);
      }
    };
    void refreshPartnerNotifications();
    const appStateSubscription = AppState.addEventListener("change", (state) => {
      if (state === "active") void refreshPartnerNotifications();
    });
    return () => {
      active = false;
      appStateSubscription.remove();
    };
  }, [partnerInitialToken]);

  useEffect(() => {
    function handleResponse(response: Notifications.NotificationResponse) {
      const requestId = response.notification.request.identifier;
      if (handledNotificationResponse.current === requestId) return;
      handledNotificationResponse.current = requestId;
      const data = response.notification.request.content.data ?? {};
      const bookingId = typeof data.bookingId === "string" ? data.bookingId : "";
      const shopId = typeof data.shopId === "string" ? data.shopId : "";
      const role = data.recipientRole === "partner" ? "partner" : "customer";
      if (bookingId) {
        if (role === "customer") {
          setNotificationBookingId(bookingId);
          setAccountOpen(true);
        } else {
          setPartnerNotificationTarget({ shopId, bookingId });
          setPartnerOpen(true);
        }
      }
      void Notifications.clearLastNotificationResponseAsync().catch((error: unknown) => {
        console.warn("Could not clear the handled notification response.", {
          errorName: error instanceof Error ? error.name : "unknown",
        });
      });
    }

    const subscription = Notifications.addNotificationResponseReceivedListener(handleResponse);
    void Notifications.getLastNotificationResponseAsync()
      .then((response) => {
        if (response) handleResponse(response);
      })
      .catch((error: unknown) => {
        console.warn("Could not read the initial notification response.", {
          errorName: error instanceof Error ? error.name : "unknown",
        });
      });
    return () => subscription.remove();
  }, []);

  useEffect(() => {
    let active = true;

    async function handlePasswordRecoveryUrl(value: string) {
      let url: URL;
      try {
        url = new URL(value);
      } catch {
        return;
      }
      if (getDeepLinkPath(url) !== "auth/reset-password") return;
      if (handledPasswordRecoveryUrl.current === value) return;
      handledPasswordRecoveryUrl.current = value;
      passwordRecoveryInProgress.current = true;

      setPasswordRecovery({ status: "opening" });
      setLoginOpen(false);
      setAccountOpen(false);
      setPartnerOpen(false);
      setAdminOpen(false);
      setGoogleOnboarding(null);

      const supabase = getSupabaseClient();
      if (!supabase) {
        setPasswordRecovery({
          status: "error",
          message: "Password recovery is unavailable in this app build. Please try again later.",
        });
        return;
      }

      const recoveryError = url.searchParams.get("error") ?? url.searchParams.get("error_description");
      const hashParams = new URLSearchParams(url.hash.replace(/^#/, ""));
      const recoveryHashError = hashParams.get("error") ?? hashParams.get("error_description");
      if (recoveryError || recoveryHashError) {
        setPasswordRecovery({
          status: "error",
          message: "This reset link has expired or is invalid. Request a new reset email.",
        });
        clearWebPasswordRecoveryUrl();
        return;
      }

      try {
        const code = url.searchParams.get("code");
        let session = null;
        if (Platform.OS === "web") {
          const current = await supabase.auth.getSession();
          if (current.error) throw current.error;
          session = current.data.session;
          if (!session && code) {
            const exchanged = await supabase.auth.exchangeCodeForSession(code);
            if (exchanged.error) throw exchanged.error;
            session = exchanged.data.session;
          }
        } else {
          const accessToken = hashParams.get("access_token");
          const refreshToken = hashParams.get("refresh_token");
          if (accessToken && refreshToken) {
            const restored = await supabase.auth.setSession({
              access_token: accessToken,
              refresh_token: refreshToken,
            });
            if (restored.error) throw restored.error;
            session = restored.data.session;
          } else {
            if (!code) throw new Error("Missing password recovery code.");
            const exchanged = await supabase.auth.exchangeCodeForSession(code);
            if (exchanged.error) throw exchanged.error;
            session = exchanged.data.session;
          }
        }
        if (!session) throw new Error("No password recovery session was created.");
        if (active) setPasswordRecovery({ status: "ready" });
        clearWebPasswordRecoveryUrl();
      } catch (error) {
        console.error("Customer password recovery link could not be exchanged:", {
          errorName: error instanceof Error ? error.name : "unknown",
        });
        if (active) {
          setPasswordRecovery({
            status: "error",
            message: "This reset link has expired or is invalid. Request a new reset email.",
          });
        }
        clearWebPasswordRecoveryUrl();
      }
    }

    const subscription = Linking.addEventListener("url", ({ url }) => {
      void handlePasswordRecoveryUrl(url);
    });
    void Linking.getInitialURL().then((url) => {
      if (url) {
        return handlePasswordRecoveryUrl(url);
      }
      if (Platform.OS === "web" && typeof window !== "undefined") {
        return handlePasswordRecoveryUrl(window.location.href);
      }
      return undefined;
    }).catch((error: unknown) => {
      console.error("Could not read the initial password recovery link:", {
        errorName: error instanceof Error ? error.name : "unknown",
      });
    });

    return () => {
      active = false;
      subscription.remove();
    };
  }, []);

  useEffect(() => {
    let active = true;
    getSession("groomx-customer-session")
      .then(async (saved) => {
        if (!saved) return;
        let value: { customer: SignedInCustomer; token: string };
        try {
          const parsed: unknown = JSON.parse(saved);
          if (
            typeof parsed !== "object" ||
            parsed === null ||
            !("customer" in parsed) ||
            !("token" in parsed) ||
            typeof parsed.token !== "string" ||
            typeof parsed.customer !== "object" ||
            parsed.customer === null ||
            !("name" in parsed.customer) ||
            typeof parsed.customer.name !== "string" ||
            !("email" in parsed.customer) ||
            typeof parsed.customer.email !== "string" ||
            !("phone" in parsed.customer) ||
            typeof parsed.customer.phone !== "string"
          ) {
            throw new Error("The stored customer session is malformed.");
          }
          value = {
            customer: {
              name: parsed.customer.name,
              email: parsed.customer.email,
              phone: parsed.customer.phone,
            },
            token: parsed.token,
          };
        } catch {
          await deleteSession("groomx-customer-session");
          return;
        }

        let sessionToken = value.token;
        const supabase = getSupabaseClient();
        if (supabase) {
          try {
            const { data, error } = await supabase.auth.getSession();
            if (error) {
              console.warn("Could not check the saved customer Supabase session.", {
                errorName: error.name,
              });
            } else if (data.session) {
              try {
                sessionToken = await restoreBackendSession(data.session.access_token, "customer");
                await setSession("groomx-customer-session", JSON.stringify({
                  customer: value.customer,
                  token: sessionToken,
                }));
              } catch (reason) {
                console.warn("Customer app-session restoration failed; retaining the saved session.", {
                  errorName: reason instanceof Error ? reason.name : "unknown",
                });
              }
            }
          } catch (reason) {
            console.warn("Could not check the saved customer Supabase session.", {
              errorName: reason instanceof Error ? reason.name : "unknown",
            });
          }
        }
        try {
          await getCustomerAccountProfile(sessionToken);
        } catch (reason) {
          console.warn("Could not validate the saved customer app session.", {
            errorName: reason instanceof Error ? reason.name : "unknown",
          });
        }
        if (active) {
          setSignedIn(true);
          setCustomer(value.customer);
          setCustomerToken(sessionToken);
        }
      })
      .catch((reason: unknown) => {
        if (active) {
          console.warn("Could not read the saved customer sign-in.", {
            errorName: reason instanceof Error ? reason.name : "unknown",
          });
        }
      });
    return () => { active = false; };
  }, []);

  useEffect(() => {
    let active = true;
    const request = ++customerProfileRequest.current;
    if (customerToken) {
      void getCustomerAccountProfile(customerToken)
        .then((profile) => {
          if (active && customerProfileRequest.current === request) {
            void loadCustomerPhoto(profile.photoPath, customerToken);
          }
        })
        .catch((reason: unknown) => {
          if (active && customerProfileRequest.current === request) {
            console.warn("Could not load customer profile details for the landing page photo.", {
              errorName: reason instanceof Error ? reason.name : "unknown",
            });
          }
        });
    }
    return () => {
      active = false;
      customerProfileRequest.current += 1;
      customerPhotoRequest.current += 1;
    };
  }, [customerToken, loadCustomerPhoto]);

  useEffect(() => {
    if (!customerToken) return;
    let active = true;
    let unsubscribe: () => void = () => undefined;
    let refreshing = false;
    const refreshSummary = async () => {
      if (refreshing) return;
      refreshing = true;
      try {
        const [notificationResult, bookings] = await Promise.all([
          getCustomerNotifications(customerToken),
          getCustomerBookings(customerToken),
        ]);
        if (active) {
          setCustomerActivitySummary({
            unreadNotifications: notificationResult.notifications.filter((item) => !item.isRead).length,
            activeBookings: bookings.filter((booking) =>
              ["pending_payment", "pending_approval", "confirmed"].includes(booking.status),
            ).length,
          });
        }
      } catch (reason) {
        if (active) {
          console.warn("Could not load the customer landing-page activity summary.", {
            errorName: reason instanceof Error ? reason.name : "unknown",
          });
        }
      } finally {
        refreshing = false;
      }
    };

    void refreshSummary();
    void getCustomerAccountProfile(customerToken)
      .then((profile) => {
        if (active) {
          unsubscribe = subscribeGroomXNotifications(profile.id, () => void refreshSummary());
        }
      })
      .catch((reason: unknown) => {
        if (active) {
          console.warn("Could not subscribe to customer activity updates.", {
            errorName: reason instanceof Error ? reason.name : "unknown",
          });
        }
      });
    const appStateSubscription = AppState.addEventListener("change", (state) => {
      if (state === "active") void refreshSummary();
    });
    return () => {
      active = false;
      unsubscribe();
      appStateSubscription.remove();
    };
  }, [customerToken]);

  useEffect(() => {
    if (getInitialGoogleCallbackState().error) {
      clearWebGoogleCallbackUrl();
    }
    const supabase = getSupabaseClient();
    if (!supabase) {
      return;
    }
    let active = true;
    let resolving = false;

    async function handleGoogleSession(
      session: { access_token: string; user: { id: string; app_metadata: { provider?: string; providers?: string[] } } } | null,
    ) {
      if (passwordRecoveryInProgress.current) return;
      if (!session) {
        if (active) {
          if (pendingWebGoogleCallback.current || isWebGoogleCallbackUrl()) {
            clearWebGoogleCallbackUrl();
            pendingWebGoogleCallback.current = false;
            setGoogleAuthError((current) =>
              current || "Could not establish the Google authentication session. Please try again.",
            );
            setPartnerOpen(false);
            setLoginOpen(true);
          }
          setGoogleResolving(false);
        }
        return;
      }
      const { provider, providers = [] } = session.user.app_metadata;
      if (provider !== "google" && !providers.includes("google")) {
        if (pendingWebGoogleCallback.current || isWebGoogleCallbackUrl()) {
          clearWebGoogleCallbackUrl();
          pendingWebGoogleCallback.current = false;
          setGoogleAuthError("The callback did not contain a Google authentication session.");
          setPartnerOpen(false);
          setLoginOpen(true);
          setGoogleResolving(false);
        }
        return;
      }
      let pendingIntendedRole: string | null = null;
      try {
        pendingIntendedRole = await getSession(GOOGLE_INTENDED_ROLE_KEY);
      } catch (reason) {
        if (active) {
          setGoogleAuthError(reason instanceof Error ? reason.message : "Could not restore Google Sign-In.");
          setPartnerOpen(false);
          setLoginOpen(true);
          setGoogleResolving(false);
        }
        return;
      }
      if (pendingIntendedRole === "partner") {
        handledGoogleUserId.current = "";
        await deleteSession(GOOGLE_INTENDED_ROLE_KEY);
      }
      if (resolving || handledGoogleUserId.current === session.user.id) {
        return;
      }
      resolving = true;
      handledGoogleUserId.current = session.user.id;
      setGoogleResolving(true);
      setGoogleAuthError("");
      try {
        const result = await resolveGoogleAccount(
          session.access_token,
          pendingIntendedRole === "partner" ? "partner" : undefined,
        );
        if (!active) {
          return;
        }
        if (result.status === "customer") {
          setPartnerOpen(false);
          await deleteSession("groomx-partner-session");
          setPartnerInitialToken("");
          setPartnerDisplayName("");
          setPartnerInitialMode("login");
          setPartnerUnreadNotifications(0);
          await setSession(
            "groomx-customer-session",
            JSON.stringify({ customer: result.customer, token: result.token }),
          );
          if (active) {
            setCustomer(result.customer);
            setCustomerToken(result.token);
            setSignedIn(true);
            setLoginOpen(false);
            setGoogleOnboarding(null);
          }
        } else if (result.status === "partner") {
          await deleteSession("groomx-customer-session");
          await setSession("groomx-partner-session", result.token);
          if (active) {
            setCustomer(null);
            setCustomerToken("");
            setSignedIn(false);
            setPartnerInitialToken(result.token);
            setPartnerDisplayName(result.partner.name);
            setPartnerInitialMode("login");
            setPartnerOpen(true);
            setLoginOpen(false);
            setGoogleOnboarding(null);
          }
        } else if (result.status === "partner_onboarding") {
          await deleteSession("groomx-customer-session");
          await setSession("groomx-partner-session", result.token);
          if (active) {
            setCustomer(null);
            setCustomerToken("");
            setSignedIn(false);
            setPartnerInitialToken(result.token);
            setPartnerDisplayName(result.partner.name);
            setGoogleOnboarding({
              profile: {
                email: result.partner.email,
                name: result.partner.name,
                avatarUrl: null,
              },
              role: "partner",
            });
            setPartnerInitialMode("application");
            setPartnerOpen(true);
            setLoginOpen(false);
          }
        } else if (result.status === "partner_pending") {
          await setSession("groomx-partner-session", result.token);
          if (active) {
            setCustomer(null);
            setCustomerToken("");
            setSignedIn(false);
            setPartnerInitialToken(result.token);
            setPartnerDisplayName(result.partner.name);
            setPartnerInitialMode("pending");
            setPartnerOpen(true);
            setLoginOpen(false);
            setGoogleOnboarding(null);
          }
        } else if (result.status === "onboarding_required") {
          setPartnerOpen(false);
          setLoginOpen(false);
          setGoogleRoleError("");
          setGoogleOnboarding({
            profile: result.profile,
            role: result.role,
          });
          if (result.role === "partner") {
            setPartnerInitialToken("");
            setPartnerInitialMode("application");
            setPartnerOpen(true);
          }
        } else {
          await supabase?.auth.signOut();
          if (active) {
            setPartnerOpen(false);
            setGoogleAccountConflict(result.error);
            setGoogleAccountConflictCredentialOnly(result.credentialOnly);
            setGoogleOnboarding(null);
            setLoginOpen(false);
          }
        }
      } catch (reason) {
        handledGoogleUserId.current = "";
        if (active) {
          setGoogleAuthError(reason instanceof Error ? reason.message : "Google Sign-In could not be completed.");
          setPartnerOpen(false);
          setLoginOpen(true);
          setGoogleOnboarding(null);
        }
      } finally {
        resolving = false;
        if (active) {
          clearWebGoogleCallbackUrl();
          pendingWebGoogleCallback.current = false;
          setGoogleResolving(false);
        }
      }
    }

    const { data: { subscription } } = supabase.auth.onAuthStateChange((event, session) => {
      if (event === "INITIAL_SESSION" || event === "SIGNED_IN" || event === "TOKEN_REFRESHED") {
        void handleGoogleSession(session).catch((error: unknown) => {
          if (active) {
            clearWebGoogleCallbackUrl();
            pendingWebGoogleCallback.current = false;
            setGoogleAuthError(error instanceof Error ? error.message : "Could not restore Google Sign-In.");
            setPartnerOpen(false);
            setGoogleResolving(false);
            setLoginOpen(true);
          }
        });
      } else if (event === "SIGNED_OUT") {
        handledGoogleUserId.current = "";
      }
    });
    void supabase.auth.getSession().then(({ data, error }) => {
      if (error) {
        throw error;
      }
      return handleGoogleSession(data.session);
    }).catch((reason: unknown) => {
      if (active) {
        clearWebGoogleCallbackUrl();
        pendingWebGoogleCallback.current = false;
        setGoogleAuthError(reason instanceof Error ? reason.message : "Could not restore Google Sign-In.");
        setPartnerOpen(false);
        setGoogleResolving(false);
        setLoginOpen(true);
      }
    });

    return () => {
      active = false;
      subscription.unsubscribe();
    };
  }, []);

  useEffect(() => {
    let active = true;
    async function restorePartnerRoute() {
      const savedToken = await getSession("groomx-partner-session");
      if (!savedToken || !active) return;
      const supabase = getSupabaseClient();
      let sessionToken = savedToken;
      const { data, error } = supabase
        ? await supabase.auth.getSession()
        : { data: { session: null }, error: null };
      if (error) {
        console.warn("Could not check the saved partner Supabase session.", {
          errorName: error.name,
        });
      } else if (data.session) {
        try {
          sessionToken = await restoreBackendSession(data.session.access_token, "partner");
          await setSession("groomx-partner-session", sessionToken);
        } catch (reason) {
          console.warn("Partner app-session restoration failed; retaining the saved session.", {
            errorName: reason instanceof Error ? reason.name : "unknown",
          });
        }
      }
      const providers = data.session?.user.app_metadata.providers ?? [];
      if (data.session?.user.app_metadata.provider === "google" || providers.includes("google")) {
        return;
      }
      if (!sessionToken || !active) return;
      setPartnerInitialMode("login");
      setPartnerOpen(true);
    }
    void restorePartnerRoute().catch((error: unknown) => {
      console.error("Could not restore the Partner route:", error);
    });
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    const supabase = getSupabaseClient();
    if (!supabase || (!customerToken && !partnerInitialToken)) return;
    let active = true;
    let refreshing = false;
    let lastAttemptAt = 0;

    async function refreshBackendSessions(accessToken: string) {
      if (!active || refreshing || Date.now() - lastAttemptAt < 60_000) return;
      refreshing = true;
      lastAttemptAt = Date.now();
      try {
        if (customerToken && customer) {
          const token = await restoreBackendSession(accessToken, "customer");
          if (active) {
            setCustomerToken(token);
            await setSession("groomx-customer-session", JSON.stringify({ customer, token }));
          }
        }
        if (partnerInitialToken) {
          const token = await restoreBackendSession(accessToken, "partner");
          if (active) {
            setPartnerInitialToken(token);
            await setSession("groomx-partner-session", token);
          }
        }
      } catch (reason) {
        if (active) {
          console.warn("Could not renew an app session from Supabase Auth.", {
            errorName: reason instanceof Error ? reason.name : "unknown",
          });
        }
      } finally {
        refreshing = false;
      }
    }

    const { data: authSubscription } = supabase.auth.onAuthStateChange((event, session) => {
      if (event === "TOKEN_REFRESHED" && session) {
        void refreshBackendSessions(session.access_token);
      }
    });
    const appStateSubscription = AppState.addEventListener("change", (state) => {
      if (state !== "active") return;
      void supabase.auth.getSession().then(({ data, error }) => {
        if (error) {
          console.warn("Could not refresh the app session after resuming.", {
            errorName: error.name,
          });
        } else if (data.session) {
          void refreshBackendSessions(data.session.access_token);
        }
      });
    });

    return () => {
      active = false;
      authSubscription.subscription.unsubscribe();
      appStateSubscription.remove();
    };
  }, [customer, customerToken, partnerInitialToken]);

  useEffect(() => {
    let active = true;
    getVerifiedShops()
      .then((loadedShops) => {
        if (active) {
          setPartnerShops(loadedShops);
          setShopLoadError("");
        }
      })
      .catch((error: unknown) => {
        if (active) {
          setShopLoadError(error instanceof Error ? error.message : "Could not load shops.");
        }
      })
      .finally(() => {
        if (active) {
          setShopsLoading(false);
        }
      });

    return () => {
      active = false;
    };
  }, []);

  const visibleShops = [
    ...(__DEV__ ? shops.map((shop) => ({ ...shop, isDemo: true })) : []),
    ...partnerShops,
  ];

  function openCategory(category: Category) {
    setSelectedShop(null);
    setSelectedServices([]);
    setSelectedAudience("men");
    setBookingOpen(false);
    setHeldSlot(null);
    setSelectedCategory(category);
  }

  function openShop(shop: Shop) {
    setSelectedServices([]);
    setSelectedAudience("men");
    setBookingOpen(false);
    setHeldSlot(null);
    setSelectedShop(shop);
  }

  function closeShop() {
    setSelectedShop(null);
    setSelectedServices([]);
    setSelectedAudience("men");
    setBookingOpen(false);
    setHeldSlot(null);
  }

  function closeCategory() {
    setSelectedCategory(null);
    closeShop();
  }

  const closeAdmin = useCallback(() => {
    setAdminOpen(false);
    setShopsLoading(true);
    getVerifiedShops()
      .then((loadedShops) => {
        setPartnerShops(loadedShops);
        setShopLoadError("");
      })
      .catch((error: unknown) => {
        setShopLoadError(error instanceof Error ? error.message : "Could not load shops.");
      })
      .finally(() => setShopsLoading(false));
  }, []);

  const openCustomerBookings = useCallback(() => {
    setBookingOpen(false);
    setHeldSlot(null);
    setSelectedShop(null);
    setSelectedServices([]);
    setAccountOpen(true);
  }, []);

  const finishPasswordRecovery = useCallback(() => {
    passwordRecoveryInProgress.current = false;
    setGoogleOnboarding(null);
    setGoogleResolving(false);
    void getSupabaseClient()?.auth.signOut();
    void deleteSession("groomx-customer-session");
    void deleteSession("groomx-partner-session");
    setSignedIn(false);
    setCustomer(null);
    setCustomerToken("");
    setPartnerOpen(false);
    setPartnerInitialToken("");
    setPartnerDisplayName("");
    setPartnerInitialMode("login");
    setPasswordRecovery(null);
    setLoginOpen(true);
  }, []);

  useEffect(() => {
    const subscription = BackHandler.addEventListener("hardwareBackPress", () => {
      if (passwordRecovery) {
        finishPasswordRecovery();
        return true;
      }
      if (partnerOpen) {
        setPartnerOpen(false);
        return true;
      }
      if (aboutOpen) {
        setAboutOpen(false);
        return true;
      }
      if (adminOpen) {
        closeAdmin();
        return true;
      }
      if (accountOpen) {
        setAccountOpen(false);
        return true;
      }
      if (loginOpen) {
        if (adminLoginOnly) {
          setAdminLoginOnly(false);
          if (adminLoginReturnTo === "admin") {
            setLoginOpen(false);
            setAdminOpen(true);
          }
        } else {
          setLoginOpen(false);
        }
        return true;
      }
      if (bookingOpen) {
        setBookingOpen(false);
        setHeldSlot(null);
        return true;
      }
      if (selectedShop) {
        closeShop();
        return true;
      }
      if (selectedCategory) {
        setSelectedCategory(null);
        return true;
      }
      return false;
    });

    return () => subscription.remove();
  }, [accountOpen, loginOpen, partnerOpen, aboutOpen, adminOpen, adminLoginOnly, adminLoginReturnTo, bookingOpen, selectedShop, selectedCategory, passwordRecovery, closeAdmin, finishPasswordRecovery]);

  function logout() {
    const supabase = getSupabaseClient();
    if (supabase) {
      void supabase.auth.getSession().then(({ data }) => {
        if (data.session) {
          void deactivateGroomXPushToken(data.session.access_token, "customer").catch(() => undefined);
        }
        void supabase.auth.signOut();
      });
    }
    void deleteSession("groomx-customer-session");
    void deleteSession("groomx-partner-session");
    setSignedIn(false);
    setCustomer(null);
    setCustomerToken("");
    setPartnerInitialToken("");
    setPartnerDisplayName("");
    setPartnerInitialMode("login");
    setAccountOpen(false);
    setSelectedCategory(null);
    setSelectedShop(null);
    setSelectedServices([]);
    setSelectedAudience("men");
    setBookingOpen(false);
    setHeldSlot(null);
    setNotificationBookingId(null);
    setPartnerNotificationTarget(null);
    setCustomerActivitySummary(null);
  }

  let screen = (
    <DiscoverScreen
      customerName={customer?.name ?? null}
      customerPhotoUrl={
        customerPhoto?.token === customerToken ? customerPhoto.url || null : null
      }
      customerActivitySummary={customerActivitySummary}
      partnerName={partnerDisplayName || null}
      unreadNotifications={customer
        ? (customerActivitySummary?.unreadNotifications ?? 0)
        : partnerUnreadNotifications}
      notificationToken={customerToken || partnerInitialToken || null}
      notificationRole={customer ? "customer" : partnerDisplayName ? "partner" : null}
      onOpenCustomerLogin={() => setLoginOpen(true)}
      onOpenAbout={() => setAboutOpen(true)}
      onOpenAccount={() => setAccountOpen(true)}
      onOpenPartnerDashboard={() => setPartnerOpen(true)}
      onUnreadChange={(count) => {
        if (customer) {
          setCustomerActivitySummary((current) => current
            ? { ...current, unreadNotifications: count }
            : { unreadNotifications: count, activeBookings: 0 });
        } else {
          setPartnerUnreadNotifications(count);
        }
      }}
      onOpenNotification={(item: GroomXNotification) => {
        if (customer) {
          setNotificationBookingId(item.bookingId);
          setAccountOpen(Boolean(item.bookingId));
        } else if (partnerDisplayName) {
          setPartnerNotificationTarget({
            shopId: typeof item.data.shopId === "string" ? item.data.shopId : "",
            bookingId: item.bookingId ?? "",
          });
          setPartnerOpen(true);
        }
      }}
      onOpenCategory={openCategory}
      onOpenShop={openShop}
      shops={visibleShops}
      shopLoadError={shopLoadError}
      shopsLoading={shopsLoading}
    />
  );
  if (passwordRecovery?.status === "opening") {
    screen = (
      <View style={[styles.container, styles.centered, { backgroundColor: colors.background }]}>
        <ActivityIndicator color={colors.accent} />
      </View>
    );
  } else if (passwordRecovery) {
    screen = (
      <PasswordUpdateScreen
        mode="recovery"
        error={passwordRecovery.status === "error" ? passwordRecovery.message : undefined}
        onBack={finishPasswordRecovery}
        onComplete={finishPasswordRecovery}
      />
    );
  } else if (adminOpen) {
    screen = (
      <AdminScreen
        onBack={closeAdmin}
        onRequestLogin={() => {
          setAdminOpen(false);
          setAdminLoginOnly(true);
          setAdminLoginReturnTo("admin");
          setLoginOpen(true);
        }}
      />
    );
  } else if (googleResolving) {
    screen = (
      <View style={[styles.container, styles.centered, { backgroundColor: colors.background }]}>
        <Text style={{ color: colors.text, fontSize: 17, fontWeight: "600" }}>
          Completing Google sign-in...
        </Text>
      </View>
    );
  } else if (googleAccountConflict) {
    screen = (
      <GoogleAccountConflictScreen
        message={googleAccountConflict}
        credentialOnly={googleAccountConflictCredentialOnly}
        onUseExistingLogin={() => {
          setGoogleAccountConflict("");
          if (googleAccountConflictCredentialOnly) {
            setAdminLoginOnly(true);
            setAdminLoginReturnTo("general");
          }
          setGoogleAccountConflictCredentialOnly(false);
          setLoginOpen(true);
        }}
        onBack={() => {
          setGoogleAccountConflict("");
          setGoogleAccountConflictCredentialOnly(false);
          setLoginOpen(false);
        }}
      />
    );
  } else if (googleOnboarding?.role === null) {
    screen = (
      <GoogleRoleScreen
        profile={googleOnboarding.profile}
        saving={googleRoleSaving}
        error={googleRoleError}
        onSelect={async (role) => {
          setGoogleRoleSaving(true);
          setGoogleRoleError("");
          try {
            await persistGoogleOnboardingRole(role);
            setGoogleOnboarding((current) => current ? { ...current, role } : current);
            if (role === "partner") {
              setPartnerInitialToken("");
              setPartnerInitialMode("application");
              setPartnerOpen(true);
            }
          } catch (reason) {
            setGoogleRoleError(reason instanceof Error ? reason.message : "Could not save your registration progress.");
          } finally {
            setGoogleRoleSaving(false);
          }
        }}
        onCancel={() => {
          if (googleRoleSaving) {
            return;
          }
          void getSupabaseClient()?.auth.signOut();
          setGoogleOnboarding(null);
          setGoogleRoleError("");
          setGoogleAuthError("");
          setPartnerOpen(false);
        }}
      />
    );
  } else if (googleOnboarding?.role === "customer") {
    screen = (
      <AuthScreen
        categoryName="GroomX"
        initialMode="signup"
        googleRegistration={googleOnboarding.profile}
        onBack={() => setGoogleOnboarding((current) => current ? { ...current, role: null } : current)}
        onPartnerSignup={() => {
          setGoogleOnboarding((current) => current ? { ...current, role: "partner" } : current);
          setPartnerInitialToken("");
          setPartnerInitialMode("application");
          setPartnerOpen(true);
        }}
        onSuccess={async (result) => {
          if (result.role !== "customer") {
            throw new Error("The selected GroomX role could not be created.");
          }
          await deleteSession("groomx-partner-session");
          setPartnerInitialToken("");
          setPartnerDisplayName("");
          setPartnerInitialMode("login");
          await setSession(
            "groomx-customer-session",
            JSON.stringify({ customer: result.customer, token: result.token }),
          );
          setCustomer(result.customer);
          setCustomerToken(result.token);
          setSignedIn(true);
          setGoogleOnboarding(null);
          setLoginOpen(false);
        }}
      />
    );
  } else if (partnerOpen) {
    screen = (
      <PartnerScreen
        onBack={() => {
          setPartnerOpen(false);
          setPartnerNotificationTarget(null);
          setGoogleOnboarding((current) =>
            current?.role === "partner" ? { ...current, role: null } : current,
          );
        }}
        initialMode={partnerInitialMode}
        initialPartnerToken={partnerInitialToken}
        initialNotificationTarget={partnerNotificationTarget}
        googleRegistration={
          googleOnboarding?.role === "partner" ? googleOnboarding.profile : undefined
        }
        initialPartnerName={partnerDisplayName}
        onPartnerNameChange={setPartnerDisplayName}
        onPartnerTokenChange={setPartnerInitialToken}
        onRegistrationSubmitted={async () => {
          setGoogleOnboarding(null);
          setPartnerInitialMode("pending");
          setPartnerRegistrationSubmitted(true);
        }}
        onRequestLogin={() => {
          setPartnerOpen(false);
          setPartnerNotificationTarget(null);
          setLoginOpen(true);
        }}
        onLogout={() => {
          void getSupabaseClient()?.auth.signOut();
          void deleteSession("groomx-partner-session");
          setPartnerOpen(false);
          setPartnerNotificationTarget(null);
          setPartnerInitialToken("");
          setPartnerDisplayName("");
          setPartnerInitialMode("login");
          setSignedIn(false);
          setCustomer(null);
          setCustomerToken("");
          setCustomerActivitySummary(null);
        }}
      />
    );
  } else if (aboutOpen) {
    screen = (
      <AboutScreen
        onBack={() => setAboutOpen(false)}
        onBecomePartner={() => {
          setPartnerInitialMode("signup");
          setPartnerOpen(true);
        }}
      />
    );
  } else if (accountOpen && customer) {
    screen = (
      <AccountScreen
        customer={customer}
        customerToken={customerToken}
        initialBookingId={notificationBookingId}
        onBack={() => {
          setAccountOpen(false);
          setNotificationBookingId(null);
        }}
        onLogout={logout}
        onProfilePhotoPathChange={(photoPath) => {
          customerProfileRequest.current += 1;
          void loadCustomerPhoto(photoPath, customerToken);
        }}
      />
    );
  } else if (loginOpen && !signedIn) {
    screen = (
      <AuthScreen
        categoryName="GroomX"
        initialMode="login"
        initialNotice={googleAuthError}
        onBack={() => {
          if (adminLoginOnly) {
            setAdminLoginOnly(false);
            if (adminLoginReturnTo === "admin") {
              setLoginOpen(false);
              setAdminOpen(true);
            }
          } else {
            setLoginOpen(false);
          }
          setGoogleAuthError("");
        }}
        adminLoginOnly={adminLoginOnly}
        onAdminLogin={() => {
          setAdminLoginOnly(true);
          setAdminLoginReturnTo("general");
        }}
        onPartnerSignup={() => {
          setLoginOpen(false);
          setPartnerInitialMode("signup");
          setPartnerOpen(true);
        }}
        onPartnerPending={() => {
          setLoginOpen(false);
          setPartnerInitialMode("pending");
          setPartnerOpen(true);
        }}
        onSuccess={async (result) => {
          if (result.role === "customer") {
            await deleteSession("groomx-partner-session");
            setPartnerInitialToken("");
            setPartnerDisplayName("");
            setPartnerInitialMode("login");
            await setSession(
              "groomx-customer-session",
              JSON.stringify({ customer: result.customer, token: result.token }),
            );
            setSignedIn(true);
            setCustomer(result.customer);
            setCustomerToken(result.token);
          } else if (result.role === "partner") {
            await deleteSession("groomx-customer-session");
            await setSession("groomx-partner-session", result.token);
            setPartnerInitialMode("login");
            setPartnerOpen(true);
          } else {
            await deleteSession("groomx-customer-session");
            await deleteSession("groomx-partner-session");
            await setSession("groomx-admin-session", result.token);
            setAdminOpen(true);
          }
          setAdminLoginOnly(false);
          setAdminLoginReturnTo("general");
          setGoogleAuthError("");
          setLoginOpen(false);
        }}
      />
    );
  } else if (selectedShop && bookingOpen) {
    screen = (
      <SlotsScreen
        shop={selectedShop}
        services={selectedServices}
        customerToken={customerToken}
        heldSlot={heldSlot}
        onBack={() => {
          setBookingOpen(false);
          setHeldSlot(null);
        }}
        onHold={setHeldSlot}
        onPaymentSettled={openCustomerBookings}
      />
    );
  } else if (selectedShop) {
    screen = (
      <ShopScreen
        shop={selectedShop}
        customerToken={signedIn ? customerToken : undefined}
        onBack={closeShop}
        audience={selectedAudience}
        selectedServices={selectedServices}
        onAudienceChange={(audience) => {
          setSelectedAudience(audience);
          setSelectedServices([]);
          setHeldSlot(null);
        }}
        onSelectServices={(services) => {
          setSelectedServices(services);
        }}
        onContinueToSlots={() => {
          if (!signedIn) {
            setLoginOpen(true);
            return;
          }
          setHeldSlot(null);
          setBookingOpen(true);
        }}
      />
    );
  } else if (selectedCategory) {
    screen = (
      <HomeScreen
        categoryName={selectedCategory.name}
        shops={visibleShops.filter((shop) => shop.categories.includes(selectedCategory.id))}
        loading={shopsLoading}
        error={shopLoadError}
        onBack={closeCategory}
        onOpenShop={openShop}
      />
    );
  }

  return (
    <View style={[styles.container, { backgroundColor: colors.background }]}>
      <StatusBar style={colors.mode === "dark" ? "light" : "dark"} />
      {screen}
      <Modal
        transparent
        visible={partnerRegistrationSubmitted}
        animationType="fade"
        onRequestClose={() => setPartnerRegistrationSubmitted(false)}
      >
        <View style={styles.modalBackdrop}>
          <View style={[styles.modalCard, { backgroundColor: colors.card, borderColor: colors.line }]}>
            <Text style={[styles.modalTitle, { color: colors.text }]}>Registration submitted</Text>
            <Text style={[styles.modalMessage, { color: colors.muted }]}>
              Your GroomX Partner registration has been submitted successfully!

              {"\n\n"}Your partner account and shop details are now under review by our admin team.

              {"\n\n"}You will be able to access your Partner Dashboard once your account has been approved.

              {"\n\n"}Thank you for joining GroomX!
            </Text>
            <Pressable
              accessibilityRole="button"
              onPress={() => setPartnerRegistrationSubmitted(false)}
              style={[styles.modalButton, { backgroundColor: colors.accent }]}
            >
              <Text style={[styles.modalButtonText, { color: colors.accentText }]}>Return to GroomX</Text>
            </Pressable>
          </View>
        </View>
      </Modal>
    </View>
  );
}

function getInitialGoogleCallbackState(): { pending: boolean; error: string } {
  if (Platform.OS !== "web" || typeof window === "undefined") {
    return { pending: false, error: "" };
  }
  const callbackUrl = new URL(window.location.href);
  if (getDeepLinkPath(callbackUrl) === "auth/reset-password") {
    return { pending: false, error: "" };
  }
  const callbackPath = callbackUrl.pathname.replace(/\/+$/, "").endsWith("/auth/callback");
  const callbackError = callbackUrl.searchParams.get("error") === "access_denied"
    ? "Google Sign-In was cancelled. You can try again or use another login method."
    : callbackUrl.searchParams.get("error_description") ?? callbackUrl.searchParams.get("error");
  const code = callbackUrl.searchParams.get("code");
  if (!callbackPath && !callbackError && !code) {
    return { pending: false, error: "" };
  }
  if (callbackError) {
    return { pending: false, error: callbackError };
  }
  const configurationError = getSupabaseConfigurationError();
  if (configurationError) {
    return { pending: false, error: configurationError };
  }
  if (!code) {
    return {
      pending: false,
      error: "The Google callback did not include an authorization code. Please try again.",
    };
  }
  return { pending: true, error: "" };
}

function isWebGoogleCallbackUrl(): boolean {
  if (Platform.OS !== "web" || typeof window === "undefined") {
    return false;
  }
  const url = new URL(window.location.href);
  if (getDeepLinkPath(url) === "auth/reset-password") return false;
  return url.pathname.replace(/\/+$/, "").endsWith("/auth/callback") ||
    url.searchParams.has("code") ||
    url.searchParams.has("error") ||
    url.searchParams.has("error_description");
}

function getDeepLinkPath(url: URL): string {
  const segments = url.pathname.split("/").filter(Boolean);
  const expoPathStart = segments.indexOf("--");
  if (expoPathStart >= 0) {
    return segments.slice(expoPathStart + 1).join("/");
  }
  if (url.protocol !== "http:" && url.protocol !== "https:") {
    segments.unshift(url.hostname);
  }
  return segments.join("/");
}

function clearWebPasswordRecoveryUrl(): void {
  if (
    Platform.OS === "web" &&
    typeof window !== "undefined" &&
    getDeepLinkPath(new URL(window.location.href)) === "auth/reset-password"
  ) {
    window.history.replaceState(window.history.state, "", `${window.location.origin}/`);
  }
}

function clearWebGoogleCallbackUrl(): void {
  if (isWebGoogleCallbackUrl()) {
    window.history.replaceState(window.history.state, "", `${window.location.origin}/`);
  }
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
  },
  centered: {
    alignItems: "center",
    justifyContent: "center",
  },
  modalBackdrop: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
    padding: 24,
    backgroundColor: "rgba(0, 0, 0, 0.6)",
  },
  modalCard: {
    width: "100%",
    maxWidth: 480,
    borderWidth: 1,
    borderRadius: 18,
    padding: 24,
    gap: 16,
  },
  modalTitle: {
    fontSize: 22,
    fontWeight: "800",
  },
  modalMessage: {
    fontSize: 15,
    lineHeight: 23,
  },
  modalButton: {
    borderRadius: 12,
    minHeight: 48,
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: 16,
  },
  modalButtonText: {
    fontSize: 15,
    fontWeight: "700",
  },
});
