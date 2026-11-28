import { useRef, useState } from "react";
import {
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
  Platform,
} from "react-native";
import * as Location from "expo-location";
import {
  type ServiceAudience,
  type ShopApplicationInput,
} from "../lib/partner-api";

type ShopApplicationFormProps = {
  shop: ShopApplicationInput;
  loading: boolean;
  error: string;
  notice: string;
  onChange: (shop: ShopApplicationInput) => void;
  onSubmit: () => void;
};

type ShopLocation = {
  latitude: number;
  longitude: number;
};

const categories = ["haircut", "beard", "spa", "massage"] as const;
const audiences: ServiceAudience[] = ["men", "women", "children"];
const defaultRegion = {
  latitude: 22.5937,
  longitude: 78.9629,
  latitudeDelta: 25,
  longitudeDelta: 25,
};

export function ShopApplicationForm({
  shop,
  loading,
  error,
  notice,
  onChange,
  onSubmit,
}: ShopApplicationFormProps) {
  const mapRef = useRef<{ animateToRegion: (region: unknown, duration: number) => void } | null>(null);
  const [locationError, setLocationError] = useState("");
  const inputStyle = [styles.input];
  const location =
    shop.latitude && shop.longitude
      ? { latitude: Number(shop.latitude), longitude: Number(shop.longitude) }
      : null;

  function updateField(field: keyof ShopApplicationInput, value: string) {
    onChange({ ...shop, [field]: value });
  }

  function chooseLocation(nextLocation: ShopLocation) {
    setLocationError("");
    onChange({
      ...shop,
      latitude: nextLocation.latitude.toFixed(6),
      longitude: nextLocation.longitude.toFixed(6),
    });
  }

  function updateService(
    index: number,
    field: "name" | "minutes" | "price",
    value: string,
  ) {
    onChange({
      ...shop,
      services: shop.services.map((service, serviceIndex) =>
        serviceIndex === index ? { ...service, [field]: value } : service,
      ),
    });
  }

  function toggleServiceAudience(index: number, audience: ServiceAudience) {
    onChange({
      ...shop,
      services: shop.services.map((service, serviceIndex) =>
        serviceIndex === index
          ? {
              ...service,
              audiences: service.audiences.includes(audience)
                ? service.audiences.filter((item) => item !== audience)
                : [...service.audiences, audience],
            }
          : service,
      ),
    });
  }

  function updateOpeningHour(
    index: number,
    field: "open" | "opensAt" | "closesAt",
    value: boolean | string,
  ) {
    onChange({
      ...shop,
      openingHours: shop.openingHours.map((hours, hourIndex) =>
        hourIndex === index ? { ...hours, [field]: value } : hours,
      ),
    });
  }

  async function requestCurrentLocation() {
    setLocationError("");
    try {
      const permission = await Location.requestForegroundPermissionsAsync();
      if (permission.status !== "granted") {
        setLocationError("Location access was not allowed. You can still tap the map to pin your shop.");
        return;
      }

      const current = await Location.getCurrentPositionAsync({
        accuracy: Location.Accuracy.Balanced,
      });
      const nextLocation = {
        latitude: current.coords.latitude,
        longitude: current.coords.longitude,
      };
      chooseLocation(nextLocation);
      mapRef.current?.animateToRegion(
        { ...nextLocation, latitudeDelta: 0.01, longitudeDelta: 0.01 },
        500,
      );
    } catch (reason) {
      setLocationError(reason instanceof Error ? reason.message : "Could not read the device location.");
    }
  }

  return (
    <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
      <Text style={styles.sectionHeading}>Shop details</Text>
      <TextInput value={shop.name} onChangeText={(value) => updateField("name", value)} placeholder="Shop name" style={inputStyle} />
      <TextInput
        value={shop.description}
        onChangeText={(value) => updateField("description", value)}
        placeholder="Short shop description"
        multiline
        style={[...inputStyle, styles.multiline]}
      />
      <Text style={styles.fieldLabel}>Main service category</Text>
      <View style={styles.pills}>
        {categories.map((category) => {
          const selected = shop.category === category;
          return (
            <Pressable
              key={category}
              accessibilityRole="button"
              accessibilityState={{ selected }}
              onPress={() => updateField("category", category)}
              style={[styles.pill, selected && styles.pillSelected]}
            >
              <Text style={[styles.pillText, selected && styles.pillTextSelected]}>{category}</Text>
            </Pressable>
          );
        })}
      </View>
      <TextInput value={shop.phone} onChangeText={(value) => updateField("phone", value)} placeholder="Shop mobile number" keyboardType="phone-pad" style={inputStyle} />
      <TextInput value={shop.address} onChangeText={(value) => updateField("address", value)} placeholder="Street address" style={inputStyle} />
      <TextInput value={shop.area} onChangeText={(value) => updateField("area", value)} placeholder="Area / locality" style={inputStyle} />
      <TextInput value={shop.city} onChangeText={(value) => updateField("city", value)} placeholder="City" style={inputStyle} />
      <TextInput value={shop.state} onChangeText={(value) => updateField("state", value)} placeholder="State" style={inputStyle} />
      <TextInput value={shop.postalCode} onChangeText={(value) => updateField("postalCode", value)} placeholder="6-digit PIN code" keyboardType="number-pad" maxLength={6} style={inputStyle} />
      <TextInput value={shop.priceFrom} onChangeText={(value) => updateField("priceFrom", value)} placeholder="Starting price in rupees" keyboardType="number-pad" style={inputStyle} />
      <TextInput value={shop.bookingCapacity} onChangeText={(value) => updateField("bookingCapacity", value)} placeholder="Simultaneous appointments (chairs/barbers)" keyboardType="number-pad" maxLength={2} style={inputStyle} />
      <TextInput value={shop.photoUrl} onChangeText={(value) => updateField("photoUrl", value)} placeholder="Shop photo URL (optional, https)" autoCapitalize="none" style={inputStyle} />
      <Text style={styles.hint}>This is the maximum number of appointments your available chairs/barbers can handle at the same time.</Text>

      <Text style={styles.sectionHeading}>Services and prices</Text>
      <Text style={styles.hint}>Add the services customers can book, with duration, price, and customer group.</Text>
      {shop.services.map((service, index) => (
        <View key={`service-${index}`} style={styles.card}>
          <Text style={styles.fieldLabel}>Service {index + 1}</Text>
          <TextInput value={service.name} onChangeText={(value) => updateService(index, "name", value)} placeholder="Service name" style={inputStyle} />
          <View style={styles.row}>
            <TextInput
              value={service.minutes}
              onChangeText={(value) => updateService(index, "minutes", value)}
              placeholder="Minutes"
              keyboardType="number-pad"
              style={[...inputStyle, styles.numberInput]}
            />
            <TextInput
              value={service.price}
              onChangeText={(value) => updateService(index, "price", value)}
              placeholder="Price (₹)"
              keyboardType="number-pad"
              style={[...inputStyle, styles.numberInput]}
            />
          </View>
          <Text style={styles.fieldLabel}>Available for</Text>
          <View style={styles.pills}>
            {audiences.map((audience) => {
              const selected = service.audiences.includes(audience);
              return (
                <Pressable
                  key={audience}
                  accessibilityRole="button"
                  accessibilityState={{ selected }}
                  onPress={() => toggleServiceAudience(index, audience)}
                  style={[styles.pill, selected && styles.pillSelected]}
                >
                  <Text style={[styles.pillText, selected && styles.pillTextSelected]}>{audience}</Text>
                </Pressable>
              );
            })}
          </View>
          {shop.services.length > 1 ? (
            <Pressable
              accessibilityRole="button"
              onPress={() =>
                onChange({
                  ...shop,
                  services: shop.services.filter((_, serviceIndex) => serviceIndex !== index),
                })
              }
            >
              <Text style={styles.removeLink}>Remove service</Text>
            </Pressable>
          ) : null}
        </View>
      ))}
      <Pressable
        accessibilityRole="button"
        onPress={() =>
          onChange({
            ...shop,
            services: [
              ...shop.services,
              { name: "", minutes: "", price: "", audiences: ["men", "women", "children"] },
            ],
          })
        }
        style={styles.addButton}
      >
        <Text style={styles.addButtonText}>Add another service</Text>
      </Pressable>

      <Text style={styles.sectionHeading}>Weekly opening hours</Text>
      <Text style={styles.hint}>Set each day’s hours. At least one day must be open.</Text>
      {shop.openingHours.map((hours, index) => (
        <View key={hours.day} style={styles.card}>
          <View style={styles.hoursHeader}>
            <Text style={styles.dayName}>{hours.day}</Text>
            <Pressable
              accessibilityRole="button"
              accessibilityState={{ selected: hours.open }}
              onPress={() => updateOpeningHour(index, "open", !hours.open)}
              style={[styles.pill, hours.open && styles.pillSelected]}
            >
              <Text style={[styles.pillText, hours.open && styles.pillTextSelected]}>
                {hours.open ? "Open" : "Closed"}
              </Text>
            </Pressable>
          </View>
          {hours.open ? (
            <View style={styles.row}>
              <TextInput
                value={hours.opensAt}
                onChangeText={(value) => updateOpeningHour(index, "opensAt", value)}
                placeholder="Opens (HH:MM)"
                accessibilityLabel={`${hours.day} opening time`}
                style={[...inputStyle, styles.numberInput]}
              />
              <TextInput
                value={hours.closesAt}
                onChangeText={(value) => updateOpeningHour(index, "closesAt", value)}
                placeholder="Closes (HH:MM)"
                accessibilityLabel={`${hours.day} closing time`}
                style={[...inputStyle, styles.numberInput]}
              />
            </View>
          ) : null}
        </View>
      ))}

      <Text style={styles.sectionHeading}>Shop location</Text>
      <Text style={styles.hint}>Tap the map to place the pin, or use the phone location.</Text>
      <Pressable onPress={() => void requestCurrentLocation()} style={styles.mapButton}>
        <Text style={styles.addButtonText}>Use phone location</Text>
      </Pressable>
      <View style={styles.mapFrame}>
        {Platform.OS === "web" ? (
          <View style={styles.mapFallback}>
            <Text style={styles.hint}>
              Map picking is available in the mobile app.
            </Text>
          </View>
        ) : (
          (() => {
            const nativeMaps = require("react-native-maps");
            const MapView = nativeMaps.default;
            const Marker = nativeMaps.Marker;
            return (
              <MapView
                ref={mapRef}
                initialRegion={defaultRegion}
                onPress={(event) => chooseLocation(event.nativeEvent.coordinate)}
                style={styles.map}
              >
                {location ? (
                  <Marker
                    coordinate={location}
                    draggable
                    onDragEnd={(event) => chooseLocation(event.nativeEvent.coordinate)}
                    title="Shop location"
                  />
                ) : null}
              </MapView>
            );
          })()
        )}
      </View>
      <Text style={styles.hint}>
        {location
          ? `Latitude: ${shop.latitude} · Longitude: ${shop.longitude}`
          : "No pin selected yet"}
      </Text>

      {locationError ? <Text style={styles.error}>{locationError}</Text> : null}
      {error ? <Text style={styles.error}>{error}</Text> : null}
      {notice ? <Text style={styles.notice}>{notice}</Text> : null}
      <Pressable
        onPress={onSubmit}
        disabled={loading}
        style={[styles.submitButton, loading && styles.disabled]}
      >
        <Text style={styles.submitButtonText}>
          {loading ? "Sending..." : "Submit for verification"}
        </Text>
      </Pressable>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  content: {
    gap: 12,
    paddingBottom: 36,
  },
  sectionHeading: {
    color: "#1C1917",
    fontSize: 20,
    fontWeight: "800",
    marginTop: 10,
  },
  hint: {
    color: "#6B6560",
    fontSize: 14,
    lineHeight: 20,
  },
  fieldLabel: {
    color: "#1C1917",
    fontSize: 15,
    fontWeight: "700",
  },
  input: {
    backgroundColor: "#FFFFFF",
    borderColor: "#D9D3CB",
    borderWidth: 1,
    borderRadius: 12,
    color: "#1C1917",
    fontSize: 16,
    minHeight: 50,
    paddingHorizontal: 14,
  },
  multiline: {
    minHeight: 88,
    paddingTop: 14,
    textAlignVertical: "top",
  },
  pills: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 8,
  },
  pill: {
    borderColor: "#D9D3CB",
    borderWidth: 1,
    borderRadius: 18,
    paddingHorizontal: 14,
    paddingVertical: 9,
  },
  pillSelected: {
    backgroundColor: "#1F6B4A",
    borderColor: "#1F6B4A",
  },
  pillText: {
    color: "#1C1917",
    fontSize: 14,
    fontWeight: "600",
    textTransform: "capitalize",
  },
  pillTextSelected: {
    color: "#FFFFFF",
  },
  card: {
    backgroundColor: "#FFFFFF",
    borderColor: "#D9D3CB",
    borderWidth: 1,
    borderRadius: 12,
    padding: 12,
    gap: 10,
  },
  row: {
    flexDirection: "row",
    gap: 10,
  },
  numberInput: {
    flex: 1,
    minWidth: 0,
  },
  removeLink: {
    color: "#9B2C2C",
    fontSize: 14,
    fontWeight: "700",
  },
  addButton: {
    alignSelf: "flex-start",
    borderRadius: 10,
    backgroundColor: "#E7F3EC",
    paddingHorizontal: 14,
    paddingVertical: 10,
  },
  addButtonText: {
    color: "#1F6B4A",
    fontSize: 14,
    fontWeight: "700",
  },
  hoursHeader: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
  },
  dayName: {
    color: "#1C1917",
    fontSize: 15,
    fontWeight: "700",
  },
  mapButton: {
    alignSelf: "flex-start",
    borderRadius: 10,
    backgroundColor: "#E7F3EC",
    paddingHorizontal: 14,
    paddingVertical: 10,
  },
  mapFrame: {
    height: 240,
    overflow: "hidden",
    borderRadius: 12,
  },
  mapFallback: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: 20,
  },
  map: {
    flex: 1,
  },
  error: {
    color: "#9B2C2C",
    fontSize: 14,
    lineHeight: 20,
  },
  notice: {
    color: "#1F6B4A",
    fontSize: 14,
    lineHeight: 20,
  },
  submitButton: {
    backgroundColor: "#1F6B4A",
    borderRadius: 12,
    minHeight: 52,
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: 16,
  },
  disabled: {
    opacity: 0.6,
  },
  submitButtonText: {
    color: "#FFFFFF",
    fontSize: 16,
    fontWeight: "700",
  },
});
