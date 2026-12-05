import { API_URL } from "./account";

export type TimeSlot = {
  id: string;
  label: string;
  startsAt: string;
  endsAt: string;
  remainingCapacity: number;
};

export type BookingPaymentMethod = "pay_at_shop" | "razorpay";
export type BookingStatus =
  | "pending_payment"
  | "pending_approval"
  | "confirmed"
  | "cancelled"
  | "completed"
  | "expired"
  | "payment_conflict";

export type CustomerBooking = {
  id: string;
  shopId: string;
  shopName: string;
  startsAt: string;
  endsAt: string;
  services: { id: string; name: string; minutes: number; price: number }[];
  totalPrice: number;
  paymentMethod: BookingPaymentMethod;
  paymentStatus: string;
  platformFeePaise: number;
  platformFeeStatus: string;
  approvalExpiresAt: string | null;
  status: BookingStatus;
  paymentUrl: string | null;
  paidAt?: string | null;
  razorpayPaymentId?: string | null;
};

type Availability = {
  date: string;
  totalPrice: number;
  totalMinutes: number;
  services: { id: string; name: string; minutes: number; price: number }[];
  slots: TimeSlot[];
};

type AvailabilityResponse = Omit<Availability, "slots"> & {
  slots: Omit<TimeSlot, "id">[];
};

function apiUrl(): string {
  if (!API_URL) {
    throw new Error("Set EXPO_PUBLIC_API_URL to the deployed GroomX API address.");
  }
  return API_URL.replace(/\/+$/, "");
}

async function readResponse<T>(response: Response): Promise<T> {
  const payload = (await response.json()) as { error?: string };
  if (!response.ok) {
    throw new Error(payload.error ?? "The booking request could not be completed.");
  }
  return payload as T;
}

export function bookingDateChoices(count = 7): {
  value: string;
  weekday: string;
  day: string;
  month: string;
}[] {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Kolkata",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(new Date());
  const values = Object.fromEntries(parts.map((part) => [part.type, part.value]));
  const start = new Date(Date.UTC(Number(values.year), Number(values.month) - 1, Number(values.day), 12));
  return Array.from({ length: count }, (_, index) => {
    const date = new Date(start);
    date.setUTCDate(date.getUTCDate() + index);
    const value = date.toISOString().slice(0, 10);
    return {
      value,
      weekday: new Intl.DateTimeFormat("en-IN", {
        weekday: "short",
        timeZone: "Asia/Kolkata",
      }).format(date),
      day: new Intl.DateTimeFormat("en-IN", {
        day: "numeric",
        timeZone: "Asia/Kolkata",
      }).format(date),
      month: new Intl.DateTimeFormat("en-IN", {
        month: "short",
        timeZone: "Asia/Kolkata",
      }).format(date),
    };
  });
}

export async function getAvailability(
  shopId: string,
  date: string,
  serviceIds: string[],
): Promise<Availability> {
  const query = new URLSearchParams({
    shopId,
    date,
    serviceIds: serviceIds.join(","),
  });
  const response = await fetch(`${apiUrl()}/availability?${query.toString()}`);
  const result = await readResponse<AvailabilityResponse>(response);
  return {
    ...result,
    slots: result.slots.map((slot) => ({ ...slot, id: slot.startsAt })),
  };
}

export async function createCustomerBooking(
  token: string,
  input: {
    shopId: string;
    startsAt: string;
    serviceIds: string[];
    paymentMethod: BookingPaymentMethod;
  },
): Promise<CustomerBooking> {
  const response = await fetch(`${apiUrl()}/bookings`, {
    method: "POST",
    headers: {
      "content-type": "application/json",
      authorization: `Bearer ${token}`,
    },
    body: JSON.stringify(input),
  });
  const result = await readResponse<{ booking: CustomerBooking }>(response);
  return result.booking;
}

export async function getCustomerBookings(token: string): Promise<CustomerBooking[]> {
  const response = await fetch(`${apiUrl()}/bookings`, {
    headers: { authorization: `Bearer ${token}` },
  });
  const result = await readResponse<{ bookings: CustomerBooking[] }>(response);
  return result.bookings;
}
