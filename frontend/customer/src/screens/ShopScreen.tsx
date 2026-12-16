import { useState } from "react";
import { Image, Pressable, StyleSheet, Text, View } from "react-native";
import { shopPhotos } from "../data/home";
import { formatRupees, type Service, type ServiceAudience, type Shop } from "../data/shops";
import { ShopReviewsModal } from "../components/ShopReviewsModal";
import { RatingStars } from "../components/RatingStars";
import { BackLink, Screen } from "../ui/Screen";
import { useTheme } from "../ui/theme";
import { getBookingPriceBreakdownFromRupees } from "../../../shared/bookingPricing";

type ShopScreenProps = {
  shop: Shop;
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
  onBack,
  audience,
  selectedServices,
  onAudienceChange,
  onSelectServices,
  onContinueToSlots,
}: ShopScreenProps) {
  const { colors } = useTheme();
  const [reviewsOpen, setReviewsOpen] = useState(false);
  const address = [shop.address, shop.area, shop.city, shop.state, shop.postalCode]
    .filter(Boolean)
    .join(", ");
  const visibleServices = shop.services.filter((service) =>
    (service.audiences ?? ["men", "women"]).includes(audience),
  );
  const totalPrice = selectedServices.reduce((total, service) => total + service.price, 0);
  const customerTotalPaise = getBookingPriceBreakdownFromRupees(totalPrice).customerTotalPaise;
  const totalMinutes = selectedServices.reduce((total, service) => total + service.minutes, 0);

  function toggleService(service: Service) {
    const updatedServices = selectedServices.some((selected) => selected.id === service.id)
      ? selectedServices.filter((selected) => selected.id !== service.id)
      : [...selectedServices, service];
    onSelectServices(updatedServices);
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
        <RatingStars rating={shop.rating} size={17} />
        <Text style={[styles.meta, { color: colors.text }]}>
          {shop.reviews > 0 ? `${shop.reviews} reviews` : "No reviews yet"}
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
      <ShopReviewsModal shop={reviewsOpen ? shop : null} onClose={() => setReviewsOpen(false)} />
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
});
