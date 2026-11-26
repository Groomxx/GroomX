import { useState } from "react";
import { StyleSheet, Text, View } from "react-native";
import type { Shop } from "../data/shops";
import { ShopCard } from "../components/ShopCard";
import { ShopReviewsModal } from "../components/ShopReviewsModal";
import { BackLink, Screen } from "../ui/Screen";
import { useTheme } from "../ui/theme";

type HomeScreenProps = {
  categoryName: string;
  shops: Shop[];
  loading: boolean;
  error: string;
  onBack: () => void;
  onOpenShop: (shop: Shop) => void;
};

export function HomeScreen({ categoryName, shops, loading, error, onBack, onOpenShop }: HomeScreenProps) {
  const { colors } = useTheme();
  const [reviewShop, setReviewShop] = useState<Shop | null>(null);

  return (
    <Screen>
      <BackLink label="GroomX" onPress={onBack} />
      <Text style={[styles.brand, { color: colors.text }]}>{categoryName}</Text>
      <Text style={[styles.subtitle, { color: colors.muted }]}>
        {loading
          ? "Loading available shops..."
          : error && shops.length === 0
            ? error
            : shops.length === 0
              ? "No shops are listed in this category yet."
              : `${shops.length} shops listed`}
      </Text>
      {error && shops.length > 0 ? (
        <Text style={[styles.subtitle, { color: colors.muted }]}>{error}</Text>
      ) : null}

      <View style={styles.list}>
        {shops.map((shop) => (
          <ShopCard
            key={shop.id}
            shop={shop}
            onOpenShop={onOpenShop}
            onOpenReviews={setReviewShop}
          />
        ))}
      </View>
      <ShopReviewsModal shop={reviewShop} onClose={() => setReviewShop(null)} />
    </Screen>
  );
}

const styles = StyleSheet.create({
  brand: {
    fontSize: 34,
    fontWeight: "700",
    color: "#1C1917",
    letterSpacing: -0.5,
  },
  subtitle: {
    marginTop: 16,
    marginBottom: 18,
    fontSize: 16,
    color: "#5C564F",
  },
  list: {
    gap: 12,
  },
});
