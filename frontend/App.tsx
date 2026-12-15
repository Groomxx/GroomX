import { useCallback, useEffect, useRef, useState } from "react";
import { StatusBar } from "expo-status-bar";
import { BackHandler, Modal, Platform, Pressable, StyleSheet, Text, View } from "react-native";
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
import { type TimeSlot } from "./customer/src/data/slots";
import { getCustomerAccountProfile, type SignedInCustomer } from "./customer/src/data/account";
import { ThemeProvider, useTheme } from "./customer/src/ui/theme";
import { AccountScreen } from "./customer/src/screens/AccountScreen";
import { AuthScreen } from "./customer/src/screens/AuthScreen";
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
  const handledGoogleUserId = useRef("");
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
    let active = true;
    getSession("groomx-customer-session")
      .then(async (saved) => {
        if (!saved) return;
        try {
          const value = JSON.parse(saved) as { customer: SignedInCustomer; token: string };
          if (active && value.customer && value.token) {
            try {
              await getCustomerAccountProfile(value.token);
            } catch {
              // A temporary API failure must not invalidate a valid saved session.
            }
            if (active) {
              setSignedIn(true);
              setCustomer(value.customer);
              setCustomerToken(value.token);
            }
          }
        } catch {
          await deleteSession("groomx-customer-session");
        }
      });
    return () => { active = false; };
  }, []);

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
      const { data } = supabase ? await supabase.auth.getSession() : { data: { session: null } };
      const providers = data.session?.user.app_metadata.providers ?? [];
      if (data.session?.user.app_metadata.provider === "google" || providers.includes("google")) {
        return;
      }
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

  useEffect(() => {
    const subscription = BackHandler.addEventListener("hardwareBackPress", () => {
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
  }, [accountOpen, loginOpen, partnerOpen, aboutOpen, adminOpen, adminLoginOnly, adminLoginReturnTo, bookingOpen, selectedShop, selectedCategory, closeAdmin]);

  function logout() {
    void getSupabaseClient()?.auth.signOut();
    void deleteSession("groomx-customer-session");
    void deleteSession("groomx-partner-session");
    setSignedIn(false);
    setCustomer(null);
    setCustomerToken("");
    setAccountOpen(false);
    setSelectedCategory(null);
    setSelectedShop(null);
    setSelectedServices([]);
    setSelectedAudience("men");
    setBookingOpen(false);
    setHeldSlot(null);
  }

  let screen = (
    <DiscoverScreen
      customerName={customer?.name ?? null}
      onOpenCustomerLogin={() => setLoginOpen(true)}
      onOpenAbout={() => setAboutOpen(true)}
      onOpenAccount={() => setAccountOpen(true)}
      onOpenCategory={openCategory}
      onOpenShop={openShop}
      shops={visibleShops}
      shopLoadError={shopLoadError}
      shopsLoading={shopsLoading}
    />
  );
  if (adminOpen) {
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
          setGoogleOnboarding((current) =>
            current?.role === "partner" ? { ...current, role: null } : current,
          );
        }}
        initialMode={partnerInitialMode}
        initialPartnerToken={partnerInitialToken}
        googleRegistration={
          googleOnboarding?.role === "partner" ? googleOnboarding.profile : undefined
        }
        initialPartnerName={partnerDisplayName}
        onRegistrationSubmitted={async () => {
          setGoogleOnboarding(null);
          setPartnerInitialMode("pending");
          setPartnerRegistrationSubmitted(true);
        }}
        onRequestLogin={() => {
          setPartnerOpen(false);
          setLoginOpen(true);
        }}
        onLogout={() => {
          void getSupabaseClient()?.auth.signOut();
          void deleteSession("groomx-partner-session");
          setPartnerOpen(false);
          setPartnerDisplayName("");
          setSignedIn(false);
          setCustomer(null);
          setCustomerToken("");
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
    screen = <AccountScreen customer={customer} customerToken={customerToken} onBack={() => setAccountOpen(false)} onLogout={logout} />;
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
  return url.pathname.replace(/\/+$/, "").endsWith("/auth/callback") ||
    url.searchParams.has("code") ||
    url.searchParams.has("error") ||
    url.searchParams.has("error_description");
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
