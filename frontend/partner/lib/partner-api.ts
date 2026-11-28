import { API_URL } from "../../shared/api";

export type ServiceAudience = "men" | "women" | "children";

export type PartnerAccountInput = {
  firstName: string;
  lastName: string;
  phone: string;
  email: string;
  password: string;
};

export type ShopApplicationInput = {
  name: string;
  description: string;
  phone: string;
  address: string;
  area: string;
  city: string;
  state: string;
  postalCode: string;
  category: string;
  priceFrom: string;
  bookingCapacity: string;
  photoUrl: string;
  latitude: string;
  longitude: string;
  services: {
    name: string;
    minutes: string;
    price: string;
    audiences: ServiceAudience[];
  }[];
  openingHours: {
    day: string;
    open: boolean;
    opensAt: string;
    closesAt: string;
  }[];
};

export type ShopApplicationSubmission = ShopApplicationInput & {
  termsAccepted: true;
  termsVersion: string;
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
    audiences: ServiceAudience[];
  }[];
  openingHours: {
    day: string;
    open: boolean;
    opensAt: string | null;
    closesAt: string | null;
  }[];
};

export type PartnerBooking = {
  id: string;
  shopId: string;
  shopName: string;
  startsAt: string;
  endsAt: string;
  services: { id: string; name: string; minutes: number; price: number }[];
  totalPrice: number;
  paymentMethod: "pay_at_shop" | "razorpay";
  paymentStatus: string;
  platformFeePaise: number;
  platformFeeStatus: string;
  approvalExpiresAt: string | null;
  status: "pending_payment" | "pending_approval" | "confirmed" | "cancelled" | "completed" | "expired" | "payment_conflict";
  customerName?: string;
  customerPhone?: string;
};

type AccountResponse = {
  token: string;
  partner: {
    name: string;
    email: string;
    phone: string;
  };
};

async function request<T>(
  path: string,
  token?: string,
  body?: unknown,
  method?: "GET" | "POST" | "PATCH",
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
      typeof payload === "object" && payload !== null && "error" in payload && typeof payload.error === "string"
        ? payload.error
        : "The request could not be completed.";
    throw new Error(message);
  }

  return payload as T;
}

export function signUpPartner(input: PartnerAccountInput): Promise<AccountResponse> {
  return request<AccountResponse>("/partner/signup", undefined, input);
}

export function logInPartner(input: {
  email: string;
  password: string;
}): Promise<AccountResponse> {
  return request<AccountResponse>("/partner/login", undefined, input);
}

export function submitShopApplication(
  token: string,
  input: ShopApplicationSubmission,
): Promise<{ shop: PartnerShop }> {
  return request<{ shop: PartnerShop }>("/partner/shops", token, input);
}

export function getMyShops(token: string): Promise<{ shops: PartnerShop[] }> {
  return request<{ shops: PartnerShop[] }>("/partner/shops", token);
}

export function getPartnerBookings(
  token: string,
  shopId: string,
): Promise<{ bookings: PartnerBooking[] }> {
  return request<{ bookings: PartnerBooking[] }>(
    `/partner/bookings?shopId=${encodeURIComponent(shopId)}`,
    token,
  );
}

export function updatePartnerBooking(
  token: string,
  bookingId: string,
  status: "cancelled" | "completed" | "approved" | "declined",
): Promise<{ ok: boolean }> {
  return request<{ ok: boolean }>(
    `/partner/bookings/${encodeURIComponent(bookingId)}`,
    token,
    { status },
    "PATCH",
  );
}

export function markPartnerBookingPaid(token: string, bookingId: string): Promise<{ ok: boolean }> {
  return request<{ ok: boolean }>(
    `/partner/bookings/${encodeURIComponent(bookingId)}`,
    token,
    { paymentStatus: "paid" },
    "PATCH",
  );
}
