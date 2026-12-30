import { apiRequest } from "../../shared/api";
import { getSupabaseClient } from "../../shared/supabase";
import type { ImagePickerAsset } from "expo-image-picker";
import { getShopPhotoMimeType } from "./shop-photos";

export const PARTNER_PENDING_ERROR =
  "Your GroomX Partner account is currently under review. Our admin team is reviewing your registration. Once your account is approved, you will be able to log in and access your partner dashboard. Thank you for your patience.";

export type ServiceAudience = "men" | "women" | "children";

export type PartnerAccountInput = {
  firstName: string;
  lastName: string;
  phone: string;
  email: string;
  password: string;
};

export type PartnerAccountProfile = {
  id: string;
  firstName: string;
  secondName: string | null;
  lastName: string;
  email: string;
  phone: string;
  isVerified: boolean;
  createdAt: string;
  supabaseAuthUserId: string | null;
};

export type PartnerAccountNameUpdate = {
  firstName: string;
  secondName: string;
  lastName: string;
};

export type PartnerShopProfileUpdate = Pick<
  PartnerShop,
  "name" | "description" | "phone" | "address" | "area" | "city" | "state" | "postalCode"
> & {
  openingHours: PartnerShop["openingHours"];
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
  submissionKey: string;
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
  onboarding?: boolean;
  partner: {
    name: string;
    email: string;
    phone: string;
  };
};

type SignupEmailVerificationResponse = {
  emailVerificationRequired: true;
  email: string;
};

async function request<T>(
  path: string,
  token?: string,
  body?: unknown,
  method?: "GET" | "POST" | "PATCH" | "DELETE",
): Promise<T> {
  const headers: Record<string, string> = {};
  if (body !== undefined) {
    headers["content-type"] = "application/json";
  }
  if (token) {
    headers.authorization = `Bearer ${token}`;
  }

  return apiRequest<T>(path, {
    method: method ?? (body === undefined ? "GET" : "POST"),
    headers,
    body: body === undefined ? undefined : JSON.stringify(body),
  }, {
    operation: "partner API request",
    fallback: "Could not complete this Partner request. Please try again.",
  });
}

export function signUpPartner(input: PartnerAccountInput): Promise<SignupEmailVerificationResponse> {
  return request<SignupEmailVerificationResponse>("/partner/signup", undefined, input);
}

export function logInPartner(input: {
  email?: string;
  phone?: string;
  password: string;
}): Promise<AccountResponse> {
  return request<AccountResponse>("/partner/login", undefined, input)
    .then(async (result) => {
      const supabase = getSupabaseClient();
      if (!supabase) {
        throw new Error("Supabase Auth is not configured in this app build.");
      }
      const { error } = await supabase.auth.signInWithPassword({ email: result.partner.email, password: input.password });
      if (error) {
        throw new Error("Could not establish a secure Partner session. Please try again.");
      }
      return result;
    })
    .catch(async (reason) => {
      if (reason instanceof Error && reason.message === PARTNER_PENDING_ERROR && input.email) {
        const supabase = getSupabaseClient();
        if (supabase) {
          await supabase.auth.signInWithPassword({ email: input.email, password: input.password });
        }
      }
      throw reason;
    });
}

export function submitShopApplication(
  token: string,
  input: ShopApplicationSubmission,
): Promise<{ shop: PartnerShop }> {
  return request<{ shop: PartnerShop }>("/partner/shops", token, input);
}

export function submitGoogleShopApplication(
  accessToken: string,
  input: ShopApplicationSubmission,
): Promise<{
  token: string;
  partner: { name: string; email: string; phone: string };
  shop: PartnerShop;
}> {
  return request("/partner/google/shops", undefined, { accessToken, application: input });
}

export function getMyShops(token: string): Promise<{ shops: PartnerShop[] }> {
  return request<{ shops: PartnerShop[] }>("/partner/shops", token);
}

export function getPartnerShopReviews(
  token: string,
  shopId: string,
): Promise<{
  averageRating: number;
  reviewCount: number;
  reviews: {
    id: string;
    customerId: string;
    customerName: string;
    rating: number;
    reviewText: string;
    createdAt: string;
    updatedAt: string;
  }[];
}> {
  return request(
    `/shops/${encodeURIComponent(shopId)}/reviews`,
    token,
  );
}

export function getPartnerAccount(token: string): Promise<{ account: PartnerAccountProfile }> {
  return request<{ account: PartnerAccountProfile }>("/partner/account", token);
}

export function updatePartnerAccountName(
  token: string,
  input: PartnerAccountNameUpdate,
): Promise<{ account: PartnerAccountProfile }> {
  return request<{ account: PartnerAccountProfile }>("/partner/account", token, input, "PATCH");
}

export function updatePartnerShopDetails(
  token: string,
  shopId: string,
  input: PartnerShopProfileUpdate,
): Promise<{ shop: PartnerShop }> {
  return request<{ shop: PartnerShop }>(
    `/partner/shops/${encodeURIComponent(shopId)}`,
    token,
    input,
    "PATCH",
  );
}

export async function uploadPartnerShopPhotos(
  token: string,
  account: PartnerAccountProfile,
  shopId: string,
  assets: ImagePickerAsset[],
  existingPaths: string[] = [],
  onProgress?: (uploaded: number, total: number) => void,
): Promise<{ photoUrls: string[]; photoPaths: string[] }> {
  if (assets.length === 0) return { photoUrls: [], photoPaths: existingPaths };
  if (existingPaths.length + assets.length > 4) {
    throw new Error("You can upload up to four shop photos per shop.");
  }
  const supabase = getSupabaseClient();
  if (!supabase) {
    throw new Error("Supabase Storage is not configured in this app build.");
  }
  const { data: { session }, error: sessionError } = await supabase.auth.getSession();
  if (sessionError || !session || session.user.id !== account.supabaseAuthUserId) {
    throw new Error("Your secure Partner session is unavailable. Please log in again before uploading photos.");
  }

  const uploadedPaths: string[] = [];
  try {
    for (const [index, asset] of assets.entries()) {
      const mimeType = getShopPhotoMimeType(asset);
      if (!mimeType) {
        throw new Error("Shop photos must be JPG, PNG, or WebP images.");
      }
      const response = await fetch(asset.uri);
      if (!response.ok) {
        throw new Error("Could not read one of the selected shop photos.");
      }
      const image = await response.blob();
      if (image.size > 10 * 1024 * 1024) {
        throw new Error("Each shop photo must be 10 MB or smaller.");
      }
      const extension =
        mimeType === "image/jpeg" ? "jpg" :
        mimeType === "image/png" ? "png" :
        "webp";
      const path = `partner-${account.id}/shop-${shopId}/${Date.now().toString(36)}-${Math.random().toString(36).slice(2)}.${extension}`;
      const { error } = await supabase.storage
        .from("shop-photos")
        .upload(path, image, { contentType: mimeType, upsert: false });
      if (error) {
        console.error("Shop photo upload failed:", { code: error.name });
        throw new Error("Could not upload a shop photo. Please try again.");
      }
      uploadedPaths.push(path);
      onProgress?.(index + 1, assets.length);
    }

    const saved = await request<{ photoUrls: string[]; photoPaths: string[] }>(
      `/partner/shops/${encodeURIComponent(shopId)}/photos`,
      token,
      { paths: [...existingPaths, ...uploadedPaths] },
      "PATCH",
    );
    return saved;
  } catch (error) {
    if (uploadedPaths.length > 0) {
      try {
        await request<{ ok: true }>(
          `/partner/shops/${encodeURIComponent(shopId)}/photos`,
          token,
          { paths: uploadedPaths },
          "DELETE",
        );
      } catch (cleanupError) {
        console.error(
          "Could not clean up failed shop photo upload:",
          cleanupError instanceof Error ? cleanupError.message : cleanupError,
        );
      }
    }
    throw error;
  }
}

export function updatePartnerShopPhotos(
  token: string,
  shopId: string,
  paths: string[],
): Promise<{ photoUrls: string[]; photoPaths: string[] }> {
  return request<{ photoUrls: string[]; photoPaths: string[] }>(
    `/partner/shops/${encodeURIComponent(shopId)}/photos`,
    token,
    { paths },
    "PATCH",
  );
}

export function deleteIncompletePartnerShop(token: string, shopId: string): Promise<{ ok: true }> {
  return request<{ ok: true }>(`/partner/shops/${encodeURIComponent(shopId)}`, token, undefined, "DELETE");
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
