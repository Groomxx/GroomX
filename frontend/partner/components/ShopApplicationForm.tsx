import { useMemo, useState } from "react";
import {
  Image,
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from "react-native";
import type { ImagePickerAsset } from "expo-image-picker";
import * as Location from "expo-location";
import { getUserFacingError } from "../../shared/api";
import {
  PARTNER_TERMS_CLOSING,
  PARTNER_TERMS_INTRO,
  PARTNER_TERMS_SECTIONS,
  PARTNER_TERMS_VERSION,
} from "../lib/partner-terms";
import {
  type ServiceAudience,
  type ShopApplicationInput,
} from "../lib/partner-api";
import { pickShopPhotoAssets } from "../lib/shop-photos";
import { useTheme, type AppColors } from "../../customer/src/ui/theme";

type ShopApplicationFormProps = {
  shop: ShopApplicationInput;
  loading: boolean;
  error: string;
  notice: string;
  termsAccepted: boolean;
  onChange: (shop: ShopApplicationInput) => void;
  onTermsAcceptedChange: (accepted: boolean) => void;
  photos: ImagePickerAsset[];
  onPhotosChange: (photos: ImagePickerAsset[]) => void;
  onSubmit: () => void;
};

type ShopLocation = {
  latitude: number;
  longitude: number;
};

const categories = ["haircut", "beard", "spa", "massage"] as const;
const audiences: ServiceAudience[] = ["men", "women", "children"];

export function ShopApplicationForm({
  shop,
  loading,
  error,
  notice,
  termsAccepted,
  onChange,
  onTermsAcceptedChange,
  photos,
  onPhotosChange,
  onSubmit,
}: ShopApplicationFormProps) {
  const { colors } = useTheme();
  const styles = useMemo(() => createFormStyles(colors), [colors]);
  const [locationError, setLocationError] = useState("");
  const [locationLoading, setLocationLoading] = useState(false);
  const [termsVisible, setTermsVisible] = useState(false);
  const [termsRead, setTermsRead] = useState(false);
  const [photoError, setPhotoError] = useState("");
  const [photoLoading, setPhotoLoading] = useState(false);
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
    setLocationLoading(true);
    try {
      const permission = await Location.requestForegroundPermissionsAsync();
      if (permission.status !== "granted") {
        setLocationError("Location access was not allowed. Allow location permission to save shop coordinates.");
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
      const addresses = await Location.reverseGeocodeAsync(current.coords);
      const address = addresses[0];
      if (address) {
        onChange({
          ...shop,
          latitude: nextLocation.latitude.toFixed(6),
          longitude: nextLocation.longitude.toFixed(6),
          address: address.street
            ? [address.name, address.street].filter((value, index, values) =>
                Boolean(value?.trim()) && values.indexOf(value) === index
              ).join(", ")
            : address.name ?? shop.address,
          area: address.district ?? address.subregion ?? shop.area,
          city: address.city ?? shop.city,
          state: address.region ?? shop.state,
          postalCode: address.postalCode ?? shop.postalCode,
        });
      }
    } catch (reason) {
      setLocationError(getUserFacingError(reason, "Could not read the device location. Please try again."));
    } finally {
      setLocationLoading(false);
    }
  }

  async function selectPhotos() {
    setPhotoError("");
    setPhotoLoading(true);
    try {
      const selected = await pickShopPhotoAssets(photos.length);
      onPhotosChange([...photos, ...selected]);
    } catch (reason) {
      setPhotoError(getUserFacingError(reason, "Could not read the selected shop photos. Please try again."));
    } finally {
      setPhotoLoading(false);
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
      <TextInput
        value={shop.phone}
        onChangeText={(value) => updateField("phone", value)}
        placeholder="Shop contact number"
        keyboardType="phone-pad"
        style={inputStyle}
      />
      <TextInput value={shop.address} onChangeText={(value) => updateField("address", value)} placeholder="Street address" style={inputStyle} />
      <TextInput value={shop.area} onChangeText={(value) => updateField("area", value)} placeholder="Area / locality" style={inputStyle} />
      <TextInput value={shop.city} onChangeText={(value) => updateField("city", value)} placeholder="City" style={inputStyle} />
      <TextInput value={shop.state} onChangeText={(value) => updateField("state", value)} placeholder="State" style={inputStyle} />
      <TextInput value={shop.postalCode} onChangeText={(value) => updateField("postalCode", value)} placeholder="6-digit PIN code" keyboardType="number-pad" maxLength={6} style={inputStyle} />
      <TextInput value={shop.priceFrom} onChangeText={(value) => updateField("priceFrom", value)} placeholder="Starting price in rupees" keyboardType="number-pad" style={inputStyle} />
      <TextInput value={shop.bookingCapacity} onChangeText={(value) => updateField("bookingCapacity", value)} placeholder="Simultaneous appointments (chairs/barbers)" keyboardType="number-pad" maxLength={2} style={inputStyle} />
      <Text style={styles.hint}>This is the maximum number of appointments your available chairs/barbers can handle at the same time.</Text>

      <Text style={styles.sectionHeading}>Shop photos</Text>
      <Text style={styles.hint}>Choose up to four JPG, PNG, or WebP images. Each photo can be up to 10 MB. Photos are optional.</Text>
      <Pressable
        accessibilityRole="button"
        disabled={photoLoading || photos.length >= 4}
        onPress={() => void selectPhotos()}
        style={[styles.locationButton, (photoLoading || photos.length >= 4) && styles.disabled]}
      >
        <Text style={styles.addButtonText}>{photoLoading ? "Checking photos..." : `Choose photos (${photos.length}/4)`}</Text>
      </Pressable>
      {photoError ? <Text style={styles.error}>{photoError}</Text> : null}
      {photos.length > 0 ? (
        <View style={styles.photoGrid}>
          {photos.map((photo, index) => (
            <View key={`${photo.uri}-${index}`} style={styles.photoPreview}>
              <Image source={{ uri: photo.uri }} style={styles.photoImage} />
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={`Remove shop photo ${index + 1}`}
                onPress={() => onPhotosChange(photos.filter((_, photoIndex) => photoIndex !== index))}
                style={styles.removePhoto}
              >
                <Text style={styles.removePhotoText}>Remove</Text>
              </Pressable>
            </View>
          ))}
        </View>
      ) : null}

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
      <Text style={styles.hint}>Detect the business location, then verify or correct the address fields above before submitting.</Text>
      <Pressable
        onPress={() => void requestCurrentLocation()}
        disabled={locationLoading}
        style={[styles.locationButton, locationLoading && { opacity: 0.65 }]}
      >
        <Text style={styles.addButtonText}>{locationLoading ? "Detecting salon location..." : "Detect salon location"}</Text>
      </Pressable>
      <Text style={styles.hint}>
        {location
          ? `Latitude: ${shop.latitude} · Longitude: ${shop.longitude}`
          : "No coordinates saved yet"}
      </Text>

      {locationError ? <Text style={styles.error}>{locationError}</Text> : null}
      {error ? <Text style={styles.error}>{error}</Text> : null}
      {notice ? <Text style={styles.notice}>{notice}</Text> : null}
      <View style={styles.termsCard}>
        <Text style={styles.sectionHeading}>Terms & Conditions</Text>
        <Text style={styles.hint}>
          Read the Salon Partner Terms & Conditions before submitting your shop.
        </Text>
        <Pressable
          accessibilityRole="button"
          onPress={() => setTermsVisible(true)}
          style={styles.readTermsButton}
        >
          <Text style={styles.readTermsText}>Read full partner terms</Text>
        </Pressable>
        <Pressable
          accessibilityRole="checkbox"
          accessibilityState={{ checked: termsAccepted, disabled: !termsRead }}
          disabled={!termsRead}
          onPress={() => onTermsAcceptedChange(!termsAccepted)}
          style={[styles.agreementRow, !termsRead && styles.agreementDisabled]}
        >
          <View style={[styles.checkbox, termsAccepted && styles.checkboxChecked]}>
            {termsAccepted ? <Text style={styles.checkboxCheck}>✓</Text> : null}
          </View>
          <Text style={styles.agreementText}>
            I have read and agree to the GroomX Salon Partner Terms & Conditions.
          </Text>
        </Pressable>
        {!termsRead ? (
          <Text style={styles.hint}>Open the terms and scroll to the end to enable agreement.</Text>
        ) : null}
      </View>
      <Modal
        visible={termsVisible}
        animationType="slide"
        onRequestClose={() => setTermsVisible(false)}
      >
        <View style={styles.termsModal}>
          <View style={styles.termsModalHeader}>
            <View style={styles.termsModalTitleGroup}>
              <Text style={styles.termsModalTitle}>Salon Partner Terms & Conditions</Text>
              <Text style={styles.termsVersion}>Version {PARTNER_TERMS_VERSION}</Text>
            </View>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Close terms"
              onPress={() => setTermsVisible(false)}
              style={styles.closeTermsButton}
            >
              <Text style={styles.closeTermsText}>Close</Text>
            </Pressable>
          </View>
          <ScrollView
            style={styles.termsScroll}
            contentContainerStyle={styles.termsContent}
            showsVerticalScrollIndicator
            scrollEventThrottle={16}
            onScroll={(event) => {
              const { contentOffset, contentSize, layoutMeasurement } = event.nativeEvent;
              if (contentOffset.y + layoutMeasurement.height >= contentSize.height - 24) {
                setTermsRead(true);
              }
            }}
          >
            <Text style={styles.termsIntro}>{PARTNER_TERMS_INTRO}</Text>
            {PARTNER_TERMS_SECTIONS.map((section) => (
              <View key={section.title} style={styles.termsSection}>
                <Text style={styles.termsSectionTitle}>{section.title}</Text>
                {section.clauses.map((clause, index) => (
                  <Text key={`${section.title}-${index}`} style={styles.termsClause}>
                    {`${index + 1}. ${clause}`}
                  </Text>
                ))}
              </View>
            ))}
            <Text style={styles.termsClosing}>{PARTNER_TERMS_CLOSING}</Text>
          </ScrollView>
          <View style={styles.termsModalFooter}>
            <Text style={styles.hint}>
              {termsRead ? "You’ve reached the end of the terms." : "Scroll to the end to continue."}
            </Text>
            <Pressable
              accessibilityRole="button"
              accessibilityState={{ disabled: !termsRead }}
              disabled={!termsRead}
              onPress={() => setTermsVisible(false)}
              style={[styles.doneTermsButton, !termsRead && styles.disabled]}
            >
              <Text style={styles.doneTermsText}>Done reading</Text>
            </Pressable>
          </View>
        </View>
      </Modal>
      {!termsAccepted ? (
        <Text style={styles.hint}>Read and accept the terms to submit your shop.</Text>
      ) : null}
      <Pressable
        onPress={onSubmit}
        disabled={loading || !termsAccepted}
        style={[styles.submitButton, (loading || !termsAccepted) && styles.disabled]}
      >
        <Text style={styles.submitButtonText}>
          {loading ? "Sending..." : "Submit for verification"}
        </Text>
      </Pressable>
    </ScrollView>
  );
}

function createFormStyles(colors: AppColors) {
  return StyleSheet.create({
  content: {
    gap: 12,
    paddingBottom: 36,
  },
  sectionHeading: {
    color: colors.text,
    fontSize: 20,
    fontWeight: "800",
    marginTop: 10,
  },
  hint: {
    color: colors.muted,
    fontSize: 14,
    lineHeight: 20,
  },
  fieldLabel: {
    color: colors.text,
    fontSize: 15,
    fontWeight: "700",
  },
  input: {
    backgroundColor: colors.card,
    borderColor: colors.line,
    borderWidth: 1,
    borderRadius: 12,
    color: colors.text,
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
    borderColor: colors.line,
    borderWidth: 1,
    borderRadius: 18,
    paddingHorizontal: 14,
    paddingVertical: 9,
  },
  pillSelected: {
    backgroundColor: colors.accent,
    borderColor: colors.accent,
  },
  pillText: {
    color: colors.text,
    fontSize: 14,
    fontWeight: "600",
    textTransform: "capitalize",
  },
  pillTextSelected: {
    color: colors.accentText,
  },
  card: {
    backgroundColor: colors.card,
    borderColor: colors.line,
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
    color: colors.mode === "dark" ? "#F28B82" : "#9B2C2C",
    fontSize: 14,
    fontWeight: "700",
  },
  addButton: {
    alignSelf: "flex-start",
    borderRadius: 10,
    backgroundColor: colors.pressed,
    paddingHorizontal: 14,
    paddingVertical: 10,
  },
  addButtonText: {
    color: colors.accent,
    fontSize: 14,
    fontWeight: "700",
  },
  photoGrid: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 10,
  },
  photoPreview: {
    width: 130,
    gap: 6,
  },
  photoImage: {
    width: 130,
    height: 96,
    borderRadius: 10,
    backgroundColor: colors.pressed,
  },
  removePhoto: {
    alignSelf: "flex-start",
    paddingVertical: 4,
  },
  removePhotoText: {
    color: colors.mode === "dark" ? "#F28B82" : "#9B2C2C",
    fontSize: 13,
    fontWeight: "700",
  },
  hoursHeader: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
  },
  dayName: {
    color: colors.text,
    fontSize: 15,
    fontWeight: "700",
  },
  locationButton: {
    alignSelf: "flex-start",
    borderRadius: 10,
    backgroundColor: colors.pressed,
    paddingHorizontal: 14,
    paddingVertical: 10,
  },
  termsCard: {
    backgroundColor: colors.card,
    borderColor: colors.line,
    borderWidth: 1,
    borderRadius: 12,
    padding: 14,
    gap: 10,
  },
  readTermsButton: {
    alignSelf: "flex-start",
    paddingVertical: 6,
  },
  readTermsText: {
    color: colors.accent,
    fontSize: 15,
    fontWeight: "700",
    textDecorationLine: "underline",
  },
  agreementRow: {
    flexDirection: "row",
    alignItems: "flex-start",
    gap: 10,
    paddingVertical: 4,
  },
  agreementDisabled: {
    opacity: 0.55,
  },
  checkbox: {
    width: 22,
    height: 22,
    borderWidth: 1,
    borderColor: colors.muted,
    borderRadius: 4,
    alignItems: "center",
    justifyContent: "center",
    marginTop: 1,
  },
  checkboxChecked: {
    backgroundColor: colors.accent,
    borderColor: colors.accent,
  },
  checkboxCheck: {
    color: colors.accentText,
    fontSize: 16,
    lineHeight: 18,
    fontWeight: "800",
  },
  agreementText: {
    flex: 1,
    color: colors.text,
    fontSize: 14,
    lineHeight: 20,
  },
  termsModal: {
    flex: 1,
    backgroundColor: colors.background,
  },
  termsModalHeader: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 12,
    paddingHorizontal: 18,
    paddingVertical: 14,
    borderBottomWidth: 1,
    borderBottomColor: colors.line,
  },
  termsModalTitleGroup: {
    flex: 1,
    gap: 4,
  },
  termsModalTitle: {
    color: colors.text,
    fontSize: 19,
    fontWeight: "800",
  },
  termsVersion: {
    color: colors.muted,
    fontSize: 12,
  },
  closeTermsButton: {
    padding: 8,
  },
  closeTermsText: {
    color: colors.accent,
    fontSize: 15,
    fontWeight: "700",
  },
  termsScroll: {
    flex: 1,
  },
  termsContent: {
    padding: 18,
    gap: 16,
  },
  termsIntro: {
    color: colors.text,
    fontSize: 15,
    lineHeight: 23,
  },
  termsSection: {
    gap: 8,
  },
  termsSectionTitle: {
    color: colors.text,
    fontSize: 16,
    lineHeight: 22,
    fontWeight: "800",
  },
  termsClause: {
    color: colors.text,
    fontSize: 14,
    lineHeight: 21,
  },
  termsClosing: {
    color: colors.text,
    fontSize: 14,
    lineHeight: 21,
    paddingBottom: 8,
  },
  termsModalFooter: {
    paddingHorizontal: 18,
    paddingVertical: 14,
    borderTopWidth: 1,
    borderTopColor: colors.line,
    gap: 10,
  },
  doneTermsButton: {
    minHeight: 48,
    borderRadius: 12,
    backgroundColor: colors.accent,
    alignItems: "center",
    justifyContent: "center",
  },
  doneTermsText: {
    color: colors.accentText,
    fontSize: 15,
    fontWeight: "700",
  },
  error: {
    color: colors.mode === "dark" ? "#F28B82" : "#9B2C2C",
    fontSize: 14,
    lineHeight: 20,
  },
  notice: {
    color: colors.accent,
    fontSize: 14,
    lineHeight: 20,
  },
  submitButton: {
    backgroundColor: colors.accent,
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
    color: colors.accentText,
    fontSize: 16,
    fontWeight: "700",
  },
  });
}
