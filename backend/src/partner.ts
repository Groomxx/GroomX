import { supabase } from "./supabase.ts";
import { normalizeIndianPhone } from "./identity.ts";
import { parsePartnerShopProfileUpdate, type PartnerShopProfileUpdate } from "./profileInputs.ts";

export type ShopApplicationBody = {
  submissionKey?: string;
  name?: string;
  description?: string;
  phone?: string;
  address?: string;
  area?: string;
  city?: string;
  state?: string;
  postalCode?: string;
  category?: string;
  priceFrom?: string;
  bookingCapacity?: string;
  latitude?: string;
  longitude?: string;
  termsAccepted?: boolean;
  termsVersion?: string;
  services?: ShopApplicationService[];
  openingHours?: ShopApplicationOpeningHour[];
};

export type ShopApplicationService = {
  name: string;
  minutes: string;
  price: string;
  audiences: ("men" | "women" | "children")[];
};

export type ShopApplicationOpeningHour = {
  day: string;
  open: boolean;
  opensAt: string;
  closesAt: string;
};

export type PartnerShop = {
  id: string;
  name: string;
  description: string;
  phone: string;
  address: string;
  area: string;
  city: string;
  state: string;
  postalCode: string;
  category: string;
  priceFrom: number;
  bookingCapacity: number;
  photoUrl: string | null;
  photoUrls: string[];
  photoPaths: string[];
  latitude: number;
  longitude: number;
  verificationStatus: "pending" | "verified" | "rejected";
  services: {
    id: string;
    name: string;
    minutes: number;
    price: number;
    audiences: ("men" | "women" | "children")[];
  }[];
  openingHours: {
    day: string;
    open: boolean;
    opensAt: string | null;
    closesAt: string | null;
  }[];
};

const categories = ["haircut", "beard", "spa", "massage"];
const audiences = ["men", "women", "children"] as const;
const weekdays = ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"];
const timePattern = /^([01]\d|2[0-3]):[0-5]\d$/;
const shopResponseColumns =
  "id, name, description, phone, address, area, city, state, postal_code, category, price_from, booking_capacity, photo_url, photo_urls, latitude, longitude, verification_status, services, opening_hours";

function clean(value: string | undefined): string {
  return value?.trim() ?? "";
}

function isOwnedShopPhotoPath(path: string, ownerId: string, shopId: string): boolean {
  const [ownerFolder, shopFolder, filename, ...extra] = path.split("/");
  return ownerFolder === `partner-${ownerId}` &&
    shopFolder === `shop-${shopId}` &&
    extra.length === 0 &&
    /^[A-Za-z0-9_-]+\.(jpe?g|png|webp)$/i.test(filename ?? "");
}

function toPartnerShop(row: {
  id: string;
  name: string;
  description: string;
  phone: string;
  address: string;
  area: string;
  city: string;
  state: string;
  postal_code: string;
  category: string;
  price_from: number;
  booking_capacity: number;
  photo_url: string | null;
  photo_urls: string[];
  latitude: number;
  longitude: number;
  verification_status: "pending" | "verified" | "rejected";
  services: {
    name: string;
    minutes: number;
    price: number;
    audiences: ("men" | "women" | "children")[];
  }[];
  opening_hours: {
    day: string;
    open: boolean;
    opensAt: string | null;
    closesAt: string | null;
  }[];
}): PartnerShop {
  return {
    id: row.id,
    name: row.name,
    description: row.description,
    phone: row.phone,
    address: row.address,
    area: row.area,
    city: row.city,
    state: row.state,
    postalCode: row.postal_code,
    category: row.category,
    priceFrom: row.price_from,
    bookingCapacity: row.booking_capacity,
    photoUrl: row.photo_url,
    photoPaths: row.photo_urls,
    photoUrls: row.photo_urls.map((path) =>
      path.startsWith("http")
        ? path
        : supabase.storage.from("shop-photos").getPublicUrl(path).data.publicUrl,
    ),
    latitude: row.latitude,
    longitude: row.longitude,
    verificationStatus: row.verification_status,
    services: row.services.map((service, index) => ({ id: `${row.id}-service-${index}`, ...service })),
    openingHours: row.opening_hours,
  };
}

export async function updatePartnerShopProfile(
  ownerId: string,
  shopId: string,
  input: PartnerShopProfileUpdate,
): Promise<{ shop: PartnerShop } | { error: string }> {
  const parsed = parsePartnerShopProfileUpdate(input);
  if ("error" in parsed) {
    return parsed;
  }
  const details = parsed.value;
  const { data, error } = await supabase
    .from("partner_shops")
    .update({
      name: details.name,
      description: details.description,
      phone: details.phone,
      address: details.address,
      area: details.area,
      city: details.city,
      state: details.state,
      postal_code: details.postalCode,
      opening_hours: details.openingHours,
    })
    .eq("id", shopId)
    .eq("owner_id", ownerId)
    .select(shopResponseColumns)
    .maybeSingle();

  if (error) {
    console.error("Partner shop profile update failed:", { code: error.code ?? null });
    return { error: "Could not save your shop details. Please try again." };
  }
  if (!data) {
    return { error: "This shop is not available for your Partner account." };
  }
  return { shop: toPartnerShop(data) };
}

export async function createShopApplication(
  ownerId: string,
  body: ShopApplicationBody,
): Promise<{ shop: PartnerShop } | { error: string }> {
  const submissionKey = clean(body.submissionKey);
  if (!/^[A-Za-z0-9_-]{20,100}$/.test(submissionKey)) {
    return { error: "Could not identify this shop submission. Please retry." };
  }
  const { data: partner, error: partnerError } = await supabase
    .from("partner_accounts")
    .select("phone")
    .eq("id", ownerId)
    .maybeSingle();
  if (partnerError || !partner) {
    console.error("Shop application owner could not be verified:", partnerError?.message ?? "No partner account.");
    return { error: "Could not verify the partner account. Please log in again." };
  }
  const { data: existingSubmission, error: submissionError } = await supabase
    .from("partner_shops")
    .select(shopResponseColumns)
    .eq("owner_id", ownerId)
    .eq("submission_key", submissionKey)
    .maybeSingle();
  if (submissionError) {
    console.error(`Shop submission key lookup failed: ${submissionError.code ?? ""} ${submissionError.message}`);
    return { error: "Could not check the existing shop submission. Please retry." };
  }
  if (existingSubmission) {
    return { shop: toPartnerShop(existingSubmission) };
  }
  const normalized = normalizeShopApplicationBody(body);
  if ("error" in normalized) {
    return normalized;
  }
  if (normalized.application.phone !== normalizeIndianPhone(partner.phone)) {
    return { error: "The shop contact number must match your Partner account phone number." };
  }
  const application = normalized.application;
  const { data, error } = await supabase
    .from("partner_shops")
    .insert({
      owner_id: ownerId,
      submission_key: application.submissionKey,
      name: application.name,
      description: application.description,
      phone: application.phone,
      address: application.address,
      area: application.area,
      city: application.city,
      state: application.state,
      postal_code: application.postalCode,
      category: application.category,
      price_from: application.priceFrom,
      booking_capacity: application.bookingCapacity,
      photo_url: null,
      latitude: application.latitude,
      longitude: application.longitude,
      verification_status: "pending",
      terms_accepted_at: new Date().toISOString(),
      terms_version: application.termsVersion,
      services: application.services,
      opening_hours: application.openingHours,
    })
    .select(shopResponseColumns)
    .single();

  if (error) {
    if (error.code === "23505") {
      const { data: concurrentSubmission, error: retryError } = await supabase
        .from("partner_shops")
        .select(shopResponseColumns)
        .eq("owner_id", ownerId)
        .eq("submission_key", submissionKey)
        .maybeSingle();
      if (!retryError && concurrentSubmission) {
        return { shop: toPartnerShop(concurrentSubmission) };
      }
    }
    console.error(`Shop application save failed: ${error.code ?? ""} ${error.message}`);
    return { error: "Could not submit the shop. Check the partner database setup, then try again." };
  }

  return { shop: toPartnerShop(data) };
}

type NormalizedShopApplication = {
  submissionKey: string;
  name: string;
  description: string;
  phone: string;
  address: string;
  area: string;
  city: string;
  state: string;
  postalCode: string;
  category: string;
  priceFrom: number;
  bookingCapacity: number;
  latitude: number;
  longitude: number;
  termsVersion: string;
  services: {
    name: string;
    minutes: number;
    price: number;
    audiences: ("men" | "women" | "children")[];
  }[];
  openingHours: PartnerShop["openingHours"];
};

export function normalizeShopApplicationBody(
  body: ShopApplicationBody,
): { application: NormalizedShopApplication } | { error: string } {
  const name = clean(body.name);
  const description = clean(body.description);
  const phone = normalizeIndianPhone(clean(body.phone));
  const address = clean(body.address);
  const area = clean(body.area);
  const city = clean(body.city);
  const state = clean(body.state);
  const postalCode = clean(body.postalCode).replace(/\D/g, "");
  const category = clean(body.category).toLowerCase();
  const priceFrom = Number(body.priceFrom);
  const bookingCapacity = Number(body.bookingCapacity);
  const latitude = Number(body.latitude);
  const longitude = Number(body.longitude);
  const termsVersion = clean(body.termsVersion);
  const submissionKey = clean(body.submissionKey);
  const serviceInputs = body.services ?? [];
  const openingHourInputs = body.openingHours ?? [];

  if (!/^[A-Za-z0-9_-]{20,100}$/.test(submissionKey)) {
    return { error: "Could not identify this shop submission. Please retry." };
  }
  if (body.termsAccepted !== true || !termsVersion) {
    return { error: "Read and accept the Salon Partner Terms & Conditions before submitting." };
  }
  if (name.length < 2 || address.length < 5 || area.length < 2 || city.length < 2 || state.length < 2) {
    return { error: "Enter the shop name and full shop address." };
  }
  if (!/^[6-9]\d{9}$/.test(phone) || postalCode.length !== 6) {
    return { error: "Enter a valid Indian mobile number and 6-digit PIN code." };
  }
  if (!categories.includes(category)) {
    return { error: "Choose a valid shop category." };
  }
  if (!Number.isInteger(priceFrom) || priceFrom < 0) {
    return { error: "Enter a valid starting price." };
  }
  if (!Number.isInteger(bookingCapacity) || bookingCapacity < 1 || bookingCapacity > 50) {
    return { error: "Enter a valid number of chairs or barbers (1–50)." };
  }
  if (
    !body.latitude?.trim() ||
    !body.longitude?.trim() ||
    !Number.isFinite(latitude) ||
    latitude < -90 ||
    latitude > 90 ||
    !Number.isFinite(longitude) ||
    longitude < -180 ||
    longitude > 180
  ) {
    return { error: "Choose the shop's location on the map." };
  }
  if (serviceInputs.length === 0 || serviceInputs.length > 30) {
    return { error: "Add between 1 and 30 shop services." };
  }

  const services: NormalizedShopApplication["services"] = [];
  for (const service of serviceInputs) {
    const serviceName = service.name.trim();
    const minutes = Number(service.minutes);
    const servicePrice = Number(service.price);
    const serviceAudiences = [...new Set(service.audiences)];
    if (
      serviceName.length < 2 ||
      serviceName.length > 80 ||
      !Number.isInteger(minutes) ||
      minutes < 5 ||
      minutes > 480 ||
      !Number.isInteger(servicePrice) ||
      servicePrice < 0 ||
      servicePrice > 1000000 ||
      serviceAudiences.length === 0 ||
      serviceAudiences.some((audience) => !audiences.includes(audience))
    ) {
      return { error: "Check each service name, duration, price, and customer group." };
    }

    services.push({
      name: serviceName,
      minutes,
      price: servicePrice,
      audiences: serviceAudiences,
    });
  }

  if (openingHourInputs.length !== weekdays.length) {
    return { error: "Add opening hours for all seven days." };
  }

  const openingHours: PartnerShop["openingHours"] = [];
  for (const day of weekdays) {
    const hours = openingHourInputs.find((entry) => entry.day === day);
    if (!hours) {
      return { error: "Add opening hours for all seven days." };
    }
    if (hours.open && (
      !timePattern.test(hours.opensAt) ||
      !timePattern.test(hours.closesAt) ||
      hours.opensAt >= hours.closesAt
    )) {
      return { error: `Enter valid opening and closing times for ${day}.` };
    }
    openingHours.push({
      day,
      open: hours.open,
      opensAt: hours.open ? hours.opensAt : null,
      closesAt: hours.open ? hours.closesAt : null,
    });
  }
  if (!openingHours.some((hours) => hours.open)) {
    return { error: "Mark at least one day as open." };
  }

  return {
    application: {
      submissionKey,
      name,
      description,
      phone,
      address,
      area,
      city,
      state,
      postalCode,
      category,
      priceFrom,
      bookingCapacity,
      latitude,
      longitude,
      termsVersion,
      services,
      openingHours,
    },
  };
}

export async function savePartnerShopPhotos(
  ownerId: string,
  shopId: string,
  paths: string[],
  onboardingOnly = false,
): Promise<{ photoUrls: string[]; photoPaths: string[] } | { error: string }> {
  if (paths.length > 4 || new Set(paths).size !== paths.length ||
    paths.some((path) => !isOwnedShopPhotoPath(path, ownerId, shopId))) {
    return { error: "Shop photo references are invalid." };
  }

  const { data: shop, error: shopError } = await supabase
    .from("partner_shops")
    .select("id, photo_urls, verification_status")
    .eq("id", shopId)
    .eq("owner_id", ownerId)
    .maybeSingle();
  if (shopError || !shop) {
    return { error: "This shop does not belong to your Partner account." };
  }
  if (onboardingOnly && shop.verification_status !== "pending") {
    return { error: "Pending Partners may only update photos for a shop still under review." };
  }
  const { data: objects, error: listError } = await supabase.storage
    .from("shop-photos")
    .list(`partner-${ownerId}/shop-${shopId}`, { limit: 100 });
  if (listError) {
    console.error(`Uploaded shop photos could not be verified: ${listError.message}`);
    return { error: "Could not verify the uploaded shop photos. Please retry." };
  }
  const objectNames = new Set(objects.map((object) => object.name));
  if (paths.some((path) => !objectNames.has(path.split("/").pop() ?? ""))) {
    return { error: "One or more selected shop photos could not be found in Storage." };
  }

  const photoUrls = paths.map((path) =>
    supabase.storage.from("shop-photos").getPublicUrl(path).data.publicUrl,
  );
  const { error } = await supabase
    .from("partner_shops")
    .update({
      photo_urls: paths,
      photo_url: photoUrls[0] ?? null,
    })
    .eq("id", shopId)
    .eq("owner_id", ownerId);
  if (error) {
    console.error(`Shop photos could not be saved: ${error.code ?? ""} ${error.message}`);
    return { error: "Photos uploaded but could not be attached to the shop. Please retry." };
  }

  const existingPaths = (shop.photo_urls ?? []) as string[];
  const removedPaths = existingPaths.filter((path) => !paths.includes(path) && !path.startsWith("http"));
  if (removedPaths.length > 0) {
    const { error: cleanupError } = await supabase.storage
      .from("shop-photos")
      .remove(removedPaths);
    if (cleanupError) {
      console.error(`Removed shop photos could not be deleted from Storage: ${cleanupError.message}`);
    }
  }

  return { photoUrls, photoPaths: paths };
}

export async function removeUnattachedPartnerShopPhotos(
  ownerId: string,
  shopId: string,
  paths: string[],
  onboardingOnly = false,
): Promise<{ ok: true } | { error: string }> {
  if (paths.length > 4 || new Set(paths).size !== paths.length ||
    paths.some((path) => !isOwnedShopPhotoPath(path, ownerId, shopId))) {
    return { error: "Shop photo references are invalid." };
  }
  const { data: shop, error } = await supabase
    .from("partner_shops")
    .select("id, photo_urls, verification_status")
    .eq("id", shopId)
    .eq("owner_id", ownerId)
    .maybeSingle();
  if (error || !shop) {
    return { error: "This shop does not belong to your Partner account." };
  }
  if (onboardingOnly && shop.verification_status !== "pending") {
    return { error: "Pending Partners may only manage photos for a shop still under review." };
  }
  if (paths.some((path) => shop.photo_urls.includes(path))) {
    return { error: "Photos that are already attached to the shop cannot be removed this way." };
  }
  if (paths.length === 0) return { ok: true };

  const { error: removeError } = await supabase.storage
    .from("shop-photos")
    .remove(paths);
  if (removeError) {
    console.error(`Unattached shop photo cleanup failed: ${removeError.message}`);
    return { error: "Could not clean up uploaded shop photos. Contact support." };
  }
  return { ok: true };
}

export async function deleteIncompletePartnerShop(
  ownerId: string,
  shopId: string,
): Promise<{ ok: true } | { error: string }> {
  const { data: shop, error: shopError } = await supabase
    .from("partner_shops")
    .select("id, verification_status")
    .eq("id", shopId)
    .eq("owner_id", ownerId)
    .maybeSingle();
  if (shopError || !shop || shop.verification_status !== "pending") {
    return { error: "This incomplete shop application is not available for cleanup." };
  }

  const bucket = supabase.storage.from("shop-photos");
  const prefix = `partner-${ownerId}/shop-${shopId}`;
  const { data: objects, error: listError } = await bucket.list(prefix, { limit: 100 });
  if (listError) {
    console.error(`Shop photo cleanup listing failed: ${listError.message}`);
    return { error: "Could not clean up uploaded shop photos. Contact support." };
  }
  if (objects.length > 0) {
    const { error: removeError } = await bucket.remove(
      objects.map((object) => `${prefix}/${object.name}`),
    );
    if (removeError) {
      console.error(`Shop photo cleanup failed: ${removeError.message}`);
      return { error: "Could not clean up uploaded shop photos. Contact support." };
    }
  }

  const { error } = await supabase
    .from("partner_shops")
    .delete()
    .eq("id", shopId)
    .eq("owner_id", ownerId)
    .eq("verification_status", "pending");
  if (error) {
    console.error(`Incomplete shop cleanup failed: ${error.code ?? ""} ${error.message}`);
    return { error: "Could not remove the incomplete shop application." };
  }
  return { ok: true };
}

export async function listOwnerShops(ownerId: string): Promise<PartnerShop[]> {
  const { data, error } = await supabase
    .from("partner_shops")
    .select(
      "id, name, description, phone, address, area, city, state, postal_code, category, price_from, booking_capacity, photo_url, photo_urls, latitude, longitude, verification_status, services, opening_hours",
    )
    .eq("owner_id", ownerId)
    .order("created_at", { ascending: false });

  if (error) {
    throw new Error(`Could not load partner shops: ${error.message}`);
  }

  return data.map(toPartnerShop);
}

export async function listVerifiedShops(): Promise<PartnerShop[]> {
  const { data, error } = await supabase
    .from("partner_shops")
    .select(
      "id, name, description, phone, address, area, city, state, postal_code, category, price_from, booking_capacity, photo_url, photo_urls, latitude, longitude, verification_status, services, opening_hours",
    )
    .eq("verification_status", "verified")
    .order("created_at", { ascending: false });

  if (error) {
    throw new Error(`Could not load verified shops: ${error.message}`);
  }

  return data.map(toPartnerShop);
}
