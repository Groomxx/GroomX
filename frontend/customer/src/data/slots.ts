import { apiRequest } from "../../../shared/api";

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
  const result = await apiRequest<AvailabilityResponse>(
    `/availability?${query.toString()}`,
    {},
    { operation: "load booking availability", fallback: "Could not load available times." },
  );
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
    idempotencyKey: string;
  },
): Promise<CustomerBooking> {
  const result = await apiRequest<{ booking: CustomerBooking }>("/bookings", {
    method: "POST",
    headers: {
      "content-type": "application/json",
      authorization: `Bearer ${token}`,
    },
    body: JSON.stringify(input),
  }, {
    operation: "create customer booking",
    fallback: "Could not create this booking. Please try again.",
  });
  return result.booking;
}

export async function getCustomerBookings(token: string): Promise<CustomerBooking[]> {
  const result = await apiRequest<{ bookings: CustomerBooking[] }>("/bookings", {
    headers: { authorization: `Bearer ${token}` },
  }, {
    operation: "load customer bookings",
    fallback: "Could not load your bookings. Please try again.",
  });
  return result.bookings;
}

export async function cancelCustomerBooking(
  token: string,
  bookingId: string,
): Promise<{ ok: true }> {
  return apiRequest<{ ok: true }>(`/bookings/${encodeURIComponent(bookingId)}/cancel`, {
    method: "PATCH",
    headers: {
      "content-type": "application/json",
      authorization: `Bearer ${token}`,
    },
  }, {
    operation: "cancel customer booking",
    fallback: "Could not cancel this booking.",
  });
}
