import { API_URL } from "../../shared/api";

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
  submittedAt: string;
  owner: {
    id: string;
    name: string;
    email: string;
    phone: string;
    isVerified: boolean;
  };
  services: {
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

export type AdminDashboardSummary = {
  customers: number;
  partners: number;
  businesses: number;
  pendingBusinesses: number;
  verifiedBusinesses: number;
  rejectedBusinesses: number;
};

export type AdminAccount = {
  id: string;
  name: string;
  email: string;
  phone: string;
  createdAt: string;
  isVerified?: boolean;
  shopCount?: number;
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

export type AdminSearchResult = {
  customers: {
    id: string;
    name: string;
    email: string;
    phone: string;
    createdAt: string;
  }[];
  partners: (AdminAccount & { isVerified: boolean })[];
  businesses: {
    id: string;
    name: string;
    phone: string;
    address: string;
    city: string;
    state: string;
    status: "pending" | "verified" | "rejected";
    createdAt: string;
    ownerName: string;
    ownerEmail: string;
  }[];
};

export type AdminDirectoryPage<T> = {
  items: T[];
  total: number;
  page: number;
  pageSize: number;
};

type AdminSession = {
  token: string;
  admin: {
    name: string;
    email: string;
  };
};

async function request<T>(
  path: string,
  token?: string,
  body?: unknown,
  method?: "GET" | "POST",
): Promise<T> {
  if (!API_URL) {
    throw new Error("Set EXPO_PUBLIC_API_URL to the deployed GroomX API address.");
  }

  const headers: Record<string, string> = {};
  if (body !== undefined) {
    headers["content-type"] = "application/json";
  }
  if (token) {
    headers.authorization = `Bearer ${token}`;
  }

  const response = await fetch(`${API_URL}${path}`, {
    method: method ?? (body === undefined ? "GET" : "POST"),
    headers,
    body: body === undefined ? undefined : JSON.stringify(body),
  });

  let payload: unknown;
  try {
    payload = await response.json();
  } catch {
    throw new Error("The server returned a response that could not be read.");
  }

  if (!response.ok) {
    const message =
      typeof payload === "object" &&
      payload !== null &&
      "error" in payload &&
      typeof payload.error === "string"
        ? payload.error
        : "The request could not be completed.";
    throw new Error(message);
  }

  return payload as T;
}

export function logInAdmin(input: { email: string; password: string }): Promise<AdminSession> {
  return request<AdminSession>("/admin/login", undefined, input);
}

export function getPendingShopApplications(
  token: string,
): Promise<{ shops: AdminShopApplication[] }> {
  return request<{ shops: AdminShopApplication[] }>("/admin/shops", token);
}

export function getPendingPartnerApplications(
  token: string,
): Promise<{ partners: (AdminAccount & { shopCount: number })[] }> {
  return request<{ partners: (AdminAccount & { shopCount: number })[] }>(
    "/admin/partner-applications",
    token,
  );
}

export function getAdminDashboardSummary(token: string): Promise<AdminDashboardSummary> {
  return request<AdminDashboardSummary>("/admin/dashboard", token);
}

export function getAdminCustomers(
  token: string,
  page: number,
): Promise<AdminDirectoryPage<AdminAccount>> {
  return request<AdminDirectoryPage<AdminAccount>>(`/admin/customers?page=${page}`, token);
}

export function getAdminPartners(
  token: string,
  page: number,
): Promise<AdminDirectoryPage<AdminAccount>> {
  return request<AdminDirectoryPage<AdminAccount>>(`/admin/partners?page=${page}`, token);
}

export function getAdminBusinesses(
  token: string,
  page: number,
): Promise<AdminDirectoryPage<AdminBusiness>> {
  return request<AdminDirectoryPage<AdminBusiness>>(`/admin/businesses?page=${page}`, token);
}

export function searchAdminRecords(
  token: string,
  query: string,
): Promise<AdminSearchResult> {
  return request<AdminSearchResult>(
    `/admin/search?q=${encodeURIComponent(query.trim())}`,
    token,
  );
}

export function approveShopApplication(token: string, shopId: string): Promise<{ ok: boolean }> {
  return request<{ ok: boolean }>(
    `/admin/shops/${encodeURIComponent(shopId)}/approve`,
    token,
    undefined,
    "POST",
  );
}

export function approvePartnerAccount(token: string, partnerId: string): Promise<{ ok: boolean }> {
  return request<{ ok: boolean }>(
    `/admin/partners/${encodeURIComponent(partnerId)}/approve`,
    token,
    undefined,
    "POST",
  );
}

export function rejectShopApplication(token: string, shopId: string): Promise<{ ok: boolean }> {
  return request<{ ok: boolean }>(
    `/admin/shops/${encodeURIComponent(shopId)}/reject`,
    token,
    undefined,
    "POST",
  );
}
