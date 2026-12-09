import { API_URL } from "../../shared/api";
import { getSupabaseClient } from "../../shared/supabase";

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
  status: "pending_payment" | "pending_approval" | "confirmed" | "checked_in" | "cancelled" | "completed" | "no_show" | "expired" | "payment_conflict";
  customerName?: string;
  customerPhone?: string;
};

export type PartnerVisitStatus =
  | "pending"
  | "checked_in"
  | "completed_on_time"
  | "completed_late"
  | "no_show"
  | "cancelled";

export type PartnerVisitRecord = {
  id: string;
  shopId: string;
  shopName: string;
  customerName: string;
  customerPhone: string;
  customerCategory: null;
  barberName: null;
  services: { id: string; name: string; minutes: number; price: number }[];
  scheduledAt: string;
  endsAt: string;
  actualArrivalAt: string | null;
  arrivalDelayMinutes: number | null;
  completedAt: string | null;
  markedNoShowAt: string | null;
  status: PartnerVisitStatus;
};

export type PartnerVisitHistory = {
  records: PartnerVisitRecord[];
  total: number;
  page: number;
  pageSize: number;
  summary: {
    total: number;
    completed: number;
    onTime: number;
    late: number;
    noShows: number;
    cancelled: number;
  };
};

export type AnalyticsPreset =
  | "today"
  | "yesterday"
  | "7"
  | "30"
  | "this_month"
  | "last_month"
  | "this_year"
  | "custom";

export type PartnerAnalytics = {
  shops: PartnerShop[];
  period: { dateFrom: string; dateTo: string };
  revenue: {
    selectedPaise: number;
    transactions: number;
    averageTransactionPaise: number;
    previousPaise: number;
    changePercent: number | null;
    todayPaise: number;
    yesterdayPaise: number;
    last7Paise: number;
    last30Paise: number;
    monthPaise: number;
    yearPaise: number;
    trend: { label: string; valuePaise: number }[];
    methodology: string;
  };
  footfall: {
    selectedVisits: number;
    uniqueCustomers: number;
    todayVisits: number;
    yesterdayVisits: number;
    last7Visits: number;
    last30Visits: number;
    monthVisits: number;
    yearVisits: number;
    averageDailyVisits: number;
    trend: { label: string; value: number }[];
  };
  peakHours: {
    slots: { label: string; visits: number }[];
    busiest: { label: string; visits: number };
    least: { label: string; visits: number };
  };
  performance: {
    completed: number;
    cancelled: number;
    noShows: number;
    eligible: number;
    completionRate: number;
    noShowRate: number;
    averageRevenuePerVisitPaise: number;
  };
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
  return request<AccountResponse>("/partner/signup", undefined, input).then(async (result) => {
    const supabase = getSupabaseClient();
    if (supabase) {
      await supabase.auth.signInWithPassword({ email: result.partner.email, password: input.password });
    }
    return result;
  });
}

export function logInPartner(input: {
  email?: string;
  phone?: string;
  password: string;
}): Promise<AccountResponse> {
  return request<AccountResponse>("/partner/login", undefined, input).then(async (result) => {
    const supabase = getSupabaseClient();
    if (supabase) {
      await supabase.auth.signInWithPassword({ email: result.partner.email, password: input.password });
    }
    return result;
  });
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

export function getPartnerVisitHistory(
  token: string,
  filters: {
    shopId?: string;
    search?: string;
    status?: PartnerVisitStatus | "all";
    dateFrom?: string;
    dateTo?: string;
    page?: number;
  },
): Promise<PartnerVisitHistory> {
  const params = new URLSearchParams();
  if (filters.shopId) params.set("shopId", filters.shopId);
  if (filters.search) params.set("search", filters.search);
  if (filters.status) params.set("status", filters.status);
  if (filters.dateFrom) params.set("dateFrom", filters.dateFrom);
  if (filters.dateTo) params.set("dateTo", filters.dateTo);
  if (filters.page) params.set("page", String(filters.page));
  params.set("pageSize", "25");
  return request<PartnerVisitHistory>(
    `/partner/visit-history?${params.toString()}`,
    token,
  );
}

export function getPartnerAnalytics(
  token: string,
  filters: {
    shopId?: string;
    preset: AnalyticsPreset;
    dateFrom?: string;
    dateTo?: string;
  },
): Promise<PartnerAnalytics> {
  const params = new URLSearchParams();
  if (filters.shopId) params.set("shopId", filters.shopId);
  params.set("preset", filters.preset);
  if (filters.dateFrom) params.set("dateFrom", filters.dateFrom);
  if (filters.dateTo) params.set("dateTo", filters.dateTo);
  return request<PartnerAnalytics>(`/partner/analytics?${params.toString()}`, token);
}

export function updatePartnerBooking(
  token: string,
  bookingId: string,
  status: "cancelled" | "completed" | "checked_in" | "no_show" | "approved" | "declined",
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
