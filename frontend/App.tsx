import { useCallback, useEffect, useState } from "react";
import { StatusBar } from "expo-status-bar";
import { BackHandler, StyleSheet, View } from "react-native";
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
import { type SignedInCustomer } from "./customer/src/data/account";
import { ThemeProvider, useTheme } from "./customer/src/ui/theme";
import { AccountScreen } from "./customer/src/screens/AccountScreen";
import { AuthScreen } from "./customer/src/screens/AuthScreen";
import { AboutScreen } from "./customer/src/screens/AboutScreen";
import { DiscoverScreen } from "./customer/src/screens/DiscoverScreen";
import { HomeScreen } from "./customer/src/screens/HomeScreen";
import { ShopScreen } from "./customer/src/screens/ShopScreen";
import { SlotsScreen } from "./customer/src/screens/SlotsScreen";
import PartnerScreen from "./partner/screens/PartnerScreen";
import AdminScreen from "./admin/screens/AdminScreen";
import { deleteSession, getSession, setSession } from "./shared/sessionStorage";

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
  const [signedIn, setSignedIn] = useState(false);
  const [customer, setCustomer] = useState<SignedInCustomer | null>(null);
  const [customerToken, setCustomerToken] = useState("");
  const [accountOpen, setAccountOpen] = useState(false);
  const [loginOpen, setLoginOpen] = useState(false);
  const [partnerOpen, setPartnerOpen] = useState(false);
  const [partnerInitialMode, setPartnerInitialMode] = useState<"login" | "signup">("login");
  const [aboutOpen, setAboutOpen] = useState(false);
  const [adminOpen, setAdminOpen] = useState(false);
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
            setSignedIn(true);
            setCustomer(value.customer);
            setCustomerToken(value.token);
          }
        } catch {
          await deleteSession("groomx-customer-session");
        }
      });
    return () => { active = false; };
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
        setLoginOpen(false);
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
  }, [accountOpen, loginOpen, partnerOpen, aboutOpen, adminOpen, bookingOpen, selectedShop, selectedCategory, closeAdmin]);

  function logout() {
    void deleteSession("groomx-customer-session");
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
          setLoginOpen(true);
        }}
      />
    );
  } else if (partnerOpen) {
    screen = (
      <PartnerScreen
        onBack={() => setPartnerOpen(false)}
        initialMode={partnerInitialMode}
        onRequestLogin={() => {
          setPartnerOpen(false);
          setLoginOpen(true);
        }}
        onLogout={() => {
          setPartnerOpen(false);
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
        onBack={() => setLoginOpen(false)}
        onSuccess={async (result) => {
          if (result.role === "customer") {
            await setSession(
              "groomx-customer-session",
              JSON.stringify({ customer: result.customer, token: result.token }),
            );
            setSignedIn(true);
            setCustomer(result.customer);
            setCustomerToken(result.token);
          } else if (result.role === "partner") {
            await setSession("groomx-partner-session", result.token);
            setPartnerInitialMode("login");
            setPartnerOpen(true);
          } else {
            await setSession("groomx-admin-session", result.token);
            setAdminOpen(true);
          }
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
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
  },
});
