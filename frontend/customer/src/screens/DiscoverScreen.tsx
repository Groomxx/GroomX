import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  ActivityIndicator,
  BackHandler,
  Image,
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  type ScrollViewInstance,
  Text,
  TextInput,
  View,
  useWindowDimensions,
} from "react-native";
import { MaterialCommunityIcons } from "@expo/vector-icons";
import * as Location from "expo-location";
import { useVideoPlayer, VideoView } from "expo-video";
import { SafeAreaView } from "react-native-safe-area-context";
import { getUserFacingError } from "../../../shared/api";
import { heroSlides, professionals, type LookSection } from "../data/home";
import { searchHome, type HomeSearch } from "../data/search";
import {
  categories,
  type Category,
  type CategoryId,
  type Shop,
} from "../data/shops";
import { ShopCard } from "../components/ShopCard";
import { ShopReviewsModal } from "../components/ShopReviewsModal";
import { columnWidth, contentWidth, pageWidth } from "../ui/layout";
import { useTheme, type AppColors } from "../ui/theme";
import {
  deleteCustomerNotification,
  deletePartnerNotification,
  getCustomerNotifications,
  getPartnerNotifications,
  markAllCustomerNotificationsRead,
  markAllPartnerNotificationsRead,
  markCustomerNotificationsRead,
  markPartnerNotificationsRead,
  subscribeGroomXNotifications,
  type GroomXNotification,
} from "../../../shared/notifications";
import { formatUnreadNotificationCount } from "../../../shared/notificationUi";
import { getCustomerAccountProfile } from "../data/account";
import { getPartnerAccount } from "../../../partner/lib/partner-api";

type DiscoverScreenProps = {
  customerName: string | null;
  customerPhotoUrl: string | null;
  customerActivitySummary: { unreadNotifications: number; activeBookings: number } | null;
  partnerName: string | null;
  unreadNotifications: number;
  notificationToken: string | null;
  notificationRole: "customer" | "partner" | null;
  onOpenCustomerLogin: () => void;
  onOpenAbout: () => void;
  onOpenAccount: () => void;
  onOpenPartnerDashboard: () => void;
  onUnreadChange: (count: number) => void;
  onOpenNotification: (item: GroomXNotification) => void;
  onOpenCategory: (category: Category) => void;
  onOpenShop: (shop: Shop) => void;
  shops: Shop[];
  shopLoadError: string;
  shopsLoading: boolean;
};

const serviceIcons: Record<CategoryId, keyof typeof MaterialCommunityIcons.glyphMap> = {
  haircut: "content-cut",
  beard: "face-man-shimmer",
  massage: "spa",
  spa: "flower-tulip",
};

function useDiscoverStyles() {
  const { colors } = useTheme();
  return useMemo(() => createDiscoverStyles(colors), [colors]);
}

export function DiscoverScreen({
  customerName,
  customerPhotoUrl,
  customerActivitySummary,
  partnerName,
  unreadNotifications,
  notificationToken,
  notificationRole,
  onOpenCustomerLogin,
  onOpenAbout,
  onOpenAccount,
  onOpenPartnerDashboard,
  onUnreadChange,
  onOpenNotification,
  onOpenCategory,
  onOpenShop,
  shops: shopSource,
  shopLoadError,
  shopsLoading,
}: DiscoverScreenProps) {
  const { colors, toggle } = useTheme();
  const styles = useDiscoverStyles();
  const { width } = useWindowDimensions();
  const [aboutHovered, setAboutHovered] = useState(false);
  const [failedAvatarUrl, setFailedAvatarUrl] = useState<string | null>(null);
  const frame = pageWidth(width);
  const inner = contentWidth(width);
  const [query, setQuery] = useState("");
  const [tab, setTab] = useState<"home" | "explore">("home");
  const [heroIndex, setHeroIndex] = useState(0);
  const [highlight, setHighlight] = useState<string | null>(null);
  const [detectedLocation, setDetectedLocation] = useState("");
  const [locationLoading, setLocationLoading] = useState(false);
  const [locationError, setLocationError] = useState("");
  const [reviewShop, setReviewShop] = useState<Shop | null>(null);
  const [notificationOpen, setNotificationOpen] = useState(false);
  const [notifications, setNotifications] = useState<GroomXNotification[]>([]);
  const [notificationLoading, setNotificationLoading] = useState(false);
  const [notificationError, setNotificationError] = useState("");
  const needle = query.trim().toLowerCase();
  const found = searchHome(needle, shopSource);
  const visibleCategories = found.categories;
  const visibleShops = found.shops;
  const visiblePros = found.professionals;
  const visibleLooks = found.looks;
  const visibleHighlights = found.highlights;
  const searching = needle.length > 0;

  useEffect(() => {
    if (tab !== "explore") {
      return;
    }
    const subscription = BackHandler.addEventListener("hardwareBackPress", () => {
      setTab("home");
      return true;
    });
    return () => subscription.remove();
  }, [tab]);

  function openCategory(id: CategoryId) {
    const category = categories.find((item) => item.id === id);
    if (category) {
      onOpenCategory(category);
    }
  }

  const loadNotifications = useCallback(async (forceLoading = false) => {
    if (!notificationToken || !notificationRole) return;
    if (forceLoading) setNotificationLoading(true);
    setNotificationError("");
    try {
      const result = notificationRole === "customer"
        ? await getCustomerNotifications(notificationToken)
        : await getPartnerNotifications(notificationToken);
      setNotifications(result.notifications);
      onUnreadChange(result.notifications.filter((item) => !item.isRead).length);
    } catch (reason) {
      setNotificationError(getUserFacingError(reason, "Could not load notifications."));
    } finally {
      if (forceLoading) setNotificationLoading(false);
    }
  }, [notificationToken, notificationRole, onUnreadChange]);

  useEffect(() => {
    if (!notificationOpen || !notificationToken || !notificationRole) return;
    const timer = setInterval(() => {
      void loadNotifications(false);
    }, 15000);
    return () => clearInterval(timer);
  }, [notificationOpen, notificationToken, notificationRole, loadNotifications]);

  useEffect(() => {
    if (!notificationOpen || !notificationToken || !notificationRole) return;
    let active = true;
    let unsubscribe: () => void = () => {};
    const subscribe = async () => {
      try {
        const profile = notificationRole === "customer"
          ? await getCustomerAccountProfile(notificationToken)
          : (await getPartnerAccount(notificationToken)).account;
        if (!active) return;
        unsubscribe = subscribeGroomXNotifications(profile.id, () => {
          void loadNotifications(false);
        });
      } catch {
        // The panel still uses the polling fallback and displays API errors.
      }
    };
    void subscribe();
    return () => {
      active = false;
      unsubscribe();
    };
  }, [notificationOpen, notificationToken, notificationRole, loadNotifications]);

  async function openNotificationPanel() {
    setNotificationOpen(true);
    await loadNotifications(true);
  }

  async function markNotificationRead(item: GroomXNotification) {
    if (!notificationToken || !notificationRole || item.isRead) return;
    const previous = notifications;
    const optimistic = notifications.map((notification) =>
      notification.id === item.id
        ? { ...notification, isRead: true, readAt: new Date().toISOString() }
        : notification,
    );
    setNotifications(optimistic);
    onUnreadChange(optimistic.filter((notification) => !notification.isRead).length);
    try {
      if (notificationRole === "customer") {
        await markCustomerNotificationsRead(notificationToken, [item.id]);
      } else {
        await markPartnerNotificationsRead(notificationToken, [item.id]);
      }
    } catch (reason) {
      setNotifications(previous);
      onUnreadChange(previous.filter((notification) => !notification.isRead).length);
      setNotificationError(getUserFacingError(reason, "Could not update the notification."));
    }
  }

  async function markAllNotificationsRead() {
    if (!notificationToken || !notificationRole) return;
    const previous = notifications;
    const optimistic = notifications.map((notification) => ({
      ...notification,
      isRead: true,
      readAt: notification.readAt ?? new Date().toISOString(),
    }));
    setNotifications(optimistic);
    onUnreadChange(0);
    try {
      if (notificationRole === "customer") {
        await markAllCustomerNotificationsRead(notificationToken);
      } else {
        await markAllPartnerNotificationsRead(notificationToken);
      }
    } catch (reason) {
      setNotifications(previous);
      onUnreadChange(previous.filter((notification) => !notification.isRead).length);
      setNotificationError(getUserFacingError(reason, "Could not mark notifications as read."));
    }
  }

  async function deleteNotification(item: GroomXNotification) {
    if (!notificationToken || !notificationRole) return;
    const previous = notifications;
    const optimistic = notifications.filter((notification) => notification.id !== item.id);
    setNotifications(optimistic);
    onUnreadChange(optimistic.filter((notification) => !notification.isRead).length);
    try {
      if (notificationRole === "customer") {
        await deleteCustomerNotification(notificationToken, item.id);
      } else {
        await deletePartnerNotification(notificationToken, item.id);
      }
    } catch (reason) {
      setNotifications(previous);
      onUnreadChange(previous.filter((notification) => !notification.isRead).length);
      setNotificationError(getUserFacingError(reason, "Could not delete the notification."));
    }
  }

  async function detectLocation() {
    setLocationError("");
    setLocationLoading(true);
    try {
      const permission = await Location.requestForegroundPermissionsAsync();
      if (permission.status !== "granted") {
        setLocationError("Location access was denied. You can still search manually.");
        return;
      }
      const current = await Location.getCurrentPositionAsync({
        accuracy: Location.Accuracy.Balanced,
      });
      const addresses = await Location.reverseGeocodeAsync(current.coords);
      const address = addresses[0];
      const city = [
        address?.city,
        address?.subregion,
        address?.district,
        address?.region,
      ].find((part): part is string => Boolean(part?.trim()));
      const locationName = city?.trim() || "Nearby city unavailable";
      setDetectedLocation(locationName);
      setQuery(city?.trim() ?? "");
    } catch (reason) {
      setLocationError(getUserFacingError(reason, "Could not detect your location. Please try again or search manually."));
    } finally {
      setLocationLoading(false);
    }
  }

  return (
    <SafeAreaView style={styles.safe} edges={["top"]}>
      <View style={[styles.frame, { width: frame }]}>
        <ScrollView
          showsVerticalScrollIndicator={false}
          contentContainerStyle={styles.scroll}
          keyboardShouldPersistTaps="handled"
        >
          <View style={styles.header}>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={
                customerName
                  ? "Open customer account"
                  : partnerName
                    ? "Open Partner Dashboard"
                    : undefined
              }
              style={styles.identity}
              disabled={!customerName && !partnerName}
              onPress={customerName ? onOpenAccount : onOpenPartnerDashboard}
            >
              <View style={styles.avatar}>
                {customerName && customerPhotoUrl && failedAvatarUrl !== customerPhotoUrl ? (
                  <Image
                    accessibilityLabel="Customer profile photo"
                    onError={() => setFailedAvatarUrl(customerPhotoUrl)}
                    resizeMode="cover"
                    source={{ uri: customerPhotoUrl, cache: "force-cache" }}
                    style={styles.avatarImage}
                  />
                ) : (
                  <MaterialCommunityIcons name="account" size={22} color={colors.accent} />
                )}
              </View>
              <View>
                <Text style={styles.welcome}>
                  {customerName || partnerName ? "Welcome back" : "GroomX welcomes you"}
                </Text>
                <Text style={styles.guest}>{customerName ?? partnerName ?? "Guest User"}</Text>
                {customerName && customerActivitySummary &&
                (customerActivitySummary.unreadNotifications > 0 || customerActivitySummary.activeBookings > 0) ? (
                  <Text style={styles.activitySummary}>
                    {customerActivitySummary.unreadNotifications > 0
                      ? `${customerActivitySummary.unreadNotifications} unread`
                      : ""}
                    {customerActivitySummary.unreadNotifications > 0 && customerActivitySummary.activeBookings > 0
                      ? " · "
                      : ""}
                    {customerActivitySummary.activeBookings > 0
                      ? `${customerActivitySummary.activeBookings} active booking${customerActivitySummary.activeBookings === 1 ? "" : "s"}`
                      : ""}
                  </Text>
                ) : null}
              </View>
            </Pressable>
            <View style={styles.headerActions}>
              {!customerName && !partnerName ? (
                <Pressable
                  accessibilityRole="button"
                  onPress={onOpenCustomerLogin}
                  style={styles.headerActionButton}
                >
                  <Text style={styles.headerActionButtonText}>Login</Text>
                </Pressable>
              ) : null}
              {(customerName || partnerName) ? (
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel={`${formatUnreadNotificationCount(unreadNotifications) || "0"} unread notifications`}
                  onPress={() => void openNotificationPanel()}
                  style={styles.bell}
                  hitSlop={8}
                >
                  <MaterialCommunityIcons name="bell-outline" size={20} color={colors.text} />
                  {unreadNotifications > 0 ? (
                    <View style={styles.notificationBadge}>
                      <Text style={styles.notificationBadgeText}>
                        {formatUnreadNotificationCount(unreadNotifications)}
                      </Text>
                    </View>
                  ) : null}
                </Pressable>
              ) : null}
              <Pressable style={styles.bell} onPress={toggle} hitSlop={8}>
                <MaterialCommunityIcons
                  name={colors.mode === "light" ? "weather-night" : "white-balance-sunny"}
                  size={20}
                  color={colors.text}
                />
              </Pressable>
            </View>
          </View>

          <View style={styles.searchRow}>
            <MaterialCommunityIcons name="magnify" size={20} color={colors.muted} />
            <TextInput
              value={query}
              onChangeText={setQuery}
              placeholder="Search for salon, spa, or stylist..."
              placeholderTextColor={colors.muted}
              style={styles.search}
            />
            {query.length > 0 ? (
              <Pressable onPress={() => setQuery("")} hitSlop={8}>
                <MaterialCommunityIcons name="close" size={18} color={colors.muted} />
              </Pressable>
            ) : null}
          </View>

          <View style={styles.locationRow}>
            <MaterialCommunityIcons name="map-marker" size={19} color={colors.accent} />
            <View style={styles.locationCopy}>
              <Text style={[styles.locationText, { color: detectedLocation ? colors.text : colors.muted }]}>
                {detectedLocation || "Use your current location"}
              </Text>
            </View>
            <Pressable
              accessibilityRole="button"
              disabled={locationLoading}
              onPress={() => void detectLocation()}
              style={[styles.locationButton, locationLoading && styles.locationButtonDisabled]}
            >
              <Text style={styles.locationButtonText}>
                {locationLoading ? "Detecting..." : "Detect my location"}
              </Text>
            </Pressable>
          </View>
          {locationError ? (
            <Text style={styles.locationError}>{locationError}</Text>
          ) : null}

          {tab === "home" ? (
            <HomeFeed
              inner={inner}
              heroIndex={heroIndex}
              onHeroIndex={setHeroIndex}
              categories={visibleCategories}
              shops={visibleShops}
              looks={visibleLooks}
              pros={visiblePros}
              highlights={visibleHighlights}
              searching={searching}
              shopLoadError={shopLoadError}
              shopsLoading={shopsLoading}
              onOpenCategory={openCategory}
              onOpenShop={onOpenShop}
              onOpenReviews={setReviewShop}
              onPlayHighlight={setHighlight}
              onExplore={() => setTab("explore")}
            />
          ) : (
            <ExploreFeed
              inner={inner}
              categories={visibleCategories}
              shops={visibleShops}
              onOpenCategory={openCategory}
              onOpenShop={onOpenShop}
              onOpenReviews={setReviewShop}
              searching={searching}
              shopLoadError={shopLoadError}
              shopsLoading={shopsLoading}
            />
          )}
          {tab === "home" && !searching ? (
            <View style={styles.aboutFooter}>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel="Learn more about GroomX"
                onPress={onOpenAbout}
                onHoverIn={() => setAboutHovered(true)}
                onHoverOut={() => setAboutHovered(false)}
                style={({ pressed }) => [
                  styles.aboutLink,
                  aboutHovered && styles.aboutLinkHovered,
                  pressed && styles.aboutLinkPressed,
                ]}
              >
                <View style={styles.aboutFooterHeader}>
                  <View style={styles.aboutIcon}>
                    <MaterialCommunityIcons name="content-cut" size={21} color={colors.accentText} />
                  </View>
                  <View style={styles.aboutCopy}>
                    <Text style={styles.aboutEyebrow}>ABOUT US</Text>
                    <Text style={styles.aboutTitle}>About GroomX</Text>
                    <Text style={styles.aboutText}>
                      Discover a better way to find and book your next salon visit.😊.
                    </Text>
                  </View>
                </View>
                <MaterialCommunityIcons name="arrow-right" size={22} color={colors.accent} />
              </Pressable>
              <View style={styles.aboutDivider} />
              <Text style={styles.aboutTagline}>GroomX · Your Time. Your Style.</Text>
            </View>
          ) : null}
        </ScrollView>

        <View style={styles.tabs}>
          <TabButton icon="home-variant" label="Home" active={tab === "home"} onPress={() => setTab("home")} />
          <TabButton
            icon="compass-outline"
            label="Explore"
            active={tab === "explore"}
            onPress={() => setTab("explore")}
          />
        </View>
      </View>
      <Modal
        animationType="fade"
        onRequestClose={() => setNotificationOpen(false)}
        transparent
        visible={notificationOpen}
      >
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Close notifications"
          onPress={() => setNotificationOpen(false)}
          style={styles.notificationBackdrop}
        >
          <Pressable
            accessibilityRole="button"
            onPress={(event) => event.stopPropagation()}
            style={styles.notificationPanel}
          >
            <View style={styles.notificationHeader}>
              <View>
                <Text style={styles.notificationTitle}>Notifications</Text>
                <Text style={styles.notificationSubtitle}>
                  {notifications.filter((item) => !item.isRead).length} unread
                </Text>
              </View>
              <View style={styles.notificationHeaderActions}>
                {notifications.some((item) => !item.isRead) ? (
                  <Pressable
                    accessibilityRole="button"
                    onPress={() => void markAllNotificationsRead()}
                    style={styles.notificationMarkAll}
                  >
                    <Text style={styles.notificationMarkAllText}>Mark all read</Text>
                  </Pressable>
                ) : null}
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel="Close notifications"
                  onPress={() => setNotificationOpen(false)}
                  hitSlop={8}
                  style={styles.notificationClose}
                >
                  <MaterialCommunityIcons name="close" size={20} color={colors.text} />
                </Pressable>
              </View>
            </View>
            {notificationLoading ? (
              <View style={styles.notificationState}>
                <ActivityIndicator color={colors.accent} />
              </View>
            ) : notificationError ? (
              <View style={styles.notificationState}>
                <Text style={styles.notificationError}>{notificationError}</Text>
                <Pressable
                  accessibilityRole="button"
                  onPress={() => void loadNotifications(true)}
                  style={styles.notificationRetry}
                >
                  <Text style={styles.notificationMarkAllText}>Retry</Text>
                </Pressable>
              </View>
            ) : notifications.length === 0 ? (
              <View style={styles.notificationState}>
                <MaterialCommunityIcons name="bell-outline" size={34} color={colors.muted} />
                <Text style={styles.notificationEmptyTitle}>No notifications yet</Text>
                <Text style={styles.notificationEmptyText}>New GroomX updates will appear here.</Text>
              </View>
            ) : (
              <ScrollView
                keyboardShouldPersistTaps="handled"
                showsVerticalScrollIndicator={false}
                style={styles.notificationList}
                contentContainerStyle={styles.notificationListContent}
              >
                {notifications.map((item) => (
                  <Pressable
                    key={item.id}
                    accessibilityRole="button"
                    onPress={() => {
                      void markNotificationRead(item);
                      setNotificationOpen(false);
                      onOpenNotification(item);
                    }}
                    style={[
                      styles.notificationCard,
                      item.isRead ? styles.notificationCardRead : styles.notificationCardUnread,
                    ]}
                  >
                    <View style={styles.notificationCardHeader}>
                      <Text style={styles.notificationCardTitle}>{item.title}</Text>
                      {!item.isRead ? <View style={styles.unreadDot} /> : null}
                    </View>
                    <Text style={styles.notificationCardMessage}>{item.message}</Text>
                    <Text style={styles.notificationTimestamp}>
                      {new Date(item.createdAt).toLocaleString()}
                    </Text>
                    <View style={styles.notificationCardActions}>
                      {!item.isRead ? (
                        <Pressable
                          accessibilityRole="button"
                          onPress={(event) => {
                            event.stopPropagation();
                            void markNotificationRead(item);
                          }}
                          hitSlop={6}
                          style={styles.notificationAction}
                        >
                          <Text style={styles.notificationActionText}>Mark read</Text>
                        </Pressable>
                      ) : null}
                      <Pressable
                        accessibilityRole="button"
                        accessibilityLabel={`Delete notification: ${item.title}`}
                        onPress={(event) => {
                          event.stopPropagation();
                          void deleteNotification(item);
                        }}
                        hitSlop={6}
                        style={styles.notificationAction}
                      >
                        <Text style={styles.notificationDeleteText}>Delete</Text>
                      </Pressable>
                    </View>
                  </Pressable>
                ))}
              </ScrollView>
            )}
          </Pressable>
        </Pressable>
      </Modal>
      {highlight ? <FullscreenHighlight video={highlight} onClose={() => setHighlight(null)} /> : null}
      <ShopReviewsModal shop={reviewShop} onClose={() => setReviewShop(null)} />
    </SafeAreaView>
  );
}

type FeedProps = {
  inner: number;
  categories: Category[];
  shops: Shop[];
  shopLoadError: string;
  shopsLoading: boolean;
  onOpenCategory: (id: CategoryId) => void;
  onOpenShop: (shop: Shop) => void;
  onOpenReviews: (shop: Shop) => void;
};

function HomeFeed({
  inner,
  heroIndex,
  onHeroIndex,
  categories: shownCategories,
  shops: shownShops,
  looks,
  pros,
  highlights: shownHighlights,
  searching,
  shopLoadError,
  shopsLoading,
  onOpenCategory,
  onOpenShop,
  onOpenReviews,
  onPlayHighlight,
  onExplore,
}: FeedProps & {
  heroIndex: number;
  onHeroIndex: (index: number) => void;
  looks: LookSection[];
  pros: typeof professionals;
  highlights: HomeSearch["highlights"];
  searching: boolean;
  onPlayHighlight: (video: string) => void;
  onExplore: () => void;
}) {
  const styles = useDiscoverStyles();
  const { colors } = useTheme();
  const heroWidth = inner;
  const heroRef = useRef<ScrollViewInstance>(null);
  const heroIndexRef = useRef(heroIndex);
  const heroPaused = useRef(false);
  const stride = heroWidth + 12;

  useEffect(() => {
    heroIndexRef.current = heroIndex;
  }, [heroIndex]);

  useEffect(() => {
    const timer = setInterval(() => {
      if (heroPaused.current) {
        return;
      }
      const next = (heroIndexRef.current + 1) % heroSlides.length;
      heroIndexRef.current = next;
      onHeroIndex(next);
      heroRef.current?.scrollTo({ x: next * stride, animated: true });
    }, 3500);
    return () => clearInterval(timer);
  }, [onHeroIndex, stride]);

  const noResults =
    searching &&
    shownHighlights.length === 0 &&
    shownCategories.length === 0 &&
    pros.length === 0 &&
    looks.length === 0 &&
    shownShops.length === 0;
  const shopStatus =
    shopLoadError ||
    (shopsLoading
      ? "Loading available shops..."
      : !searching && shownShops.length === 0
        ? "No verified shops are listed yet."
        : "");

  return (
    <View>
      {shopStatus ? <Text style={[styles.empty, { color: colors.muted }]}>{shopStatus}</Text> : null}
      {searching ? null : (
        <Pressable
          accessibilityRole="button"
          style={styles.nearby}
          onPress={() => onOpenCategory("haircut")}
        >
          <Text style={styles.nearbyText}>Find nearby barbers</Text>
          <MaterialCommunityIcons name="map-marker" size={18} color={colors.accentText} />
        </Pressable>
      )}
      {searching ? null : (
        <>
          <ScrollView
            ref={heroRef}
            horizontal
            showsHorizontalScrollIndicator={false}
            snapToInterval={stride}
            decelerationRate="fast"
            onScrollBeginDrag={() => {
              heroPaused.current = true;
            }}
            onScrollEndDrag={() => {
              heroPaused.current = false;
            }}
            onMomentumScrollEnd={(event) => {
              const next = Math.round(event.nativeEvent.contentOffset.x / stride);
              heroIndexRef.current = next;
              onHeroIndex(next);
            }}
          >
            {heroSlides.map((slide) => (
              <Pressable
                key={slide.id}
                onPress={() => onOpenCategory(slide.categoryId)}
                style={[styles.hero, { width: heroWidth }]}
              >
                <Image source={{ uri: slide.image }} style={styles.heroImage} />
                <View style={styles.heroShade} />
                <Text style={styles.heroTitle}>{slide.title}</Text>
              </Pressable>
            ))}
          </ScrollView>
          <View style={styles.dots}>
            {heroSlides.map((slide, index) => (
              <View key={slide.id} style={[styles.dot, index === heroIndex && styles.dotActive]} />
            ))}
          </View>
        </>
      )}

      {noResults && !shopLoadError ? (
        <Text style={[styles.empty, { color: colors.muted }]}>Nothing matches that search.</Text>
      ) : null}

      {shownHighlights.length === 0 ? null : (
        <>
          <Text style={styles.section}>Highlighted videos for you</Text>
          <ScrollView horizontal showsHorizontalScrollIndicator={false}>
            {shownHighlights.map((clip) => (
              <HighlightCard
                key={clip.id}
                title={clip.title}
                seconds={clip.seconds}
                video={clip.video}
                onPress={() => onPlayHighlight(clip.video)}
              />
            ))}
          </ScrollView>
        </>
      )}

      {shownCategories.length === 0 ? null : (
        <>
          <View style={styles.sectionHead}>
            <Text style={styles.sectionTitle}>Services</Text>
            <Pressable onPress={onExplore}>
              <Text style={styles.seeAll}>See all</Text>
            </Pressable>
          </View>
          <View style={styles.serviceRow}>
            {shownCategories.map((category) => (
              <Pressable key={category.id} style={styles.service} onPress={() => onOpenCategory(category.id)}>
                <View style={styles.serviceIcon}>
                  <MaterialCommunityIcons name={serviceIcons[category.id]} size={22} color={colors.accent} />
                </View>
                <Text style={styles.serviceName}>{category.name}</Text>
              </Pressable>
            ))}
          </View>
        </>
      )}

      {pros.length === 0 ? null : (
        <>
          <Text style={styles.section}>Top professionals</Text>
          <ScrollView horizontal showsHorizontalScrollIndicator={false}>
            {pros.map((person) => {
              const shop = shownShops.find((item) => item.id === person.shopId);
              return (
                <Pressable
                  key={person.id}
                  style={styles.pro}
                  onPress={() => shop && onOpenShop(shop)}
                >
                  <Image source={{ uri: person.image }} style={styles.proImage} />
                  <Text style={styles.proName}>{person.name}</Text>
                  <Text style={styles.proRole}>{person.role}</Text>
                </Pressable>
              );
            })}
          </ScrollView>
        </>
      )}

      {looks.map((section) => (
        <LookRail key={section.id} section={section} onOpenCategory={onOpenCategory} />
      ))}

      {searching && shownShops.length > 0 ? (
        <>
          <Text style={styles.section}>Shops</Text>
          {shownShops.map((shop) => (
            <ShopCard key={shop.id} shop={shop} showPrice={false} onOpenShop={onOpenShop} onOpenReviews={onOpenReviews} />
          ))}
        </>
      ) : null}

    </View>
  );
}

function HighlightCard({
  title,
  seconds,
  video,
  onPress,
}: {
  title: string;
  seconds: string;
  video: string;
  onPress: () => void;
}) {
  const styles = useDiscoverStyles();
  const player = useVideoPlayer(video, (item) => {
    item.loop = true;
    item.muted = true;
    item.audioMixingMode = "mixWithOthers";
    item.play();
  });

  return (
    <Pressable style={styles.highlightCard} onPress={onPress}>
      <VideoView
        player={player}
        style={styles.highlightImage}
        contentFit="cover"
        nativeControls={false}
        pointerEvents="none"
      />
      <View style={styles.heroShade} />
      <Text style={styles.highlightTime}>{seconds}</Text>
      <Text style={styles.highlightTitle}>{title}</Text>
    </Pressable>
  );
}

function FullscreenHighlight({ video, onClose }: { video: string; onClose: () => void }) {
  const player = useVideoPlayer(video, (item) => {
    item.loop = true;
    item.muted = false;
    item.play();
  });

  useEffect(() => {
    const subscription = BackHandler.addEventListener("hardwareBackPress", () => {
      onClose();
      return true;
    });
    return () => subscription.remove();
  }, [onClose]);

  return (
    <Modal visible animationType="fade" onRequestClose={onClose} statusBarTranslucent>
      <View style={fullscreen.page}>
        <VideoView player={player} style={fullscreen.video} contentFit="contain" nativeControls={false} />
        <Pressable onPress={onClose} style={fullscreen.close} hitSlop={12}>
          <MaterialCommunityIcons name="close" size={26} color="#FFFFFF" />
        </Pressable>
      </View>
    </Modal>
  );
}

const fullscreen = StyleSheet.create({
  page: {
    flex: 1,
    backgroundColor: "#000000",
  },
  video: {
    flex: 1,
  },
  close: {
    position: "absolute",
    top: 48,
    right: 16,
    width: 40,
    height: 40,
    borderRadius: 20,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: "rgba(0,0,0,0.45)",
  },
});

function LookRail({
  section,
  onOpenCategory,
}: {
  section: LookSection;
  onOpenCategory: (id: CategoryId) => void;
}) {
  const styles = useDiscoverStyles();
  return (
    <View>
      <Text style={styles.section}>{section.title}</Text>
      <Text style={styles.lookLine}>{section.line}</Text>
      <ScrollView horizontal showsHorizontalScrollIndicator={false}>
        {section.cards.map((card) => (
          <Pressable
            key={card.id}
            style={styles.lookCard}
            onPress={() => onOpenCategory(card.categoryId)}
          >
            <Image source={{ uri: card.image }} style={styles.lookImage} />
            <View style={styles.heroShade} />
            <Text style={styles.lookTitle}>{card.title}</Text>
          </Pressable>
        ))}
      </ScrollView>
    </View>
  );
}

function ExploreFeed({
  inner,
  categories: shownCategories,
  shops: shownShops,
  onOpenCategory,
  onOpenShop,
  onOpenReviews,
  searching,
  shopLoadError,
  shopsLoading,
}: FeedProps & { searching: boolean }) {
  const styles = useDiscoverStyles();
  const { colors } = useTheme();
  const tile = columnWidth(inner, inner >= 480 ? 2 : 2, 12);

  const noResults = searching && shownCategories.length === 0 && shownShops.length === 0;
  const shopStatus =
    shopLoadError ||
    (shopsLoading
      ? "Loading available shops..."
      : !searching && shownShops.length === 0
        ? "No verified shops are listed yet."
        : "");

  return (
    <View>
      {shopStatus ? <Text style={[styles.empty, { color: colors.muted }]}>{shopStatus}</Text> : null}
      {noResults && !shopLoadError ? (
        <Text style={[styles.empty, { color: colors.muted }]}>Nothing matches that search.</Text>
      ) : null}
      {shownCategories.length === 0 ? null : (
        <>
          <Text style={styles.section}>Explore services</Text>
          <View style={styles.exploreGrid}>
            {shownCategories.map((category) => (
              <Pressable
                key={category.id}
                style={[styles.exploreCard, { width: tile }]}
                onPress={() => onOpenCategory(category.id)}
              >
                <View style={[styles.exploreSwatch, { backgroundColor: category.tone }]}>
                  <MaterialCommunityIcons name={serviceIcons[category.id]} size={26} color={colors.accent} />
                </View>
                <Text style={styles.exploreName}>{category.name}</Text>
              </Pressable>
            ))}
          </View>
        </>
      )}
      {shownShops.length === 0 ? null : (
        <>
          <Text style={styles.section}>{searching ? "Shops" : "All shops"}</Text>
          {shownShops.map((shop) => (
            <ShopCard key={shop.id} shop={shop} showPrice={false} onOpenShop={onOpenShop} onOpenReviews={onOpenReviews} />
          ))}
        </>
      )}
    </View>
  );
}

function TabButton({
  icon,
  label,
  active,
  onPress,
}: {
  icon: keyof typeof MaterialCommunityIcons.glyphMap;
  label: string;
  active: boolean;
  onPress: () => void;
}) {
  const styles = useDiscoverStyles();
  const { colors } = useTheme();
  return (
    <Pressable onPress={onPress} style={styles.tab}>
      <MaterialCommunityIcons name={icon} size={22} color={active ? colors.text : colors.muted} />
      <Text style={[styles.tabLabel, active && styles.tabLabelActive]}>{label}</Text>
    </Pressable>
  );
}

function createDiscoverStyles(colors: AppColors) {
  return StyleSheet.create({
  safe: {
    flex: 1,
    backgroundColor: colors.background,
    alignItems: "center",
  },
  frame: {
    flex: 1,
  },
  scroll: {
    paddingHorizontal: 20,
    paddingBottom: 108,
  },
  aboutFooter: {
    backgroundColor: colors.surface,
    borderColor: colors.line,
    borderRadius: 18,
    borderWidth: 1,
    marginTop: 28,
    marginBottom: 12,
    padding: 18,
  },
  aboutLink: {
    minHeight: 62,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 12,
    borderRadius: 12,
  },
  aboutLinkPressed: {
    opacity: 0.72,
  },
  aboutLinkHovered: {
    backgroundColor: colors.pressed,
  },
  aboutFooterHeader: {
    alignItems: "center",
    flexDirection: "row",
    gap: 12,
    flex: 1,
  },
  aboutCopy: {
    flex: 1,
  },
  aboutIcon: {
    alignItems: "center",
    backgroundColor: colors.accent,
    borderRadius: 14,
    height: 42,
    justifyContent: "center",
    width: 42,
  },
  aboutEyebrow: {
    color: colors.accent,
    fontSize: 10,
    fontWeight: "800",
    letterSpacing: 1,
  },
  aboutTitle: {
    color: colors.text,
    fontSize: 18,
    fontWeight: "800",
    marginTop: 2,
  },
  aboutText: {
    color: colors.muted,
    fontSize: 13,
    lineHeight: 20,
  },
  aboutDivider: {
    borderTopColor: colors.line,
    borderTopWidth: 1,
    marginVertical: 14,
  },
  aboutTagline: {
    color: colors.accent,
    fontSize: 12,
    fontWeight: "700",
  },
  header: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    marginTop: 8,
  },
  headerActions: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
  },
  headerActionButton: {
    width: 68,
    height: 32,
    borderRadius: 14,
    backgroundColor: colors.accent,
    alignItems: "center",
    justifyContent: "center",
  },
  headerActionButtonText: {
    color: colors.accentText,
    fontSize: 12,
    fontWeight: "700",
  },
  identity: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    flex: 1,
  },
  avatar: {
    width: 42,
    height: 42,
    borderRadius: 21,
    borderWidth: 1,
    borderColor: colors.accent,
    alignItems: "center",
    justifyContent: "center",
    overflow: "hidden",
  },
  avatarImage: {
    width: "100%",
    height: "100%",
    borderRadius: 21,
  },
  welcome: {
    color: colors.muted,
    fontSize: 13,
  },
  guest: {
    color: colors.text,
    fontSize: 20,
    fontWeight: "700",
  },
  activitySummary: {
    color: colors.muted,
    fontSize: 12,
    fontWeight: "600",
  },
  bell: {
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: colors.surface,
    alignItems: "center",
    justifyContent: "center",
  },
  notificationBadge: {
    position: "absolute",
    top: -5,
    right: -5,
    minWidth: 18,
    height: 18,
    borderRadius: 9,
    paddingHorizontal: 4,
    backgroundColor: "#D84A4A",
    alignItems: "center",
    justifyContent: "center",
  },
  notificationBadgeText: {
    color: "#FFFFFF",
    fontSize: 9,
    fontWeight: "800",
  },
  notificationBackdrop: {
    flex: 1,
    backgroundColor: "rgba(15, 23, 42, 0.42)",
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: 16,
  },
  notificationPanel: {
    width: "100%",
    maxWidth: 420,
    maxHeight: "78%",
    minHeight: 260,
    borderRadius: 24,
    backgroundColor: colors.card,
    borderWidth: 1,
    borderColor: colors.line,
    overflow: "hidden",
  },
  notificationHeader: {
    minHeight: 72,
    paddingHorizontal: 18,
    paddingVertical: 12,
    borderBottomWidth: 1,
    borderBottomColor: colors.line,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
  },
  notificationTitle: {
    color: colors.text,
    fontSize: 20,
    fontWeight: "800",
  },
  notificationSubtitle: {
    color: colors.muted,
    fontSize: 12,
    marginTop: 2,
  },
  notificationHeaderActions: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
  },
  notificationMarkAll: {
    minHeight: 36,
    borderRadius: 18,
    backgroundColor: colors.pressed,
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: 10,
  },
  notificationMarkAllText: {
    color: colors.accent,
    fontSize: 12,
    fontWeight: "800",
  },
  notificationClose: {
    width: 36,
    height: 36,
    borderRadius: 18,
    alignItems: "center",
    justifyContent: "center",
  },
  notificationList: {
    flexGrow: 0,
  },
  notificationListContent: {
    padding: 12,
    gap: 10,
  },
  notificationCard: {
    borderRadius: 16,
    borderWidth: 1,
    padding: 14,
  },
  notificationCardUnread: {
    backgroundColor: colors.pressed,
    borderColor: colors.accent,
  },
  notificationCardRead: {
    backgroundColor: colors.surface,
    borderColor: colors.line,
  },
  notificationCardHeader: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 10,
  },
  notificationCardTitle: {
    flex: 1,
    color: colors.text,
    fontSize: 15,
    fontWeight: "800",
  },
  unreadDot: {
    width: 8,
    height: 8,
    borderRadius: 4,
    backgroundColor: colors.accent,
  },
  notificationCardMessage: {
    color: colors.muted,
    fontSize: 13,
    lineHeight: 19,
    marginTop: 5,
  },
  notificationTimestamp: {
    color: colors.muted,
    fontSize: 11,
    marginTop: 8,
  },
  notificationCardActions: {
    flexDirection: "row",
    justifyContent: "flex-end",
    gap: 8,
    marginTop: 8,
  },
  notificationAction: {
    minHeight: 32,
    borderRadius: 16,
    paddingHorizontal: 10,
    alignItems: "center",
    justifyContent: "center",
  },
  notificationActionText: {
    color: colors.accent,
    fontSize: 12,
    fontWeight: "800",
  },
  notificationDeleteText: {
    color: "#C54B4B",
    fontSize: 12,
    fontWeight: "800",
  },
  notificationState: {
    minHeight: 180,
    alignItems: "center",
    justifyContent: "center",
    padding: 20,
  },
  notificationError: {
    color: "#C54B4B",
    textAlign: "center",
    marginBottom: 10,
  },
  notificationRetry: {
    minHeight: 36,
    borderRadius: 18,
    backgroundColor: colors.pressed,
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: 14,
  },
  notificationEmptyTitle: {
    color: colors.text,
    fontSize: 16,
    fontWeight: "800",
    marginTop: 10,
  },
  notificationEmptyText: {
    color: colors.muted,
    fontSize: 13,
    textAlign: "center",
    marginTop: 4,
  },
  searchRow: {
    marginTop: 16,
    marginBottom: 16,
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    backgroundColor: colors.surface,
    borderRadius: 14,
    paddingHorizontal: 12,
    minHeight: 48,
  },
  locationRow: {
    marginTop: -8,
    marginBottom: 16,
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
  },
  locationCopy: {
    flex: 1,
  },
  locationText: {
    fontSize: 13,
    fontWeight: "700",
  },
  locationButton: {
    backgroundColor: colors.accent,
    borderRadius: 12,
    paddingHorizontal: 12,
    minHeight: 40,
    alignItems: "center",
    justifyContent: "center",
  },
  locationButtonDisabled: {
    opacity: 0.65,
  },
  locationButtonText: {
    color: colors.accentText,
    fontSize: 12,
    fontWeight: "700",
  },
  locationError: {
    color: "#9B2C2C",
    fontSize: 13,
    marginTop: -8,
    marginBottom: 12,
  },
  search: {
    flex: 1,
    color: colors.text,
    fontSize: 15,
    paddingVertical: 10,
  },
  empty: {
    marginTop: 28,
    fontSize: 16,
    lineHeight: 22,
  },
  hero: {
    height: 190,
    marginRight: 12,
    borderRadius: 18,
    overflow: "hidden",
    justifyContent: "flex-end",
  },
  heroImage: {
    position: "absolute",
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    width: "100%",
    height: "100%",
  },
  heroShade: {
    position: "absolute",
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    backgroundColor: "rgba(0,0,0,0.35)",
  },
  heroTitle: {
    color: "#FFFFFF",
    fontSize: 22,
    fontWeight: "700",
    padding: 16,
  },
  dots: {
    flexDirection: "row",
    gap: 6,
    marginTop: 10,
  },
  dot: {
    width: 6,
    height: 6,
    borderRadius: 3,
    backgroundColor: colors.line,
  },
  dotActive: {
    width: 16,
    backgroundColor: colors.accent,
  },
  sectionHead: {
    marginTop: 22,
    marginBottom: 12,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
  },
  sectionTitle: {
    color: colors.text,
    fontSize: 20,
    fontWeight: "700",
  },
  section: {
    marginTop: 22,
    marginBottom: 12,
    color: colors.text,
    fontSize: 20,
    fontWeight: "700",
  },
  seeAll: {
    color: colors.accent,
    fontSize: 14,
    fontWeight: "600",
  },
  serviceRow: {
    flexDirection: "row",
    justifyContent: "space-between",
  },
  service: {
    width: 72,
    alignItems: "center",
    gap: 8,
  },
  serviceIcon: {
    width: 58,
    height: 58,
    borderRadius: 29,
    backgroundColor: colors.surface,
    alignItems: "center",
    justifyContent: "center",
  },
  serviceName: {
    color: colors.text,
    fontSize: 13,
  },
  offerRow: {
    flexDirection: "row",
    gap: 12,
  },
  offer: {
    flex: 1,
    height: 150,
    borderRadius: 16,
    overflow: "hidden",
    justifyContent: "flex-end",
  },
  offerImage: {
    position: "absolute",
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    width: "100%",
    height: "100%",
  },
  offerName: {
    color: "#FFFFFF",
    fontSize: 15,
    fontWeight: "700",
    paddingHorizontal: 12,
  },
  offerPrice: {
    color: "#F4F0E8",
    fontSize: 13,
    paddingHorizontal: 12,
    paddingBottom: 12,
  },
  pro: {
    width: 132,
    marginRight: 12,
    backgroundColor: colors.card,
    borderRadius: 16,
    padding: 12,
    alignItems: "center",
  },
  proImage: {
    width: 84,
    height: 84,
    borderRadius: 42,
    marginBottom: 8,
  },
  proName: {
    color: colors.text,
    fontSize: 15,
    fontWeight: "700",
  },
  proRole: {
    color: colors.muted,
    fontSize: 12,
    marginTop: 2,
  },
  highlightCard: {
    width: 150,
    height: 240,
    borderRadius: 16,
    overflow: "hidden",
    marginRight: 10,
    justifyContent: "flex-end",
  },
  highlightImage: {
    position: "absolute",
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    width: "100%",
    height: "100%",
  },
  highlightPlay: {
    position: "absolute",
    top: 10,
    left: 10,
    width: 28,
    height: 28,
    borderRadius: 14,
    backgroundColor: "#C6A15B",
    alignItems: "center",
    justifyContent: "center",
  },
  highlightTime: {
    color: "#F4F0E8",
    fontSize: 12,
    paddingHorizontal: 10,
  },
  highlightTitle: {
    color: "#FFFFFF",
    fontSize: 14,
    fontWeight: "700",
    paddingHorizontal: 10,
    paddingBottom: 10,
  },
  lookLine: {
    color: colors.muted,
    fontSize: 14,
    marginTop: -6,
    marginBottom: 12,
  },
  lookCard: {
    width: 168,
    height: 220,
    borderRadius: 18,
    overflow: "hidden",
    marginRight: 12,
    justifyContent: "flex-end",
  },
  lookImage: {
    position: "absolute",
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    width: "100%",
    height: "100%",
  },
  lookTitle: {
    color: "#FFFFFF",
    fontSize: 16,
    fontWeight: "700",
    paddingHorizontal: 12,
  },
  nearby: {
    marginTop: 12,
    marginBottom: 18,
    paddingHorizontal: 16,
    minHeight: 52,
    borderRadius: 26,
    backgroundColor: colors.accent,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 8,
  },
  nearbyText: {
    color: colors.accentText,
    fontSize: 16,
    fontWeight: "700",
  },
  exploreGrid: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 12,
  },
  exploreCard: {
    backgroundColor: colors.card,
    borderRadius: 16,
    padding: 14,
    minHeight: 140,
  },
  exploreSwatch: {
    width: 48,
    height: 48,
    borderRadius: 14,
    alignItems: "center",
    justifyContent: "center",
    marginBottom: 12,
  },
  exploreName: {
    color: colors.text,
    fontSize: 16,
    fontWeight: "700",
  },
  tabs: {
    position: "absolute",
    left: 16,
    right: 16,
    bottom: 16,
    height: 64,
    borderRadius: 22,
    backgroundColor: colors.card,
    flexDirection: "row",
    alignItems: "center",
  },
  tab: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
    gap: 2,
  },
  tabLabel: {
    color: colors.muted,
    fontSize: 12,
  },
  tabLabelActive: {
    color: colors.text,
  },
});
}
