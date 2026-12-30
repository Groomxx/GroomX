import { useEffect, useRef, useState } from "react";
import {
  ActivityIndicator,
  Image,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
  type ScrollViewInstance,
  useWindowDimensions,
} from "react-native";
import { MaterialCommunityIcons } from "@expo/vector-icons";
import { SafeAreaView } from "react-native-safe-area-context";
import { BackLink } from "../../customer/src/ui/Screen";
import { pageWidth } from "../../customer/src/ui/layout";
import { deleteSession, getSession } from "../../shared/sessionStorage";
import {
  approvePartnerAccount,
  approveShopApplication,
  getAdminBusinesses,
  getAdminCustomers,
  getAdminDashboardSummary,
  getAdminPartners,
  getPendingPartnerApplications,
  getPendingShopApplications,
  rejectShopApplication,
  searchAdminRecords,
  type AdminAccount,
  type AdminBusiness,
  type AdminDashboardSummary,
  type AdminDirectoryPage,
  type AdminShopApplication,
  type AdminSearchResult,
} from "../lib/admin-api";
import { useTheme } from "../../customer/src/ui/theme";

type AdminScreenProps = {
  onBack: () => void;
  onRequestLogin: () => void;
};

type AdminSection = "overview" | "applications" | "customers" | "partners" | "businesses";
type DirectoryPage = AdminDirectoryPage<AdminAccount> | AdminDirectoryPage<AdminBusiness>;

const sessionKey = "groomx-admin-session";
const sections: { id: AdminSection; label: string; icon: "view-dashboard-outline" | "clipboard-list-outline" | "account-group-outline" | "storefront-outline" }[] = [
  { id: "overview", label: "Overview", icon: "view-dashboard-outline" },
  { id: "applications", label: "Applications", icon: "clipboard-list-outline" },
  { id: "customers", label: "Customers", icon: "account-group-outline" },
  { id: "partners", label: "Partners", icon: "account-group-outline" },
  { id: "businesses", label: "Businesses", icon: "storefront-outline" },
];

export default function AdminScreen({ onBack, onRequestLogin }: AdminScreenProps) {
  const { colors } = useTheme();
  const { width } = useWindowDimensions();
  const tabScrollRef = useRef<ScrollViewInstance>(null);
  const [token, setToken] = useState("");
  const [section, setSection] = useState<AdminSection>("overview");
  const [summary, setSummary] = useState<AdminDashboardSummary | null>(null);
  const [shops, setShops] = useState<AdminShopApplication[]>([]);
  const [partnerApplications, setPartnerApplications] = useState<AdminAccount[]>([]);
  const [directory, setDirectory] = useState<DirectoryPage | null>(null);
  const [loading, setLoading] = useState(false);
  const [restoring, setRestoring] = useState(true);
  const [page, setPage] = useState(1);
  const [updatingShopId, setUpdatingShopId] = useState("");
  const [updatingPartnerId, setUpdatingPartnerId] = useState("");
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [globalQuery, setGlobalQuery] = useState("");
  const [globalResults, setGlobalResults] = useState<AdminSearchResult | null>(null);
  const [globalSearching, setGlobalSearching] = useState(false);
  const [globalSearchError, setGlobalSearchError] = useState("");
  const [rejectingShopId, setRejectingShopId] = useState("");
  const [confirmRejectShopId, setConfirmRejectShopId] = useState("");

  async function loadDashboard(accessToken: string) {
    const [nextSummary, applications] = await Promise.all([
      getAdminDashboardSummary(accessToken),
      getPendingShopApplications(accessToken),
    ]);
    setSummary(nextSummary);
    setShops(applications.shops);
  }

  async function loadPartnerApplications(accessToken: string) {
    try {
      const pendingPartners = await getPendingPartnerApplications(accessToken);
      setPartnerApplications(pendingPartners.partners);
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Could not load Partner applications.");
    }
  }

  async function loadDirectory(accessToken: string, nextSection: AdminSection, nextPage: number) {
    if (nextSection !== "customers" && nextSection !== "partners" && nextSection !== "businesses") {
      return;
    }
    setLoading(true);
    setError("");
    try {
      const result =
        nextSection === "customers"
          ? await getAdminCustomers(accessToken, nextPage)
          : nextSection === "partners"
            ? await getAdminPartners(accessToken, nextPage)
            : await getAdminBusinesses(accessToken, nextPage);
      setDirectory(result);
      setPage(nextPage);
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : `Could not load ${nextSection}.`);
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    let active = true;

    async function restoreSession() {
      try {
        const savedToken = await getSession(sessionKey);
        if (!savedToken) {
          return;
        }
        const [nextSummary, applications] = await Promise.all([
          getAdminDashboardSummary(savedToken),
          getPendingShopApplications(savedToken),
        ]);
        if (active) {
          setToken(savedToken);
          setSummary(nextSummary);
          setShops(applications.shops);
        }
      } catch (reason) {
        if (active) {
          setError(reason instanceof Error ? reason.message : "Could not restore the admin session.");
        }
        await deleteSession(sessionKey);
      } finally {
        if (active) {
          setRestoring(false);
        }
      }
    }

    void restoreSession();
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    if (!token) return;
    const query = globalQuery.trim();
    if (!query) {
      return;
    }
    let active = true;
    const timer = setTimeout(() => {
      void searchAdminRecords(token, query)
        .then((result) => {
          if (active) setGlobalResults(result);
        })
        .catch((reason) => {
          if (active) {
            setGlobalResults(null);
            setGlobalSearchError(reason instanceof Error ? reason.message : "Could not complete the search.");
          }
        })
        .finally(() => {
          if (active) setGlobalSearching(false);
        });
    }, 350);
    return () => {
      active = false;
      clearTimeout(timer);
    };
  }, [globalQuery, token]);

  async function refresh() {
    if (!token) return;
    setError("");
    setNotice("");
    if (section === "overview" || section === "applications") {
      setLoading(true);
      try {
        await loadDashboard(token);
        if (section === "applications") {
          await loadPartnerApplications(token);
        }
      } catch (reason) {
        setError(reason instanceof Error ? reason.message : "Could not refresh the admin dashboard.");
      } finally {
        setLoading(false);
      }
      return;
    }
    await loadDirectory(token, section, page);
  }

  function openSection(nextSection: AdminSection) {
    setSection(nextSection);
    setDirectory(null);
    setError("");
    setNotice("");
    const tabIndex = sections.findIndex((item) => item.id === nextSection);
    if (tabIndex >= 0) {
      tabScrollRef.current?.scrollTo({
        x: Math.max(0, tabIndex * 126 - Math.floor(width / 3)),
        animated: true,
      });
    }
    if (nextSection === "customers" || nextSection === "partners" || nextSection === "businesses") {
      void loadDirectory(token, nextSection, 1);
    } else if (nextSection === "applications") {
      setLoading(true);
      void loadPartnerApplications(token).finally(() => setLoading(false));
    }
  }

  async function approve(shop: AdminShopApplication) {
    setError("");
    setNotice("");
    setUpdatingShopId(shop.id);
    try {
      await approveShopApplication(token, shop.id);
      setShops((current) => current.filter((item) => item.id !== shop.id));
      setSummary((current) => current
        ? {
            ...current,
            pendingBusinesses: Math.max(0, current.pendingBusinesses - 1),
            verifiedBusinesses: current.verifiedBusinesses + 1,
          }
        : current);
      setNotice(`${shop.name} is approved and visible to customers.`);
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Could not approve this shop.");
    } finally {
      setUpdatingShopId("");
    }
  }

  async function approveSearchShop(shopId: string, shopName: string) {
    setError("");
    setNotice("");
    setUpdatingShopId(shopId);
    try {
      await approveShopApplication(token, shopId);
      setGlobalResults((current) => current
        ? { ...current, businesses: current.businesses.map((shop) =>
            shop.id === shopId ? { ...shop, status: "verified" as const } : shop,
          ) }
        : current);
      setShops((current) => current.filter((shop) => shop.id !== shopId));
      setNotice(`${shopName} is approved and visible to customers.`);
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Could not approve this shop.");
    } finally {
      setUpdatingShopId("");
    }
  }

  async function rejectSearchShop(shopId: string, shopName: string) {
    setError("");
    setNotice("");
    setRejectingShopId(shopId);
    try {
      await rejectShopApplication(token, shopId);
      setGlobalResults((current) => current
        ? { ...current, businesses: current.businesses.map((shop) =>
            shop.id === shopId ? { ...shop, status: "rejected" as const } : shop,
          ) }
        : current);
      setShops((current) => current.filter((shop) => shop.id !== shopId));
      setConfirmRejectShopId("");
      setNotice(`${shopName} was rejected.`);
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Could not reject this shop.");
    } finally {
      setRejectingShopId("");
    }
  }

  async function approvePartner(partner: AdminAccount) {
    setError("");
    setNotice("");
    setUpdatingPartnerId(partner.id);
    try {
      await approvePartnerAccount(token, partner.id);
      setNotice(`${partner.name} is approved to access the Partner dashboard.`);
      setPartnerApplications((current) => current.filter((item) => item.id !== partner.id));
      setShops((current) => current.map((shop) =>
        shop.owner.id === partner.id
          ? { ...shop, owner: { ...shop.owner, isVerified: true } }
          : shop,
      ));
      try {
        setDirectory(await getAdminPartners(token, page));
      } catch {
        setError("Partner was approved, but the directory could not be refreshed.");
      }
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Could not approve this Partner account.");
    } finally {
      setUpdatingPartnerId("");
    }
  }

  async function signOut() {
    await deleteSession(sessionKey);
    setToken("");
    setSummary(null);
    setShops([]);
    setPartnerApplications([]);
    setDirectory(null);
    setSection("overview");
    setError("");
    setNotice("");
  }

  const sectionTitle: Record<AdminSection, string> = {
    overview: "Admin dashboard",
    applications: "Shop applications",
    customers: "Customer directory",
    partners: "Partner directory",
    businesses: "Business directory",
  };
  const directoryItems = directory?.items ?? [];
  const totalPages = directory ? Math.max(1, Math.ceil(directory.total / directory.pageSize)) : 1;

  return (
    <SafeAreaView style={[styles.safe, { backgroundColor: colors.background }]} edges={["top", "bottom"]}>
      <KeyboardAvoidingView
        style={styles.keyboardAvoiding}
        behavior={Platform.OS === "ios" ? "padding" : undefined}
      >
        <View style={[styles.container, { width: pageWidth(width) }]}>
          <BackLink label="GroomX" onPress={onBack} />

          {restoring ? (
            <ActivityIndicator color={colors.accent} />
          ) : token ? (
            <>
              <View style={[styles.headingRow, width < 480 && styles.headingRowCompact]}>
                <View style={styles.flex}>
                  <Text style={[styles.title, { color: colors.text }]}>{sectionTitle[section]}</Text>
                  <Text style={[styles.subtitle, { color: colors.muted }]}>
                    Approve shops and keep track of your GroomX community.
                  </Text>
                </View>
                <View style={[styles.headerActions, width < 480 && styles.headerActionsCompact]}>
                  <Pressable accessibilityRole="button" onPress={() => void refresh()} disabled={loading}>
                    <Text style={[styles.link, { color: colors.accent }]}>Refresh</Text>
                  </Pressable>
                  <Pressable accessibilityRole="button" onPress={() => void signOut()}>
                    <Text style={[styles.link, { color: colors.accent }]}>Sign out</Text>
                  </Pressable>
                </View>
              </View>
              <View style={[styles.globalSearchBox, { backgroundColor: colors.card, borderColor: colors.line }]}>
                <MaterialCommunityIcons name="magnify" size={20} color={colors.muted} />
                <TextInput
                  accessibilityLabel="Global admin search"
                  autoCapitalize="none"
                  onChangeText={(value) => {
                    setGlobalQuery(value);
                    if (!value.trim()) {
                      setGlobalResults(null);
                      setGlobalSearchError("");
                      setGlobalSearching(false);
                    } else {
                      setGlobalSearching(true);
                      setGlobalSearchError("");
                    }
                  }}
                  placeholder="Search customers, partners, shops, email, phone..."
                  placeholderTextColor={colors.muted}
                  style={[styles.globalSearchInput, { color: colors.text }]}
                  value={globalQuery}
                />
                {globalQuery ? (
                  <Pressable
                    accessibilityRole="button"
                    accessibilityLabel="Clear search"
                    hitSlop={8}
                    onPress={() => {
                      setGlobalQuery("");
                      setGlobalResults(null);
                      setGlobalSearchError("");
                      setGlobalSearching(false);
                    }}
                  >
                    <MaterialCommunityIcons name="close-circle-outline" size={20} color={colors.muted} />
                  </Pressable>
                ) : null}
              </View>
              {globalQuery.trim() ? (
                <View style={[styles.searchPanel, { backgroundColor: colors.card, borderColor: colors.line }]}>
                  {globalSearching ? (
                    <View style={styles.searchState}>
                      <ActivityIndicator color={colors.accent} />
                      <Text style={[styles.searchStateText, { color: colors.muted }]}>Searching...</Text>
                    </View>
                  ) : globalSearchError ? (
                    <Text style={styles.error}>{globalSearchError}</Text>
                  ) : globalResults &&
                    globalResults.customers.length === 0 &&
                    globalResults.partners.length === 0 &&
                    globalResults.businesses.length === 0 ? (
                    <View style={styles.searchState}>
                      <MaterialCommunityIcons name="database-search-outline" size={24} color={colors.muted} />
                      <Text style={[styles.searchStateText, { color: colors.muted }]}>No matching records found.</Text>
                    </View>
                  ) : globalResults ? (
                    <ScrollView
                      keyboardShouldPersistTaps="handled"
                      nestedScrollEnabled
                      showsVerticalScrollIndicator={false}
                      style={styles.searchResults}
                      contentContainerStyle={styles.searchResultsContent}
                    >
                      {globalResults.customers.length > 0 ? (
                        <View style={styles.searchGroup}>
                          <Text style={[styles.searchGroupTitle, { color: colors.text }]}>Customers</Text>
                          {globalResults.customers.map((customer) => (
                            <View key={`customer-${customer.id}`} style={[styles.searchCard, { borderColor: colors.line, backgroundColor: colors.surface }]}>
                              <View style={styles.searchCardHeading}>
                                <Text style={[styles.searchName, { color: colors.text }]}>{customer.name}</Text>
                                <Text style={[styles.searchCategory, { color: colors.accent, backgroundColor: colors.card }]}>CUSTOMER</Text>
                              </View>
                              <Text style={[styles.searchDetail, { color: colors.muted }]}>{customer.email}</Text>
                              <Text style={[styles.searchDetail, { color: colors.muted }]}>Phone: {customer.phone || "Not provided"}</Text>
                              <Text style={[styles.searchDetail, { color: colors.muted }]}>Registered {new Date(customer.createdAt).toLocaleDateString()}</Text>
                              <Pressable
                                accessibilityRole="button"
                                onPress={() => openSection("customers")}
                                style={[styles.searchAction, { borderColor: colors.line }]}
                              >
                                <Text style={[styles.searchActionText, { color: colors.accent }]}>View in Customers</Text>
                              </Pressable>
                            </View>
                          ))}
                        </View>
                      ) : null}
                      {globalResults.partners.length > 0 ? (
                        <View style={styles.searchGroup}>
                          <Text style={[styles.searchGroupTitle, { color: colors.text }]}>Partners</Text>
                          {globalResults.partners.map((partner) => (
                            <View key={`partner-${partner.id}`} style={[styles.searchCard, { borderColor: colors.line, backgroundColor: colors.surface }]}>
                              <View style={styles.searchCardHeading}>
                                <Text style={[styles.searchName, { color: colors.text }]}>{partner.name}</Text>
                                <Text style={[styles.searchCategory, { color: partner.isVerified ? colors.accent : colors.muted, backgroundColor: colors.card }]}>
                                  {partner.isVerified ? "VERIFIED PARTNER" : "PENDING PARTNER"}
                                </Text>
                              </View>
                              <Text style={[styles.searchDetail, { color: colors.muted }]}>{partner.email}</Text>
                              <Text style={[styles.searchDetail, { color: colors.muted }]}>Phone: {partner.phone || "Not provided"}</Text>
                              <Text style={[styles.searchDetail, { color: colors.muted }]}>Registered {new Date(partner.createdAt).toLocaleDateString()}</Text>
                              {!partner.isVerified ? (
                                <Pressable
                                  accessibilityRole="button"
                                  disabled={updatingPartnerId === partner.id}
                                  onPress={() => void approvePartner(partner)}
                                  style={[styles.searchAction, { borderColor: colors.accent }]}
                                >
                                  <Text style={[styles.searchActionText, { color: colors.accent }]}>
                                    {updatingPartnerId === partner.id ? "Approving..." : "Approve Partner"}
                                  </Text>
                                </Pressable>
                              ) : (
                                <Pressable
                                  accessibilityRole="button"
                                  onPress={() => openSection("partners")}
                                  style={[styles.searchAction, { borderColor: colors.line }]}
                                >
                                  <Text style={[styles.searchActionText, { color: colors.accent }]}>View in Partners</Text>
                                </Pressable>
                              )}
                            </View>
                          ))}
                        </View>
                      ) : null}
                      {globalResults.businesses.length > 0 ? (
                        <View style={styles.searchGroup}>
                          <Text style={[styles.searchGroupTitle, { color: colors.text }]}>Businesses</Text>
                          {globalResults.businesses.map((shop) => (
                            <View key={`business-${shop.id}`} style={[styles.searchCard, { borderColor: colors.line, backgroundColor: colors.surface }]}>
                              <View style={styles.searchCardHeading}>
                                <Text style={[styles.searchName, { color: colors.text }]}>{shop.name}</Text>
                                <Text style={[
                                  styles.searchCategory,
                                  {
                                    color: shop.status === "verified" ? colors.accent : shop.status === "pending" ? "#8A6517" : colors.muted,
                                    backgroundColor: colors.card,
                                  },
                                ]}>
                                  {shop.status.toUpperCase()}
                                </Text>
                              </View>
                              <Text style={[styles.searchDetail, { color: colors.muted }]}>Phone: {shop.phone || "Not provided"}</Text>
                              <Text style={[styles.searchDetail, { color: colors.muted }]}>{shop.address || [shop.city, shop.state].filter(Boolean).join(", ")}</Text>
                              <Text style={[styles.searchDetail, { color: colors.muted }]}>Owner: {shop.ownerName}{shop.ownerEmail ? ` · ${shop.ownerEmail}` : ""}</Text>
                              <Text style={[styles.searchDetail, { color: colors.muted }]}>Registered {new Date(shop.createdAt).toLocaleDateString()}</Text>
                              {shop.status === "pending" ? (
                                confirmRejectShopId === shop.id ? (
                                  <View style={styles.searchActionRow}>
                                    <Pressable
                                      accessibilityRole="button"
                                      disabled={rejectingShopId === shop.id}
                                      onPress={() => void rejectSearchShop(shop.id, shop.name)}
                                      style={[styles.searchAction, { borderColor: "#B42318" }]}
                                    >
                                      <Text style={[styles.searchActionText, { color: "#B42318" }]}>Confirm reject</Text>
                                    </Pressable>
                                    <Pressable
                                      accessibilityRole="button"
                                      onPress={() => setConfirmRejectShopId("")}
                                      style={[styles.searchAction, { borderColor: colors.line }]}
                                    >
                                      <Text style={[styles.searchActionText, { color: colors.text }]}>Cancel</Text>
                                    </Pressable>
                                  </View>
                                ) : (
                                  <View style={styles.searchActionRow}>
                                    <Pressable
                                      accessibilityRole="button"
                                      disabled={updatingShopId === shop.id}
                                      onPress={() => void approveSearchShop(shop.id, shop.name)}
                                      style={[styles.searchAction, { borderColor: colors.accent }]}
                                    >
                                      <Text style={[styles.searchActionText, { color: colors.accent }]}>
                                        {updatingShopId === shop.id ? "Approving..." : "Approve"}
                                      </Text>
                                    </Pressable>
                                    <Pressable
                                      accessibilityRole="button"
                                      onPress={() => setConfirmRejectShopId(shop.id)}
                                      style={[styles.searchAction, { borderColor: "#B42318" }]}
                                    >
                                      <Text style={[styles.searchActionText, { color: "#B42318" }]}>Reject</Text>
                                    </Pressable>
                                  </View>
                                )
                              ) : (
                                <Pressable
                                  accessibilityRole="button"
                                  onPress={() => openSection("businesses")}
                                  style={[styles.searchAction, { borderColor: colors.line }]}
                                >
                                  <Text style={[styles.searchActionText, { color: colors.accent }]}>View in Businesses</Text>
                                </Pressable>
                              )}
                            </View>
                          ))}
                        </View>
                      ) : null}
                    </ScrollView>
                  ) : null}
                </View>
              ) : null}
              <View style={styles.tabsWrapper}>
                <ScrollView
                  ref={tabScrollRef}
                  horizontal
                  showsHorizontalScrollIndicator={false}
                  contentContainerStyle={styles.tabs}
                  style={styles.tabsViewport}
                  nestedScrollEnabled
                >
                  {sections.map((item) => (
                    <Pressable
                      key={item.id}
                      accessibilityRole="button"
                      onPress={() => openSection(item.id)}
                      style={[
                        styles.tab,
                        { borderColor: colors.line, backgroundColor: colors.card },
                        section === item.id && { borderColor: colors.accent, backgroundColor: colors.accent },
                      ]}
                    >
                      <MaterialCommunityIcons
                        name={item.icon}
                        size={16}
                        color={section === item.id ? colors.accentText : colors.muted}
                      />
                      <Text style={[
                        styles.tabText,
                        { color: colors.text },
                        section === item.id && { color: colors.accentText },
                      ]} numberOfLines={1}>
                        {item.label}
                      </Text>
                    </Pressable>
                  ))}
                </ScrollView>
              </View>

              {error ? <Text style={styles.error}>{error}</Text> : null}
              {notice ? <Text style={[styles.notice, { color: colors.accent }]}>{notice}</Text> : null}
              {loading ? <ActivityIndicator color={colors.accent} /> : null}

              {section === "overview" ? (
                <ScrollView contentContainerStyle={styles.list} showsVerticalScrollIndicator={false}>
                  <View style={[styles.hero, { backgroundColor: colors.surface, borderColor: colors.line }]}>
                    <View style={[styles.heroIcon, { backgroundColor: colors.accent }]}>
                      <MaterialCommunityIcons name="view-dashboard-outline" size={25} color={colors.accentText} />
                    </View>
                    <View style={styles.flex}>
                      <Text style={[styles.eyebrow, { color: colors.accent }]}>GROOMX CONTROL CENTER</Text>
                      <Text style={[styles.heroTitle, { color: colors.text }]}>Your marketplace at a glance</Text>
                      <Text style={[styles.heroText, { color: colors.muted }]}>
                        Review applications, monitor registrations, and see which businesses are live.
                      </Text>
                    </View>
                  </View>

                  <Text style={[styles.sectionTitle, { color: colors.text }]}>Community overview</Text>
                  <View style={styles.statsGrid}>
                    {[
                      { label: "Total customers", value: summary?.customers ?? 0, icon: "account-group-outline" as const, target: "customers" as const },
                      { label: "Total partners", value: summary?.partners ?? 0, icon: "account-tie-outline" as const, target: "partners" as const },
                      { label: "Businesses", value: summary?.businesses ?? 0, icon: "storefront-outline" as const, target: "businesses" as const },
                      { label: "Approved & live", value: summary?.verifiedBusinesses ?? 0, icon: "check-circle-outline" as const, target: "businesses" as const },
                      { label: "Awaiting review", value: summary?.pendingBusinesses ?? 0, icon: "clock-outline" as const, target: "applications" as const },
                      { label: "Needs attention", value: summary?.rejectedBusinesses ?? 0, icon: "alert-circle-outline" as const, target: "businesses" as const },
                    ].map((item) => (
                      <Pressable
                        key={item.label}
                        onPress={() => openSection(item.target)}
                        style={[styles.statCard, { backgroundColor: colors.card, borderColor: colors.line }]}
                      >
                        <View style={[styles.statIcon, { backgroundColor: colors.surface }]}>
                          <MaterialCommunityIcons name={item.icon} size={19} color={colors.accent} />
                        </View>
                        <Text style={[styles.statValue, { color: colors.text }]}>{item.value.toLocaleString()}</Text>
                        <Text style={[styles.statLabel, { color: colors.muted }]}>{item.label}</Text>
                      </Pressable>
                    ))}
                  </View>

                  <View style={styles.sectionHeading}>
                    <Text style={[styles.sectionTitle, styles.flex, { color: colors.text }]}>Needs your review</Text>
                    <Pressable onPress={() => openSection("applications")}>
                      <Text style={[styles.link, { color: colors.accent }]}>View all</Text>
                    </Pressable>
                  </View>
                  {shops.length === 0 ? (
                    <View style={[styles.emptyCard, { backgroundColor: colors.card, borderColor: colors.line }]}>
                      <MaterialCommunityIcons name="check-circle-outline" size={22} color={colors.accent} />
                      <Text style={[styles.emptyText, { color: colors.muted }]}>All caught up — no pending shop applications.</Text>
                    </View>
                  ) : shops.slice(0, 3).map((shop) => (
                    <View key={shop.id} style={[styles.compactCard, { backgroundColor: colors.card, borderColor: colors.line }]}>
                      <View style={styles.sectionHeading}>
                        <Text style={[styles.shopName, styles.flex, { color: colors.text }]}>{shop.name}</Text>
                        <Text style={[styles.badge, { color: colors.accent, backgroundColor: colors.surface }]}>PENDING</Text>
                      </View>
                      <Text style={[styles.detail, { color: colors.muted }]}>{shop.city}, {shop.state} · {shop.owner.name}</Text>
                    </View>
                  ))}

                </ScrollView>
              ) : null}

              {section === "applications" ? (
                <ScrollView contentContainerStyle={styles.list} showsVerticalScrollIndicator={false}>
                  {partnerApplications.length > 0 ? (
                    <>
                      <Text style={[styles.sectionTitle, { color: colors.text }]}>Partner access applications</Text>
                      {partnerApplications.map((partner) => (
                        <View key={`partner-${partner.id}`} style={[styles.card, { backgroundColor: colors.card, borderColor: colors.line }]}>
                          <View style={styles.sectionHeading}>
                            <Text style={[styles.shopName, styles.flex, { color: colors.text }]}>{partner.name}</Text>
                            <Text style={[styles.badge, { color: colors.muted, backgroundColor: colors.surface }]}>PENDING</Text>
                          </View>
                          <Text style={[styles.detail, { color: colors.muted }]}>
                            {partner.email} · {partner.phone}
                          </Text>
                          <Text style={[styles.detail, { color: colors.muted }]}>
                            {partner.shopCount ?? 0} shop application{partner.shopCount === 1 ? "" : "s"} · Submitted {new Date(partner.createdAt).toLocaleDateString()}
                          </Text>
                          <Pressable
                            accessibilityRole="button"
                            onPress={() => void approvePartner(partner)}
                            disabled={updatingPartnerId === partner.id}
                            style={[styles.approveButton, { backgroundColor: colors.accent }, updatingPartnerId === partner.id && styles.disabled]}
                          >
                            <Text style={[styles.approveText, { color: colors.accentText }]}>
                              {updatingPartnerId === partner.id ? "Approving..." : "Approve partner access"}
                            </Text>
                          </Pressable>
                        </View>
                      ))}
                    </>
                  ) : null}
                  <Text style={[styles.sectionTitle, { color: colors.text }]}>Shop applications</Text>
                  {shops.length === 0 && !loading ? (
                    <View style={[styles.emptyCard, { backgroundColor: colors.card, borderColor: colors.line }]}>
                      <MaterialCommunityIcons name="check-circle-outline" size={22} color={colors.accent} />
                      <Text style={[styles.emptyText, { color: colors.muted }]}>There are no pending applications.</Text>
                    </View>
                  ) : null}
                  {shops.map((shop) => (
                    <View key={shop.id} style={[styles.card, { backgroundColor: colors.card, borderColor: colors.line }]}>
                      <View style={styles.sectionHeading}>
                        <Text style={[styles.shopName, styles.flex, { color: colors.text }]}>{shop.name}</Text>
                        <Text style={[styles.badge, { color: colors.accent, backgroundColor: colors.surface }]}>PENDING</Text>
                      </View>
                      <Text style={[styles.detail, { color: colors.muted }]}>
                        Submitted {new Date(shop.submittedAt).toLocaleDateString()}
                      </Text>
                      <Text style={[styles.sectionLabel, { color: colors.text }]}>Applicant</Text>
                      <Text style={[styles.detail, { color: colors.muted }]}>
                        {shop.owner.name} · {shop.owner.email} · {shop.owner.phone}
                      </Text>
                      <Text style={[styles.sectionLabel, { color: colors.text }]}>Business details</Text>
                      <Text style={[styles.detail, { color: colors.muted }]}>
                        {shop.description || "No description"}{"\n"}
                        {shop.address}, {shop.area}, {shop.city}, {shop.state} {shop.postalCode}{"\n"}
                        Contact: {shop.phone} · Category: {shop.category}{"\n"}
                        Starting price: ₹{shop.priceFrom} · Simultaneous bookings: {shop.bookingCapacity}{"\n"}
                        Location: {shop.latitude}, {shop.longitude}
                      </Text>
                      {shop.photoUrls.length > 0 || shop.photoUrl ? (
                        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.photoRow}>
                          {(shop.photoUrls.length > 0 ? shop.photoUrls : [shop.photoUrl]).map((photoUrl, index) => (
                            <Image
                              key={`${shop.id}-photo-${index}`}
                              source={{ uri: photoUrl ?? undefined }}
                              accessibilityLabel={`${shop.name} shop photo ${index + 1}`}
                              style={styles.applicationPhoto}
                            />
                          ))}
                        </ScrollView>
                      ) : null}
                      <Text style={[styles.sectionLabel, { color: colors.text }]}>Services</Text>
                      {shop.services.map((service, index) => (
                        <Text key={`${shop.id}-service-${index}`} style={[styles.detail, { color: colors.muted }]}>
                          {service.name} · {service.minutes} min · ₹{service.price} · {service.audiences.join(", ")}
                        </Text>
                      ))}
                      <Text style={[styles.sectionLabel, { color: colors.text }]}>Opening hours</Text>
                      {shop.openingHours.map((hours) => (
                        <Text key={`${shop.id}-${hours.day}`} style={[styles.detail, { color: colors.muted }]}>
                          {hours.day}: {hours.open ? `${hours.opensAt}–${hours.closesAt}` : "Closed"}
                        </Text>
                      ))}
                      <Pressable
                        accessibilityRole="button"
                        onPress={() => void approve(shop)}
                        disabled={updatingShopId === shop.id}
                        style={[styles.approveButton, { backgroundColor: colors.accent }, updatingShopId === shop.id && styles.disabled]}
                      >
                        <Text style={[styles.approveText, { color: colors.accentText }]}>
                          {updatingShopId === shop.id ? "Approving..." : "Approve & publish"}
                        </Text>
                      </Pressable>
                      {!shop.owner.isVerified ? (
                        <Pressable
                          accessibilityRole="button"
                          onPress={() => void approvePartner({
                            id: shop.owner.id,
                            name: shop.owner.name,
                            email: shop.owner.email,
                            phone: shop.owner.phone,
                            createdAt: shop.submittedAt,
                            isVerified: false,
                          })}
                          disabled={updatingPartnerId === shop.owner.id}
                          style={[styles.approveButton, { backgroundColor: colors.accent }, updatingPartnerId === shop.owner.id && styles.disabled]}
                        >
                          <Text style={[styles.approveText, { color: colors.accentText }]}>
                            {updatingPartnerId === shop.owner.id ? "Approving..." : "Approve partner access"}
                          </Text>
                        </Pressable>
                      ) : null}
                    </View>
                  ))}
                </ScrollView>
              ) : null}

              {section === "customers" || section === "partners" || section === "businesses" ? (
                <ScrollView contentContainerStyle={styles.list} showsVerticalScrollIndicator={false}>
                  <Text style={[styles.directoryCount, { color: colors.muted }]}>
                    {directory ? `${directory.total.toLocaleString()} registered ${section}` : `Loading ${section}...`}
                  </Text>
                  {directoryItems.length === 0 && !loading ? (
                    <View style={[styles.emptyCard, { backgroundColor: colors.card, borderColor: colors.line }]}>
                      <Text style={[styles.emptyText, { color: colors.muted }]}>No {section} to show yet.</Text>
                    </View>
                  ) : null}
                  {directoryItems.map((item) => (
                    <View key={item.id} style={[styles.card, { backgroundColor: colors.card, borderColor: colors.line }]}>
                      <View style={styles.sectionHeading}>
                        <Text style={[styles.shopName, styles.flex, { color: colors.text }]}>{item.name}</Text>
                        {"status" in item ? (
                          <Text style={[
                            styles.badge,
                            { color: item.status === "verified" ? colors.accent : colors.muted, backgroundColor: colors.surface },
                          ]}>
                            {item.status === "verified" ? "APPROVED" : item.status.toUpperCase()}
                          </Text>
                        ) : section === "partners" && "isVerified" in item ? (
                          <Text style={[
                            styles.badge,
                            { color: item.isVerified ? colors.accent : colors.muted, backgroundColor: colors.surface },
                          ]}>
                            {item.isVerified ? "VERIFIED" : "NOT VERIFIED"}
                          </Text>
                        ) : null}
                        {section === "partners" && "isVerified" in item && !item.isVerified ? (
                          <Pressable
                            accessibilityRole="button"
                            onPress={() => void approvePartner(item)}
                            disabled={updatingPartnerId === item.id}
                            style={[
                              styles.approveButton,
                              { backgroundColor: colors.accent },
                              updatingPartnerId === item.id && styles.disabled,
                            ]}
                          >
                            <Text style={[styles.approveText, { color: colors.accentText }]}>
                              {updatingPartnerId === item.id ? "Approving..." : "Approve partner"}
                            </Text>
                          </Pressable>
                        ) : null}
                      </View>
                      {"status" in item ? (
                        <>
                          <Text style={[styles.detail, { color: colors.muted }]}>{item.city}, {item.state}</Text>
                          <Text style={[styles.detail, { color: colors.muted }]}>
                            Partner: {item.ownerName}{item.ownerEmail ? ` · ${item.ownerEmail}` : ""}
                          </Text>
                          <Text style={[styles.detail, { color: colors.muted }]}>
                            {item.ownerPhone ? `Phone: ${item.ownerPhone} · ` : ""}Added {new Date(item.createdAt).toLocaleDateString()}
                          </Text>
                        </>
                      ) : (
                        <>
                          <Text style={[styles.detail, { color: colors.muted }]}>{item.email}</Text>
                          <Text style={[styles.detail, { color: colors.muted }]}>Phone: {item.phone}</Text>
                          <Text style={[styles.detail, { color: colors.muted }]}>
                            Registered {new Date(item.createdAt).toLocaleDateString()}
                          </Text>
                        </>
                      )}
                    </View>
                  ))}
                  {directory ? (
                    <View style={styles.pagination}>
                      <Pressable
                        accessibilityRole="button"
                        onPress={() => void loadDirectory(token, section, page - 1)}
                        disabled={page <= 1 || loading}
                        style={[styles.pageButton, { borderColor: colors.line }, (page <= 1 || loading) && styles.disabled]}
                      >
                        <Text style={[styles.pageButtonText, { color: colors.text }]}>Previous</Text>
                      </Pressable>
                      <Text style={[styles.pageLabel, { color: colors.muted }]}>Page {page} of {totalPages}</Text>
                      <Pressable
                        accessibilityRole="button"
                        onPress={() => void loadDirectory(token, section, page + 1)}
                        disabled={page >= totalPages || loading}
                        style={[styles.pageButton, { borderColor: colors.line }, (page >= totalPages || loading) && styles.disabled]}
                      >
                        <Text style={[styles.pageButtonText, { color: colors.text }]}>Next</Text>
                      </Pressable>
                    </View>
                  ) : null}
                </ScrollView>
              ) : null}
            </>
          ) : (
            <View style={styles.login}>
              <Text style={[styles.title, { color: colors.text }]}>Admin dashboard sign-in required</Text>
              <Text style={[styles.subtitle, { color: colors.muted }]}>
                Use the unified GroomX login to access an existing admin account.
              </Text>
              {error ? <Text style={styles.error}>{error}</Text> : null}
              <Pressable
                accessibilityRole="button"
                onPress={onRequestLogin}
                style={[styles.approveButton, { backgroundColor: colors.accent }]}
              >
                <Text style={[styles.approveText, { color: colors.accentText }]}>Go to login</Text>
              </Pressable>
            </View>
          )}
        </View>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1 },
  keyboardAvoiding: { flex: 1 },
  container: {
    flex: 1,
    paddingHorizontal: 20,
    paddingTop: 12,
    alignSelf: "center",
  },
  headingRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    marginTop: 12,
  },
  headingRowCompact: {
    alignItems: "flex-start",
    flexDirection: "column",
  },
  headerActions: { alignItems: "flex-end", flexDirection: "row", gap: 12 },
  headerActionsCompact: { alignItems: "center", alignSelf: "stretch", justifyContent: "flex-start" },
  flex: { flex: 1 },
  title: { fontSize: 24, fontWeight: "800" },
  subtitle: { fontSize: 14, lineHeight: 20, marginTop: 5 },
  link: { fontSize: 14, fontWeight: "700" },
  globalSearchBox: {
    alignItems: "center",
    borderRadius: 14,
    borderWidth: 1,
    flexDirection: "row",
    gap: 8,
    minHeight: 48,
    paddingHorizontal: 12,
  },
  globalSearchInput: {
    flex: 1,
    fontSize: 14,
    minHeight: 46,
  },
  searchPanel: {
    borderRadius: 14,
    borderWidth: 1,
    marginTop: 10,
    maxHeight: 330,
    overflow: "hidden",
  },
  searchResults: {
    maxHeight: 330,
  },
  searchResultsContent: {
    gap: 14,
    padding: 12,
  },
  searchState: {
    alignItems: "center",
    gap: 8,
    justifyContent: "center",
    minHeight: 110,
  },
  searchStateText: {
    fontSize: 13,
  },
  searchGroup: {
    gap: 8,
  },
  searchGroupTitle: {
    fontSize: 16,
    fontWeight: "800",
  },
  searchCard: {
    borderRadius: 12,
    borderWidth: 1,
    gap: 3,
    padding: 12,
  },
  searchCardHeading: {
    alignItems: "center",
    flexDirection: "row",
    gap: 8,
  },
  searchName: {
    flex: 1,
    fontSize: 15,
    fontWeight: "800",
  },
  searchCategory: {
    borderRadius: 999,
    fontSize: 9,
    fontWeight: "800",
    overflow: "hidden",
    paddingHorizontal: 7,
    paddingVertical: 4,
  },
  searchDetail: {
    fontSize: 12,
    lineHeight: 17,
  },
  searchActionRow: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 8,
  },
  searchAction: {
    alignSelf: "flex-start",
    borderRadius: 999,
    borderWidth: 1,
    marginTop: 6,
    paddingHorizontal: 10,
    paddingVertical: 7,
  },
  searchActionText: {
    fontSize: 12,
    fontWeight: "800",
  },
  tabsWrapper: {
    height: 62,
    marginBottom: 8,
    overflow: "visible",
    position: "relative",
    zIndex: 20,
  },
  tabsViewport: {
    flexGrow: 0,
    height: 62,
    overflow: "visible",
  },
  tabs: {
    alignItems: "center",
    flexDirection: "row",
    gap: 8,
    height: 62,
    paddingVertical: 9,
  },
  tab: {
    alignItems: "center",
    borderWidth: 1,
    borderRadius: 999,
    flexDirection: "row",
    gap: 6,
    height: 44,
    justifyContent: "center",
    minWidth: 118,
    flexShrink: 0,
    paddingHorizontal: 12,
  },
  tabText: { fontSize: 13, fontWeight: "700" },
  login: { gap: 12, marginTop: 28 },
  list: { gap: 12, paddingBottom: 28 },
  hero: {
    alignItems: "center",
    borderWidth: 1,
    borderRadius: 18,
    flexDirection: "row",
    gap: 14,
    padding: 16,
  },
  heroIcon: {
    alignItems: "center",
    borderRadius: 15,
    height: 48,
    justifyContent: "center",
    width: 48,
  },
  eyebrow: { fontSize: 10, fontWeight: "800", letterSpacing: 1 },
  heroTitle: { fontSize: 17, fontWeight: "800", marginTop: 3 },
  heroText: { fontSize: 12, lineHeight: 17, marginTop: 3 },
  sectionTitle: { fontSize: 17, fontWeight: "800" },
  statsGrid: { flexDirection: "row", flexWrap: "wrap", gap: 10 },
  statCard: {
    borderWidth: 1,
    borderRadius: 14,
    flexBasis: "30%",
    flexGrow: 1,
    minHeight: 105,
    padding: 12,
  },
  statIcon: {
    alignItems: "center",
    borderRadius: 9,
    height: 30,
    justifyContent: "center",
    marginBottom: 7,
    width: 30,
  },
  statValue: { fontSize: 21, fontWeight: "800" },
  statLabel: { fontSize: 11, marginTop: 2 },
  sectionHeading: { alignItems: "center", flexDirection: "row", gap: 8 },
  compactCard: { borderWidth: 1, borderRadius: 14, gap: 4, padding: 13 },
  card: { borderWidth: 1, borderRadius: 14, gap: 7, padding: 14 },
  shopName: { fontSize: 17, fontWeight: "800" },
  badge: { borderRadius: 999, fontSize: 10, fontWeight: "800", overflow: "hidden", paddingHorizontal: 9, paddingVertical: 5 },
  detail: { fontSize: 13, lineHeight: 19 },
  sectionLabel: { fontSize: 14, fontWeight: "700", marginTop: 5 },
  photoRow: { gap: 8, paddingVertical: 4 },
  applicationPhoto: { borderRadius: 10, height: 110, width: 140 },
  emptyCard: { alignItems: "center", borderWidth: 1, borderRadius: 14, flexDirection: "row", gap: 10, padding: 14 },
  emptyText: { flex: 1, fontSize: 14, lineHeight: 20 },
  directoryCount: { fontSize: 13, fontWeight: "600" },
  pagination: { alignItems: "center", flexDirection: "row", justifyContent: "space-between", paddingVertical: 6 },
  pageButton: { borderWidth: 1, borderRadius: 10, paddingHorizontal: 13, paddingVertical: 9 },
  pageButtonText: { fontSize: 13, fontWeight: "700" },
  pageLabel: { fontSize: 13 },
  error: { color: "#9B2C2C", fontSize: 14, lineHeight: 20, marginVertical: 5 },
  notice: { fontSize: 14, lineHeight: 20, marginVertical: 5 },
  approveButton: {
    alignItems: "center",
    borderRadius: 12,
    justifyContent: "center",
    marginTop: 10,
    minHeight: 48,
    paddingHorizontal: 16,
  },
  approveText: { fontSize: 15, fontWeight: "700" },
  disabled: { opacity: 0.5 },
});
