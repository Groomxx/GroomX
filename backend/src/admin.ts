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
  photo_urls: string[];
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
  is_verified: boolean;
};

export type AdminDashboardSummary = {
  customers: number;
  partners: number;
  businesses: number;
  pendingBusinesses: number;
  verifiedBusinesses: number;
  rejectedBusinesses: number;
};

export type AdminDirectoryPage<T> = {
  items: T[];
  total: number;
  page: number;
  pageSize: number;
};

type AdminAccountRow = {
  id: string;
  first_name: string;
  second_name: string | null;
  last_name: string;
  email: string;
  phone: string;
  created_at: string;
  is_verified?: boolean;
};

export type AdminAccount = {
  id: string;
  name: string;
  email: string;
  phone: string;
  createdAt: string;
  isVerified?: boolean;
};

type AdminBusinessRow = {
  id: string;
  owner_id: string;
  name: string;
  category: string;
  city: string;
  state: string;
  verification_status: "pending" | "verified" | "rejected";
  created_at: string;
};

export type AdminBusiness = {
  id: string;
  name: string;
  city: string;
  state: string;
  status: "pending" | "verified" | "rejected";
  createdAt: string;
  ownerName: string;
  ownerEmail: string;
  ownerPhone: string;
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
  photoUrls: string[];
  latitude: number;
  longitude: number;
  services: AdminService[];
  openingHours: AdminOpeningHour[];
  submittedAt: string;
  owner: {
    id: string;
    name: string;
    email: string;
    phone: string;
    isVerified: boolean;
  };
};

export async function getAdminDashboardSummary(): Promise<AdminDashboardSummary> {
  const [customers, partners, businesses, pendingBusinesses, verifiedBusinesses, rejectedBusinesses] =
    await Promise.all([
      supabase.from("users").select("id", { count: "exact", head: true }),
      supabase
        .from("partner_accounts")
        .select("id", { count: "exact", head: true })
        .eq("is_verified", true),
      supabase
        .from("partner_shops")
        .select("id", { count: "exact", head: true })
        .eq("verification_status", "verified"),
      supabase
        .from("partner_shops")
        .select("id", { count: "exact", head: true })
        .eq("verification_status", "pending"),
      supabase
        .from("partner_shops")
        .select("id", { count: "exact", head: true })
        .eq("verification_status", "verified"),
      supabase
        .from("partner_shops")
        .select("id", { count: "exact", head: true })
        .eq("verification_status", "rejected"),
    ]);

  const result = [
    customers,
    partners,
    businesses,
    pendingBusinesses,
    verifiedBusinesses,
    rejectedBusinesses,
  ].find((item) => item.error);
  if (result?.error) {
    throw new Error(`Could not load admin dashboard totals: ${result.error.message}`);
  }

  return {
    customers: customers.count ?? 0,
    partners: partners.count ?? 0,
    businesses: businesses.count ?? 0,
    pendingBusinesses: pendingBusinesses.count ?? 0,
    verifiedBusinesses: verifiedBusinesses.count ?? 0,
    rejectedBusinesses: rejectedBusinesses.count ?? 0,
  };
}

function accountName(row: AdminAccountRow): string {
  return [row.first_name, row.second_name, row.last_name]
    .map((part) => part?.trim() ?? "")
    .filter(Boolean)
    .join(" ");
}

function accountPage(
  rows: AdminAccountRow[],
  total: number,
  page: number,
  pageSize: number,
): AdminDirectoryPage<AdminAccount> {
  return {
    items: rows.map((row) => ({
      id: row.id,
      name: accountName(row) || "Account",
      email: row.email,
      phone: row.phone,
      createdAt: row.created_at,
      ...(row.is_verified === undefined ? {} : { isVerified: row.is_verified }),
    })),
    total,
    page,
    pageSize,
  };
}

export async function listAdminCustomers(
  page: number,
  pageSize: number,
): Promise<AdminDirectoryPage<AdminAccount>> {
  const from = (page - 1) * pageSize;
  const { data, count, error } = await supabase
    .from("users")
    .select("id, first_name, second_name, last_name, email, phone, created_at", { count: "exact" })
    .order("created_at", { ascending: false })
    .range(from, from + pageSize - 1);

  if (error) {
    throw new Error(`Could not load customer accounts: ${error.message}`);
  }
  return accountPage((data ?? []) as AdminAccountRow[], count ?? 0, page, pageSize);
}

export async function listAdminPartners(
  page: number,
  pageSize: number,
): Promise<AdminDirectoryPage<AdminAccount>> {
  const from = (page - 1) * pageSize;
  const { data, count, error } = await supabase
    .from("partner_accounts")
    .select("id, first_name, second_name, last_name, email, phone, is_verified, created_at", { count: "exact" })
    .eq("is_verified", true)
    .order("created_at", { ascending: false })
    .range(from, from + pageSize - 1);

  if (error) {
    throw new Error(`Could not load partner accounts: ${error.message}`);
  }
  return accountPage((data ?? []) as AdminAccountRow[], count ?? 0, page, pageSize);
}

export async function listPendingPartnerApplications(): Promise<Array<AdminAccount & { shopCount: number }>> {
  const { data: partners, error: partnerError } = await supabase
    .from("partner_accounts")
    .select("id, first_name, second_name, last_name, email, phone, is_verified, created_at")
    .eq("is_verified", false)
    .order("created_at", { ascending: true });

  if (partnerError) {
    throw new Error(`Could not load pending Partner applications: ${partnerError.message}`);
  }
  if (!partners || partners.length === 0) return [];

  const partnerIds = partners.map((partner) => partner.id);
  const { data: shops, error: shopError } = await supabase
    .from("partner_shops")
    .select("owner_id")
    .in("owner_id", partnerIds);
  if (shopError) {
    throw new Error(`Could not check submitted Partner applications: ${shopError.message}`);
  }

  const shopCounts = new Map<string, number>();
  for (const shop of shops ?? []) {
    shopCounts.set(shop.owner_id, (shopCounts.get(shop.owner_id) ?? 0) + 1);
  }
  return (partners as AdminAccountRow[])
    .filter((partner) => shopCounts.has(partner.id))
    .map((partner) => ({
      id: partner.id,
      name: accountName(partner) || "Partner",
      email: partner.email,
      phone: partner.phone,
      createdAt: partner.created_at,
      isVerified: false,
      shopCount: shopCounts.get(partner.id) ?? 0,
    }));
}

export async function listAdminBusinesses(
  page: number,
  pageSize: number,
): Promise<AdminDirectoryPage<AdminBusiness>> {
  const from = (page - 1) * pageSize;
  const { data, count, error } = await supabase
    .from("partner_shops")
    .select("id, owner_id, name, category, city, state, verification_status, created_at", { count: "exact" })
    .eq("verification_status", "verified")
    .order("created_at", { ascending: false })
    .range(from, from + pageSize - 1);

  if (error) {
    throw new Error(`Could not load businesses: ${error.message}`);
  }

  const businesses = (data ?? []) as AdminBusinessRow[];
  const ownerIds = [...new Set(businesses.map((business) => business.owner_id))];
  if (ownerIds.length === 0) {
    return { items: [], total: count ?? 0, page, pageSize };
  }

  const { data: ownerData, error: ownerError } = await supabase
    .from("partner_accounts")
    .select("id, first_name, second_name, last_name, email, phone")
    .in("id", ownerIds);

  if (ownerError) {
    throw new Error(`Could not load business owner details: ${ownerError.message}`);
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

  return {
    items: businesses.map((business) => {
      const owner = owners.get(business.owner_id);
      return {
        id: business.id,
        name: business.name,
        category: business.category,
        city: business.city,
        state: business.state,
        status: business.verification_status,
        createdAt: business.created_at,
        ownerName: owner?.name || "Partner account unavailable",
        ownerEmail: owner?.email ?? "",
        ownerPhone: owner?.phone ?? "",
      };
    }),
    total: count ?? 0,
    page,
    pageSize,
  };
}

export async function listPendingShopApplications(): Promise<AdminShopApplication[]> {
  const { data, error } = await supabase
    .from("partner_shops")
    .select(
      "id, owner_id, name, description, phone, address, area, city, state, postal_code, category, price_from, booking_capacity, photo_url, photo_urls, latitude, longitude, services, opening_hours, created_at",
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
    .select("id, first_name, second_name, last_name, email, phone, is_verified")
    .in("id", ownerIds);

  if (ownerError) {
    throw new Error(`Could not load shop applicant details: ${ownerError.message}`);
  }

  const owners = new Map(
    ((ownerData ?? []) as OwnerRow[]).map((owner) => [
      owner.id,
      {
        id: owner.id,
        name: [owner.first_name, owner.second_name, owner.last_name]
          .map((part) => part?.trim() ?? "")
          .filter(Boolean)
          .join(" "),
        email: owner.email,
        phone: owner.phone,
        isVerified: owner.is_verified,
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
      photoUrls: (shop.photo_urls ?? []).map((path) =>
        path.startsWith("http")
          ? path
          : supabase.storage.from("shop-photos").getPublicUrl(path).data.publicUrl,
      ),
      latitude: shop.latitude,
      longitude: shop.longitude,
      services: shop.services,
      openingHours: shop.opening_hours,
      submittedAt: shop.created_at,
      owner: {
        id: owner.id,
        name: owner.name || "Partner",
        email: owner.email,
        phone: owner.phone,
        isVerified: owner.isVerified,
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
    console.error("Shop approval Supabase update failed:", {
      code: error.code,
      message: error.message,
    });
    throw new Error(`Could not approve shop application: ${error.message}`);
  }

  return data !== null;
}

export async function approvePartnerAccount(partnerId: string): Promise<boolean> {
  const { data, error } = await supabase
    .from("partner_accounts")
    .update({ is_verified: true })
    .eq("id", partnerId)
    .eq("is_verified", false)
    .select("id")
    .maybeSingle();

  if (error) {
    console.error("Partner approval Supabase update failed:", {
      code: error.code,
      message: error.message,
    });
    throw new Error(`Could not approve Partner account: ${error.message}`);
  }

  return data !== null;
}
