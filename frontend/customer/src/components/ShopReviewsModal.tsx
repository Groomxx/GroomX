import { Modal, Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import { MaterialCommunityIcons } from "@expo/vector-icons";
import type { Shop } from "../data/shops";
import { RatingStars } from "./RatingStars";
import { useTheme } from "../ui/theme";

type ShopReviewsModalProps = {
  shop: Shop | null;
  onClose: () => void;
};

export function ShopReviewsModal({ shop, onClose }: ShopReviewsModalProps) {
  const { colors } = useTheme();
  if (!shop) {
    return null;
  }

  const sampleReviews = shop.isDemo ? shop.sampleReviews ?? [] : [];

  return (
    <Modal visible transparent animationType="slide" onRequestClose={onClose}>
      <View style={styles.backdrop}>
        <Pressable accessibilityRole="button" accessibilityLabel="Close reviews" onPress={onClose} style={styles.scrim} />
        <View style={[styles.sheet, { backgroundColor: colors.background }]}>
          <View style={styles.headingRow}>
            <View style={styles.titleBlock}>
              <Text style={[styles.title, { color: colors.text }]}>{shop.name} reviews</Text>
              <View style={styles.summary}>
                <RatingStars rating={shop.rating} size={17} />
                <Text style={[styles.count, { color: colors.muted }]}>
                  {shop.reviews > 0 ? `${shop.reviews} reviews` : "No reviews yet"}
                </Text>
              </View>
            </View>
            <Pressable accessibilityRole="button" onPress={onClose} hitSlop={8}>
              <MaterialCommunityIcons name="close" size={24} color={colors.text} />
            </Pressable>
          </View>

          {sampleReviews.length > 0 ? (
            <>
              <Text style={[styles.sampleNotice, { color: colors.muted }]}>
                Demo examples only. These are not real customer reviews.
              </Text>
              <ScrollView showsVerticalScrollIndicator={false}>
                {sampleReviews.map((review) => (
                  <View key={review.id} style={[styles.review, { backgroundColor: colors.card }]}>
                    <View style={styles.reviewHeading}>
                      <Text style={[styles.customer, { color: colors.text }]}>{review.customerName}</Text>
                      <RatingStars rating={review.rating} size={14} />
                    </View>
                    <Text style={[styles.comment, { color: colors.muted }]}>{review.comment}</Text>
                  </View>
                ))}
              </ScrollView>
            </>
          ) : (
            <Text style={[styles.empty, { color: colors.muted }]}>
              Written customer comments are not available for this shop yet.
            </Text>
          )}
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: {
    flex: 1,
    justifyContent: "flex-end",
    backgroundColor: "rgba(0,0,0,0.45)",
  },
  scrim: {
    ...StyleSheet.absoluteFill,
  },
  sheet: {
    maxHeight: "78%",
    minHeight: 260,
    borderTopLeftRadius: 24,
    borderTopRightRadius: 24,
    paddingHorizontal: 20,
    paddingTop: 22,
    paddingBottom: 28,
  },
  headingRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "flex-start",
    gap: 12,
    marginBottom: 14,
  },
  titleBlock: {
    flex: 1,
    gap: 6,
  },
  title: {
    fontSize: 20,
    fontWeight: "800",
  },
  summary: {
    flexDirection: "row",
    alignItems: "center",
    gap: 5,
  },
  count: {
    fontSize: 14,
  },
  sampleNotice: {
    fontSize: 13,
    lineHeight: 18,
    marginBottom: 12,
  },
  review: {
    borderRadius: 14,
    padding: 14,
    marginBottom: 10,
    gap: 8,
  },
  reviewHeading: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
  },
  customer: {
    fontSize: 15,
    fontWeight: "700",
  },
  comment: {
    fontSize: 14,
    lineHeight: 20,
  },
  empty: {
    fontSize: 15,
    lineHeight: 22,
    marginTop: 8,
  },
});
