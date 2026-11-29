import { supabase } from "./supabase.ts";

type AdminService = {
  name: string;
  minutes: number;
  price: number;
  audiences: ("men" | "women" | "children")[];
};

type AdminOpeningHour = {
  day: string;
  open: boolean;
  opensAt: string | null;
  closesAt: string | null;
};

type AdminShopRow = {
  id: string;
  owner_id: string;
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
  services: AdminService[];
  opening_hours: AdminOpeningHour[];
  created_at: string;
};

type OwnerRow = {
  id: string;
  first_name: string | null;
  second_name: string | null;
  last_name: string | null;
  email: string;
  phone: string;
};

export type AdminShopApplication = {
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
  services: AdminService[];
  openingHours: AdminOpeningHour[];
  submittedAt: string;
  owner: {
    name: string;
    email: string;
    phone: string;
  };
};

export async function listPendingShopApplications(): Promise<AdminShopApplication[]> {
  const { data, error } = await supabase
    .from("partner_shops")
    .select(
      "id, owner_id, name, description, phone, address, area, city, state, postal_code, category, price_from, booking_capacity, photo_url, latitude, longitude, services, opening_hours, created_at",
    )
    .eq("verification_status", "pending")
    .order("created_at", { ascending: true });

  if (error) {
    throw new Error(`Could not load pending shop applications: ${error.message}`);
  }

  const shops = (data ?? []) as AdminShopRow[];
  if (shops.length === 0) {
    return [];
  }

  const ownerIds = [...new Set(shops.map((shop) => shop.owner_id))];
  const { data: ownerData, error: ownerError } = await supabase
    .from("partner_accounts")
    .select("id, first_name, second_name, last_name, email, phone")
    .in("id", ownerIds);

  if (ownerError) {
    throw new Error(`Could not load shop applicant details: ${ownerError.message}`);
  }

  const owners = new Map(
    ((ownerData ?? []) as OwnerRow[]).map((owner) => [
      owner.id,
      {
        name: [owner.first_name, owner.second_name, owner.last_name]
          .map((part) => part?.trim() ?? "")
          .filter(Boolean)
          .join(" "),
        email: owner.email,
        phone: owner.phone,
      },
    ]),
  );

  return shops.map((shop) => {
    const owner = owners.get(shop.owner_id);
    if (!owner) {
      throw new Error(`Shop applicant account is missing for shop ${shop.id}.`);
    }

    return {
      id: shop.id,
      name: shop.name,
      description: shop.description,
      phone: shop.phone,
      address: shop.address,
      area: shop.area,
      city: shop.city,
      state: shop.state,
      postalCode: shop.postal_code,
      category: shop.category,
      priceFrom: shop.price_from,
      bookingCapacity: shop.booking_capacity,
      photoUrl: shop.photo_url,
      latitude: shop.latitude,
      longitude: shop.longitude,
      services: shop.services,
      openingHours: shop.opening_hours,
      submittedAt: shop.created_at,
      owner: {
        name: owner.name || "Partner",
        email: owner.email,
        phone: owner.phone,
      },
    };
  });
}

export async function approveShopApplication(shopId: string): Promise<boolean> {
  const { data, error } = await supabase
    .from("partner_shops")
    .update({ verification_status: "verified" })
    .eq("id", shopId)
    .eq("verification_status", "pending")
    .select("id")
    .maybeSingle();

  if (error) {
    throw new Error(`Could not approve shop application: ${error.message}`);
  }

  return data !== null;
}
