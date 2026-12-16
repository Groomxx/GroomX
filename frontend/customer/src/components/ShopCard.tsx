import { Image, Pressable, StyleSheet, Text, View } from "react-native";
import { shopPhotos } from "../data/home";
import { formatRupees, type Shop } from "../data/shops";
import { RatingStars } from "./RatingStars";
import { useTheme } from "../ui/theme";
import { getBookingPriceBreakdownFromRupees } from "../../../shared/bookingPricing";

type ShopCardProps = {
  shop: Shop;
  showPrice?: boolean;
  onOpenShop: (shop: Shop) => void;
  onOpenReviews: (shop: Shop) => void;
};

export function ShopCard({ shop, showPrice = true, onOpenShop, onOpenReviews }: ShopCardProps) {
  const { colors } = useTheme();
  const photo = shop.photoUrl ?? shopPhotos[shop.id];

  return (
    <View style={[styles.card, { backgroundColor: colors.card }]}>
      <Pressable
        accessibilityRole="button"
        onPress={() => onOpenShop(shop)}
        style={({ pressed }) => [styles.main, pressed && { backgroundColor: colors.pressed }]}
      >
        {photo ? (
          <Image source={{ uri: photo }} style={styles.photo} resizeMode="cover" />
        ) : (
          <View style={[styles.photo, { backgroundColor: colors.surface }]} />
        )}
        <View style={styles.details}>
          <Text style={[styles.name, { color: colors.text }]} numberOfLines={2}>
            {shop.name}
          </Text>
          <Text style={[styles.area, { color: colors.muted }]} numberOfLines={1}>
            {[shop.area, shop.city, shop.state].filter(Boolean).join(", ")}
          </Text>
          {shop.isDemo ? <Text style={[styles.demo, { color: colors.muted }]}>Demo listing</Text> : null}
          {shop.services.length > 0 ? (
            <Text style={[styles.area, { color: colors.muted }]} numberOfLines={1}>
              {shop.services.length} services listed
            </Text>
          ) : null}
          {showPrice ? (
            <Text style={[styles.price, { color: colors.text }]}>
              From {formatRupees(getBookingPriceBreakdownFromRupees(shop.priceFrom).customerTotalPaise / 100)} incl. booking fee
            </Text>
          ) : null}
        </View>
      </Pressable>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={`Read ${shop.reviews} reviews for ${shop.name}`}
        onPress={() => onOpenReviews(shop)}
        style={styles.ratingRow}
      >
        <RatingStars rating={shop.rating} size={17} />
        <Text style={[styles.reviewCount, { color: colors.muted }]}>
          {shop.reviews > 0 ? `${shop.reviews} reviews` : "No reviews yet"}
        </Text>
        <Text style={[styles.chevron, { color: colors.muted }]}>›</Text>
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    borderRadius: 16,
    overflow: "hidden",
  },
  main: {
    flexDirection: "row",
    alignItems: "center",
    gap: 16,
    padding: 14,
  },
  photo: {
    width: 106,
    height: 106,
    borderRadius: 14,
    backgroundColor: "#E7E2DA",
  },
  details: {
    flex: 1,
    gap: 4,
  },
  name: {
    fontSize: 18,
    fontWeight: "700",
  },
  area: {
    fontSize: 14,
    fontWeight: "600",
  },
  demo: {
    fontSize: 12,
    fontWeight: "700",
  },
  price: {
    fontSize: 15,
    fontWeight: "700",
  },
  ratingRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    minHeight: 40,
    paddingHorizontal: 14,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: "#D9D3CB",
  },
  reviewCount: {
    flex: 1,
    fontSize: 14,
  },
  chevron: {
    fontSize: 22,
    lineHeight: 24,
  },
});
