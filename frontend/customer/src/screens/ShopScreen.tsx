import { useEffect, useState } from "react";
import { ActivityIndicator, Image, Pressable, StyleSheet, Text, TextInput, View } from "react-native";
import { MaterialCommunityIcons } from "@expo/vector-icons";
import { shopPhotos } from "../data/home";
import { formatRupees, type Service, type ServiceAudience, type Shop } from "../data/shops";
import { ShopReviewsModal } from "../components/ShopReviewsModal";
import { RatingStars } from "../components/RatingStars";
import { BackLink, Screen } from "../ui/Screen";
import { useTheme } from "../ui/theme";
import { getBookingPriceBreakdownFromRupees } from "../../../shared/bookingPricing";
import {
  deleteShopReview,
  getShopReviews,
  submitShopReview,
  type CustomerShopReview,
  type ShopReviewSummary,
} from "../data/reviews";

type ShopScreenProps = {
  shop: Shop;
  customerToken?: string;
  onBack: () => void;
  audience: ServiceAudience;
  selectedServices: Service[];
  onAudienceChange: (audience: ServiceAudience) => void;
  onSelectServices: (services: Service[]) => void;
  onContinueToSlots: () => void;
};

const audiences: { id: ServiceAudience; label: string }[] = [
  { id: "men", label: "Men" },
  { id: "women", label: "Women" },
  { id: "children", label: "Children" },
];

export function ShopScreen({
  shop,
  customerToken,
  onBack,
  audience,
  selectedServices,
  onAudienceChange,
  onSelectServices,
  onContinueToSlots,
}: ShopScreenProps) {
  const { colors } = useTheme();
  const [reviewsOpen, setReviewsOpen] = useState(false);
  const [reviewSummary, setReviewSummary] = useState<ShopReviewSummary | null>(null);
  const [reviewLoading, setReviewLoading] = useState(false);
  const [reviewError, setReviewError] = useState("");
  const [reviewNotice, setReviewNotice] = useState("");
  const [selectedRating, setSelectedRating] = useState(0);
  const [reviewText, setReviewText] = useState("");
  const address = [shop.address, shop.area, shop.city, shop.state, shop.postalCode]
    .filter(Boolean)
    .join(", ");
  const visibleServices = shop.services.filter((service) =>
    (service.audiences ?? ["men", "women"]).includes(audience),
  );
  const totalPrice = selectedServices.reduce((total, service) => total + service.price, 0);
  const customerTotalPaise = getBookingPriceBreakdownFromRupees(totalPrice).customerTotalPaise;
  const totalMinutes = selectedServices.reduce((total, service) => total + service.minutes, 0);

  useEffect(() => {
    let active = true;
    const timer = setTimeout(() => {
      if (active) setReviewLoading(true);
    }, 0);
    getShopReviews(shop.id, customerToken)
      .then((summary) => {
        if (!active) return;
        setReviewSummary(summary);
        setSelectedRating(summary.ownReview?.rating ?? 0);
        setReviewText(summary.ownReview?.reviewText ?? "");
      })
      .catch((reason) => {
        if (active) setReviewError(reason instanceof Error ? reason.message : "Could not load shop reviews.");
      })
      .finally(() => {
        if (active) setReviewLoading(false);
      });
    return () => {
      active = false;
      clearTimeout(timer);
    };
  }, [shop.id, customerToken]);

  function toggleService(service: Service) {
    const updatedServices = selectedServices.some((selected) => selected.id === service.id)
      ? selectedServices.filter((selected) => selected.id !== service.id)
      : [...selectedServices, service];
    onSelectServices(updatedServices);
  }

  async function submitReview() {
    if (!customerToken) {
      setReviewError("Log in with a customer account to submit a review.");
      return;
    }
    if (!Number.isInteger(selectedRating) || selectedRating < 1 || selectedRating > 5) {
      setReviewError("Choose a rating from 1 to 5 stars.");
      return;
    }
    setReviewError("");
    setReviewNotice("");
    setReviewLoading(true);
    try {
      const summary = await submitShopReview(customerToken, shop.id, selectedRating, reviewText);
      setReviewSummary(summary);
      setSelectedRating(summary.ownReview?.rating ?? selectedRating);
      setReviewText(summary.ownReview?.reviewText ?? reviewText);
      setReviewNotice(summary.ownReview ? "Your review was saved." : "Your review was submitted.");
    } catch (reason) {
      setReviewError(reason instanceof Error ? reason.message : "Could not save your review.");
    } finally {
      setReviewLoading(false);
    }
  }

  async function removeOwnReview() {
    if (!customerToken || !reviewSummary?.ownReview) return;
    setReviewError("");
    setReviewNotice("");
    setReviewLoading(true);
    try {
      await deleteShopReview(customerToken, shop.id, reviewSummary.ownReview.id);
      const summary = await getShopReviews(shop.id, customerToken);
      setReviewSummary(summary);
      setSelectedRating(0);
      setReviewText("");
      setReviewNotice("Your review was deleted.");
    } catch (reason) {
      setReviewError(reason instanceof Error ? reason.message : "Could not delete your review.");
    } finally {
      setReviewLoading(false);
    }
  }

  return (
    <Screen>
      <BackLink label="Shops" onPress={onBack} />

      {shop.photoUrl || shopPhotos[shop.id] ? (
        <Image
          source={{ uri: shop.photoUrl ?? shopPhotos[shop.id] }}
          style={styles.cover}
          resizeMode="cover"
        />
      ) : (
        <View style={[styles.cover, { backgroundColor: colors.surface }]} />
      )}

      <Text style={[styles.name, { color: colors.text }]}>{shop.name}</Text>
      <View style={styles.addressLink}>
        <Text style={[styles.area, { color: colors.muted }]}>{address || shop.area}</Text>
        <Text style={[styles.directions, { color: colors.muted }]}>
          Map preview and directions are temporarily unavailable.
        </Text>
      </View>
      {shop.description ? (
        <Text style={[styles.description, { color: colors.muted }]}>{shop.description}</Text>
      ) : null}
      {shop.openingHours?.length ? (
        <View style={[styles.hoursCard, { backgroundColor: colors.card }]}>
          <Text style={[styles.section, styles.hoursTitle, { color: colors.text }]}>Opening hours</Text>
          {shop.openingHours.map((hours) => (
            <View key={hours.day} style={styles.hoursRow}>
              <Text style={[styles.hoursDay, { color: colors.text }]}>{hours.day}</Text>
              <Text style={[styles.hoursTime, { color: colors.muted }]}>
                {hours.open && hours.opensAt && hours.closesAt
                  ? `${hours.opensAt}–${hours.closesAt}`
                  : "Closed"}
              </Text>
            </View>
          ))}
        </View>
      ) : null}
      <Pressable onPress={() => setReviewsOpen(true)} style={styles.ratingRow}>
        <RatingStars rating={reviewSummary?.averageRating ?? shop.rating} size={17} />
        <Text style={[styles.meta, { color: colors.text }]}>
          {(reviewSummary?.reviewCount ?? shop.reviews) > 0
            ? `${reviewSummary?.reviewCount ?? shop.reviews} reviews`
            : "No reviews yet"}
        </Text>
        <Text style={[styles.ratingChevron, { color: colors.muted }]}>›</Text>
      </Pressable>

      <Text style={[styles.section, { color: colors.text }]}>Services</Text>
      <Text style={[styles.audienceLabel, { color: colors.muted }]}>Who are the services for?</Text>
      <View style={styles.audiences}>
        {audiences.map((option) => {
          const active = audience === option.id;
          return (
            <Pressable
              key={option.id}
              accessibilityRole="button"
              accessibilityState={{ selected: active }}
              onPress={() => {
                onAudienceChange(option.id);
              }}
              style={[
                styles.audienceButton,
                { backgroundColor: active ? colors.accent : colors.card },
              ]}
            >
              <Text style={[styles.audienceText, { color: active ? colors.accentText : colors.text }]}>
                {option.label}
              </Text>
            </Pressable>
          );
        })}
      </View>
      {shop.services.length === 0 ? (
        <Text style={[styles.area, { color: colors.muted }]}>
          Services will be available after the shop finishes its listing.
        </Text>
      ) : visibleServices.length === 0 ? (
        <Text style={[styles.area, { color: colors.muted }]}>
          No services are listed for this group at this shop.
        </Text>
      ) : (
        <View style={styles.list}>
          {visibleServices.map((service) => {
            const selected = selectedServices.some((item) => item.id === service.id);
            return (
              <Pressable
                key={service.id}
                accessibilityRole="checkbox"
                accessibilityState={{ checked: selected }}
                onPress={() => toggleService(service)}
                style={({ pressed }) => [
                  styles.service,
                  { backgroundColor: pressed || selected ? colors.pressed : colors.card },
                  selected ? styles.selectedService : null,
                  selected ? { borderColor: colors.accent } : null,
                ]}
              >
                <View style={styles.serviceText}>
                  <Text style={[styles.serviceName, { color: colors.text }]}>{service.name}</Text>
                  <Text style={[styles.minutes, { color: colors.muted }]}>{service.minutes} min</Text>
                </View>
                <Text style={[styles.price, { color: colors.text }]}>
                  {formatRupees(getBookingPriceBreakdownFromRupees(service.price).customerTotalPaise / 100)}
                </Text>
              </Pressable>
            );
          })}
        </View>
      )}
      {selectedServices.length > 0 ? (
        <View style={[styles.selectionSummary, { backgroundColor: colors.card }]}>
          <Text style={[styles.summaryText, { color: colors.text }]}>
            {selectedServices.length} services · {totalMinutes} min · {formatRupees(customerTotalPaise / 100)} incl. booking fee
          </Text>
          <Pressable
            accessibilityRole="button"
            onPress={onContinueToSlots}
            style={[styles.continueButton, { backgroundColor: colors.accent }]}
          >
            <Text style={[styles.continueButtonText, { color: colors.accentText }]}>
              Choose a time
            </Text>
          </Pressable>
        </View>
      ) : null}
      <View style={[styles.reviewSection, { backgroundColor: colors.card }]}>
        <Text style={[styles.section, { color: colors.text }]}>Customer Reviews</Text>
        {reviewLoading ? (
          <ActivityIndicator color={colors.accent} />
        ) : (
          <>
            <View style={styles.ratingRow}>
              <RatingStars rating={reviewSummary?.averageRating ?? 0} size={17} />
              <Text style={[styles.meta, { color: colors.text }]}>
                {(reviewSummary?.averageRating ?? 0).toFixed(1)} stars · {reviewSummary?.reviewCount ?? 0} reviews
              </Text>
            </View>
            {(reviewSummary?.reviews ?? []).length === 0 ? (
              <Text style={[styles.area, { color: colors.muted }]}>
                No reviews yet. Be the first to share your experience!
              </Text>
            ) : (
              (reviewSummary?.reviews ?? []).map((review: CustomerShopReview) => (
                <View key={review.id} style={[styles.reviewCard, { backgroundColor: colors.surface }]}>
                  <View style={styles.reviewHeading}>
                    <Text style={[styles.reviewName, { color: colors.text }]}>{review.customerName}</Text>
                    <RatingStars rating={review.rating} size={14} />
                  </View>
                  {review.reviewText ? (
                    <Text style={[styles.reviewComment, { color: colors.muted }]}>{review.reviewText}</Text>
                  ) : null}
                  <Text style={[styles.reviewDate, { color: colors.muted }]}>
                    {new Date(review.updatedAt).toLocaleDateString()}
                  </Text>
                </View>
              ))
            )}
          </>
        )}
      </View>
      {customerToken ? (
        <View style={[styles.reviewSection, { backgroundColor: colors.card }]}>
          <Text style={[styles.section, { color: colors.text }]}>Rate & Review This Shop</Text>
          <View style={styles.starPicker}>
            {[1, 2, 3, 4, 5].map((rating) => (
              <Pressable
                key={rating}
                accessibilityRole="button"
                accessibilityLabel={`${rating} star${rating === 1 ? "" : "s"}`}
                accessibilityState={{ selected: selectedRating >= rating }}
                onPress={() => setSelectedRating(rating)}
                hitSlop={4}
              >
                <MaterialCommunityIcons
                  name={selectedRating >= rating ? "star" : "star-outline"}
                  size={34}
                  color={selectedRating >= rating ? "#C6923D" : colors.muted}
                />
              </Pressable>
            ))}
          </View>
          <TextInput
            accessibilityLabel="Written shop review"
            maxLength={1000}
            multiline
            numberOfLines={4}
            onChangeText={setReviewText}
            placeholder="Write about your experience with this shop... (Optional)"
            placeholderTextColor={colors.muted}
            style={[styles.reviewInput, { backgroundColor: colors.surface, borderColor: colors.line, color: colors.text }]}
            value={reviewText}
          />
          {reviewError ? <Text style={styles.error}>{reviewError}</Text> : null}
          {reviewNotice ? <Text style={[styles.notice, { color: colors.accent }]}>{reviewNotice}</Text> : null}
          <Pressable
            accessibilityRole="button"
            disabled={reviewLoading}
            onPress={() => void submitReview()}
            style={[styles.continueButton, { backgroundColor: colors.accent }]}
          >
            <Text style={[styles.continueButtonText, { color: colors.accentText }]}>
              {reviewLoading ? "Saving..." : reviewSummary?.ownReview ? "Update Review" : "Submit Review"}
            </Text>
          </Pressable>
          {reviewSummary?.ownReview ? (
            <Pressable
              accessibilityRole="button"
              disabled={reviewLoading}
              onPress={() => void removeOwnReview()}
              style={[styles.continueButton, { backgroundColor: colors.surface }]}
            >
              <Text style={[styles.continueButtonText, { color: "#B42318" }]}>Delete My Review</Text>
            </Pressable>
          ) : null}
        </View>
      ) : (
        <View style={[styles.reviewSection, { backgroundColor: colors.card }]}>
          <Text style={[styles.section, { color: colors.text }]}>Rate & Review This Shop</Text>
          <Text style={[styles.area, { color: colors.muted }]}>Log in with a customer account to submit a review.</Text>
        </View>
      )}
      <ShopReviewsModal
        shop={reviewsOpen ? shop : null}
        averageRating={reviewSummary?.averageRating}
        reviewCount={reviewSummary?.reviewCount}
        reviews={reviewSummary?.reviews}
        onClose={() => setReviewsOpen(false)}
      />
    </Screen>
  );
}

const styles = StyleSheet.create({
  cover: {
    width: "100%",
    height: 240,
    borderRadius: 18,
    marginBottom: 18,
    backgroundColor: "#E7E2DA",
  },
  name: {
    fontSize: 30,
    fontWeight: "700",
  },
  addressLink: {
    alignSelf: "flex-start",
    marginTop: 6,
  },
  area: {
    fontSize: 16,
  },
  directions: {
    marginTop: 4,
    fontSize: 14,
    fontWeight: "700",
  },
  description: {
    marginTop: 10,
    fontSize: 15,
    lineHeight: 21,
  },
  hoursCard: {
    marginTop: 16,
    borderRadius: 14,
    padding: 14,
    gap: 8,
  },
  hoursTitle: {
    marginTop: 0,
    marginBottom: 2,
  },
  hoursRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    gap: 12,
  },
  hoursDay: {
    fontSize: 14,
    fontWeight: "600",
  },
  hoursTime: {
    fontSize: 14,
  },
  meta: {
    fontSize: 15,
    fontWeight: "600",
  },
  ratingRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    alignSelf: "flex-start",
    marginTop: 8,
  },
  ratingChevron: {
    fontSize: 22,
    lineHeight: 24,
  },
  section: {
    marginTop: 24,
    marginBottom: 12,
    fontSize: 18,
    fontWeight: "700",
  },
  audienceLabel: {
    marginBottom: 10,
    fontSize: 14,
  },
  audiences: {
    flexDirection: "row",
    gap: 8,
    marginBottom: 14,
  },
  audienceButton: {
    flex: 1,
    alignItems: "center",
    borderRadius: 12,
    paddingVertical: 11,
  },
  audienceText: {
    fontSize: 14,
    fontWeight: "700",
  },
  list: {
    gap: 10,
  },
  service: {
    flexDirection: "row",
    alignItems: "center",
    backgroundColor: "#FFFFFF",
    borderRadius: 14,
    paddingHorizontal: 16,
    paddingVertical: 14,
    minHeight: 64,
  },
  selectedService: {
    borderWidth: 1,
  },
  serviceText: {
    flex: 1,
    flexShrink: 1,
    gap: 2,
    paddingRight: 12,
  },
  serviceName: {
    fontSize: 16,
    fontWeight: "600",
  },
  minutes: {
    fontSize: 13,
  },
  price: {
    fontSize: 16,
    fontWeight: "700",
  },
  selectionSummary: {
    marginTop: 16,
    borderRadius: 14,
    padding: 14,
    gap: 12,
  },
  summaryText: {
    fontSize: 15,
    fontWeight: "700",
  },
  continueButton: {
    alignItems: "center",
    borderRadius: 12,
    paddingVertical: 13,
  },
  continueButtonText: {
    fontSize: 15,
    fontWeight: "700",
  },
  reviewSection: {
    borderRadius: 14,
    marginTop: 16,
    padding: 14,
  },
  reviewCard: {
    borderRadius: 12,
    gap: 5,
    marginTop: 8,
    padding: 12,
  },
  reviewHeading: {
    alignItems: "center",
    flexDirection: "row",
    justifyContent: "space-between",
  },
  reviewName: {
    flex: 1,
    fontSize: 14,
    fontWeight: "800",
  },
  reviewComment: {
    fontSize: 14,
    lineHeight: 20,
  },
  reviewDate: {
    fontSize: 12,
  },
  starPicker: {
    flexDirection: "row",
    gap: 4,
  },
  reviewInput: {
    borderRadius: 12,
    borderWidth: 1,
    fontSize: 14,
    lineHeight: 20,
    marginTop: 12,
    minHeight: 100,
    padding: 12,
    textAlignVertical: "top",
  },
  error: {
    color: "#B42318",
    fontSize: 13,
    marginTop: 8,
  },
  notice: {
    fontSize: 13,
    marginTop: 8,
  },
});
