import { supabase } from "./supabase.ts";

export type ShopApplicationBody = {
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
  photoUrl?: string;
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

function clean(value: string | undefined): string {
  return value?.trim() ?? "";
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
    latitude: row.latitude,
    longitude: row.longitude,
    verificationStatus: row.verification_status,
    services: row.services.map((service, index) => ({ id: `${row.id}-service-${index}`, ...service })),
    openingHours: row.opening_hours,
  };
}

export async function createShopApplication(
  ownerId: string,
  body: ShopApplicationBody,
): Promise<{ shop: PartnerShop } | { error: string }> {
  const name = clean(body.name);
  const description = clean(body.description);
  const phone = clean(body.phone).replace(/\D/g, "");
  const address = clean(body.address);
  const area = clean(body.area);
  const city = clean(body.city);
  const state = clean(body.state);
  const postalCode = clean(body.postalCode).replace(/\D/g, "");
  const category = clean(body.category).toLowerCase();
  const priceFrom = Number(body.priceFrom);
  const bookingCapacity = Number(body.bookingCapacity);
  const photoUrl = clean(body.photoUrl);
  const latitude = Number(body.latitude);
  const longitude = Number(body.longitude);
  const termsVersion = clean(body.termsVersion);
  const serviceInputs = body.services ?? [];
  const openingHourInputs = body.openingHours ?? [];

  if (body.termsAccepted !== true || !termsVersion) {
    return { error: "Read and accept the Salon Partner Terms & Conditions before submitting." };
  }
  if (name.length < 2 || address.length < 5 || area.length < 2 || city.length < 2 || state.length < 2) {
    return { error: "Enter the shop name and full shop address." };
  }
  if (phone.length < 10 || postalCode.length !== 6) {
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

  const services: {
    name: string;
    minutes: number;
    price: number;
    audiences: ("men" | "women" | "children")[];
  }[] = [];
  for (const service of serviceInputs) {
    const serviceName = service.name.trim();
    const minutes = Number(service.minutes);
    const price = Number(service.price);
    const serviceAudiences = [...new Set(service.audiences)];
    if (
      serviceName.length < 2 ||
      serviceName.length > 80 ||
      !Number.isInteger(minutes) ||
      minutes < 5 ||
      minutes > 480 ||
      !Number.isInteger(price) ||
      price < 0 ||
      price > 1000000 ||
      serviceAudiences.length === 0 ||
      serviceAudiences.some((audience) => !audiences.includes(audience))
    ) {
      return { error: "Check each service name, duration, price, and customer group." };
    }

    services.push({
      name: serviceName,
      minutes,
      price,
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
  if (photoUrl && !photoUrl.startsWith("https://")) {
    return { error: "Shop photo links must start with https://." };
  }

  const { data, error } = await supabase
    .from("partner_shops")
    .insert({
      owner_id: ownerId,
      name,
      description,
      phone,
      address,
      area,
      city,
      state,
      postal_code: postalCode,
      category,
      price_from: priceFrom,
      booking_capacity: bookingCapacity,
      photo_url: photoUrl || null,
      latitude,
      longitude,
      verification_status: "pending",
      terms_accepted_at: new Date().toISOString(),
      terms_version: termsVersion,
      services,
      opening_hours: openingHours,
    })
    .select(
      "id, name, description, phone, address, area, city, state, postal_code, category, price_from, booking_capacity, photo_url, latitude, longitude, verification_status, services, opening_hours",
    )
    .single();

  if (error) {
    console.error(`Shop application save failed: ${error.code ?? ""} ${error.message}`);
    return { error: "Could not submit the shop. Check the partner database setup, then try again." };
  }

  return { shop: toPartnerShop(data) };
}

export async function listOwnerShops(ownerId: string): Promise<PartnerShop[]> {
  const { data, error } = await supabase
    .from("partner_shops")
    .select(
      "id, name, description, phone, address, area, city, state, postal_code, category, price_from, booking_capacity, photo_url, latitude, longitude, verification_status, services, opening_hours",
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
      "id, name, description, phone, address, area, city, state, postal_code, category, price_from, booking_capacity, photo_url, latitude, longitude, verification_status, services, opening_hours",
    )
    .eq("verification_status", "verified")
    .order("created_at", { ascending: false });

  if (error) {
    throw new Error(`Could not load verified shops: ${error.message}`);
  }

  return data.map(toPartnerShop);
}
