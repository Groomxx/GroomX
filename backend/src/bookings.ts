import { createHmac, randomUUID, timingSafeEqual } from "node:crypto";
import { supabase } from "./supabase.ts";
import { createGroomXNotification, type GroomXNotificationType } from "./notifications.ts";
import { getBookingPriceBreakdown } from "../../frontend/shared/bookingPricing.ts";
import {
  getIstDateTime,
  getOperatingWindowForDay,
  getRemainingCapacityForInterval,
  getSlotStartMinutes,
  weekdays,
} from "./bookingTiming.ts";

export type BookingPaymentMethod = "pay_at_shop" | "razorpay";
export type BookingStatus =
  | "pending_payment"
  | "pending_approval"
  | "confirmed"
  | "checked_in"
  | "cancelled"
  | "completed"
  | "no_show"
  | "expired"
  | "payment_conflict";

export const VISIT_GRACE_PERIOD_MINUTES = 10;

type ShopService = {
  id: string;
  name: string;
  minutes: number;
  price: number;
  audiences: ("men" | "women" | "children")[];
};

type ShopRow = {
  id: string;
  owner_id: string;
  name: string;
  booking_capacity: number;
  verification_status: string;
  services: Omit<ShopService, "id">[];
  opening_hours: {
    day: string;
    open: boolean;
    opensAt: string | null;
    closesAt: string | null;
  }[];
};

type SelectedService = {
  id: string;
  name: string;
  minutes: number;
  price: number;
};

type BookingHistoryRow = {
  id: string;
  shop_id: string;
  starts_at: string;
  ends_at: string;
  services: SelectedService[];
  total_price: number;
  payment_method: BookingPaymentMethod;
  payment_status: string;
  platform_fee_paise: number;
  platform_fee_status: string;
  booking_status: BookingStatus;
  expires_at: string | null;
  payment_url: string | null;
  paid_at?: string | null;
  razorpay_payment_id: string | null;
};

type Slot = {
  startsAt: string;
  endsAt: string;
  label: string;
  remainingCapacity: number;
};

type BookingDetails = {
  id: string;
  shopId: string;
  shopName: string;
  startsAt: string;
  endsAt: string;
  services: SelectedService[];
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
  customerName?: string;
  customerPhone?: string;
};

export class BookingError extends Error {
  readonly statusCode: number;

  constructor(
    message: string,
    statusCode: number = 400,
  ) {
    super(message);
    this.statusCode = statusCode;
  }
}

const paymentHoldSeconds = 20 * 60;
const approvalWaitSeconds = 3 * 60;

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function cleanString(value: unknown): string {
  return typeof value === "string" ? value.trim() : "";
}

function dateInKolkata(date: Date): string {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Kolkata",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(date);
  const values = Object.fromEntries(parts.map((part) => [part.type, part.value]));
  return `${values.year}-${values.month}-${values.day}`;
}

function parseBookingDate(value: string): Date {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) {
    throw new BookingError("Choose a valid booking date.");
  }
  const noonUtc = new Date(`${value}T12:00:00Z`);
  if (!Number.isFinite(noonUtc.getTime()) || dateInKolkata(noonUtc) !== value) {
    throw new BookingError("Choose a valid booking date.");
  }
  const today = dateInKolkata(new Date());
  const latest = new Date(`${today}T12:00:00Z`);
  latest.setUTCDate(latest.getUTCDate() + 90);
  if (value < today || value > latest.toISOString().slice(0, 10)) {
    throw new BookingError("Bookings are available for the next 90 days.");
  }
  return noonUtc;
}

function parseSelectedServices(shop: ShopRow, ids: string[]): SelectedService[] {
  if (ids.length < 1 || ids.length > 10 || new Set(ids).size !== ids.length) {
    throw new BookingError("Choose between 1 and 10 services.");
  }

  const services = shop.services.map((service, index) => ({
    id: `${shop.id}-service-${index}`,
    name: service.name,
    minutes: Number(service.minutes),
    price: Number(service.price),
  }));
  const selected = ids.map((id) => services.find((service) => service.id === id));
  const result = selected.filter((service): service is SelectedService => service !== undefined);
  if (result.length !== ids.length) {
    throw new BookingError("One or more selected services are no longer available.");
  }

  if (
    result.some(
      (service) =>
        !service.name ||
        !Number.isInteger(service.minutes) ||
        service.minutes < 5 ||
        !Number.isInteger(service.price) ||
        service.price < 0,
    )
  ) {
    throw new BookingError("The shop has invalid service details. Please contact support.", 500);
  }
  if (result.reduce((total, service) => total + service.minutes, 0) > 480) {
    throw new BookingError("The selected services exceed the maximum appointment length.");
  }
  return result;
}

async function getVerifiedShop(shopId: string): Promise<ShopRow> {
  const { data, error } = await supabase
    .from("partner_shops")
    .select("id, owner_id, name, booking_capacity, verification_status, services, opening_hours")
    .eq("id", shopId)
    .eq("verification_status", "verified")
    .maybeSingle();

  if (error) {
    console.error(`Shop lookup failed: ${error.code ?? ""} ${error.message}`);
    throw new BookingError("Could not load this shop's booking details.", 500);
  }
  if (!data) {
    throw new BookingError("This shop is not available for bookings.", 404);
  }
  return data as ShopRow;
}

function labelTime(date: Date): string {
  return new Intl.DateTimeFormat("en-IN", {
    hour: "numeric",
    minute: "2-digit",
    hour12: true,
    timeZone: "Asia/Kolkata",
  }).format(date);
}

async function notifyBookingParty(
  bookingId: string,
  target: "customer" | "partner",
  type: GroomXNotificationType,
  title: string,
  message: string,
): Promise<void> {
  const { data, error } = await supabase
    .from("bookings")
    .select("id, customer_id, shop_id, starts_at, services")
    .eq("id", bookingId)
    .maybeSingle();
  if (error || !data) {
    console.error("Booking notification context lookup failed:", { code: error?.code ?? null });
    return;
  }
  const [shopResult, customerResult] = await Promise.all([
    supabase
      .from("partner_shops")
      .select("name, owner_id")
      .eq("id", data.shop_id)
      .maybeSingle(),
    supabase
      .from("users")
      .select("first_name, second_name, last_name")
      .eq("id", data.customer_id)
      .maybeSingle(),
  ]);
  if (shopResult.error || customerResult.error) {
    console.error("Booking notification recipient lookup failed:", {
      shopCode: shopResult.error?.code ?? null,
      customerCode: customerResult.error?.code ?? null,
    });
    return;
  }
  const recipientUserId = target === "customer" ? data.customer_id : shopResult.data?.owner_id;
  if (!recipientUserId) return;

  const appointmentTime = labelTime(new Date(data.starts_at));
  const serviceNames = Array.isArray(data.services)
    ? data.services
        .map((service) => isRecord(service) && typeof service.name === "string" ? service.name : "")
        .filter(Boolean)
        .join(", ")
    : "";
  await createGroomXNotification({
    recipientUserId,
    recipientRole: target,
    bookingId,
    eventKey: `${bookingId}:${type}`,
    type,
    title,
    message,
    data: {
      bookingId,
      shopId: data.shop_id,
      shopName: shopResult.data?.name ?? "GroomX shop",
      customerName: customerResult.data
        ? [customerResult.data.first_name, customerResult.data.second_name, customerResult.data.last_name]
            .filter((part): part is string => typeof part === "string" && part.trim().length > 0)
            .join(" ")
        : "",
      startsAt: data.starts_at,
      appointmentTime,
      services: serviceNames,
    },
  });
}

export async function getAvailability(
  shopId: string,
  dateValue: string,
  serviceIds: string[],
): Promise<{ date: string; totalPrice: number; totalMinutes: number; services: SelectedService[]; slots: Slot[] }> {
  const day = parseBookingDate(dateValue);
  const shop = await getVerifiedShop(shopId);
  const services = parseSelectedServices(shop, serviceIds);
  const totalMinutes = services.reduce((total, service) => total + service.minutes, 0);
  const totalPrice = services.reduce((total, service) => total + service.price, 0);
  const dayName = weekdays[day.getUTCDay()];
  const operatingWindow = getOperatingWindowForDay(shop.opening_hours, dayName);
  if (!operatingWindow) {
    return { date: dateValue, totalPrice, totalMinutes, services, slots: [] };
  }
  const { opensAt, closesAt } = operatingWindow;

  const startsAtDay = getIstDateTime(dateValue, 0).toISOString();
  const endsAtDay = getIstDateTime(dateValue, 24 * 60).toISOString();
  const { data: bookings, error } = await supabase
    .from("bookings")
    .select("starts_at, ends_at, booking_status, expires_at")
    .eq("shop_id", shopId)
    .in("booking_status", ["confirmed", "checked_in", "pending_payment", "pending_approval"])
    .gte("starts_at", startsAtDay)
    .lt("starts_at", endsAtDay);

  if (error) {
    console.error(`Booking availability lookup failed: ${error.code ?? ""} ${error.message}`);
    throw new BookingError("Could not load appointment availability.", 500);
  }

  const now = Date.now();
  const active = (bookings ?? []).filter((booking) =>
    booking.booking_status === "confirmed" ||
    booking.booking_status === "checked_in" ||
    (booking.expires_at && new Date(booking.expires_at).getTime() > now),
  );
  const slots: Slot[] = [];
  for (const startMinute of getSlotStartMinutes(opensAt, closesAt)) {
    const startsAt = getIstDateTime(dateValue, startMinute);
    const endsAt = getIstDateTime(dateValue, startMinute + totalMinutes);
    if (
      startsAt.getTime() <= now ||
      endsAt.getTime() > getIstDateTime(dateValue, closesAt).getTime()
    ) {
      continue;
    }

    const remainingCapacity = getRemainingCapacityForInterval(
      shop.booking_capacity,
      startsAt,
      endsAt,
      active,
    );
    slots.push({
      startsAt: startsAt.toISOString(),
      endsAt: endsAt.toISOString(),
      label: labelTime(startsAt),
      remainingCapacity,
    });
  }

  return { date: dateValue, totalPrice, totalMinutes, services, slots };
}

function paymentConfiguration(): { keyId: string; keySecret: string; webhookSecret: string } {
  const keyId = process.env.RAZORPAY_KEY_ID;
  const keySecret = process.env.RAZORPAY_KEY_SECRET;
  const webhookSecret = process.env.RAZORPAY_WEBHOOK_SECRET;
  if (!keyId || !keySecret || !webhookSecret || webhookSecret === keyId) {
    throw new BookingError("Online payments are not configured yet. Contact support before booking.", 503);
  }
  return { keyId, keySecret, webhookSecret };
}

async function createRazorpayLink(input: {
  bookingId: string;
  paymentExpiresAt: string;
  amountPaise: number;
  description: string;
  notes: Record<string, string>;
  customer: { name: string; email: string; phone: string };
}): Promise<{ id: string; shortUrl: string }> {
  const { keyId, keySecret } = paymentConfiguration();
  const credentials = Buffer.from(`${keyId}:${keySecret}`).toString("base64");
  const response = await fetch("https://api.razorpay.com/v1/payment_links", {
    method: "POST",
    headers: {
      authorization: `Basic ${credentials}`,
      "content-type": "application/json",
    },
    signal: AbortSignal.timeout(10000),
    body: JSON.stringify({
      amount: input.amountPaise,
      currency: "INR",
      accept_partial: false,
      expire_by: Math.floor(new Date(input.paymentExpiresAt).getTime() / 1000),
      reference_id: input.bookingId,
      description: input.description.slice(0, 255),
      customer: {
        name: input.customer.name,
        contact: input.customer.phone,
        email: input.customer.email,
      },
      notes: input.notes,
      notify: { sms: false, email: false },
      reminder_enable: false,
    }),
  });
  const payload: unknown = await response.json();
  if (!response.ok || !isRecord(payload) || typeof payload.id !== "string" || typeof payload.short_url !== "string") {
    const message =
      isRecord(payload) &&
      isRecord(payload.error) &&
      typeof payload.error.description === "string"
        ? payload.error.description
        : "Razorpay could not create the payment link.";
    throw new BookingError(message, 502);
  }
  return { id: payload.id, shortUrl: payload.short_url };
}

async function refundPlatformFee(input: {
  bookingId: string;
  paymentId: string;
  amountPaise: number;
}): Promise<void> {
  const { keyId, keySecret } = paymentConfiguration();
  const response = await fetch(
    `https://api.razorpay.com/v1/payments/${encodeURIComponent(input.paymentId)}/refund`,
    {
      method: "POST",
      headers: {
        authorization: `Basic ${Buffer.from(`${keyId}:${keySecret}`).toString("base64")}`,
        "content-type": "application/json",
        "X-Refund-Idempotency": input.bookingId,
      },
      signal: AbortSignal.timeout(10000),
      body: JSON.stringify({
        amount: input.amountPaise,
        speed: "normal",
        notes: { booking_id: input.bookingId },
      }),
    },
  );
  const payload: unknown = await response.json();
  if (!response.ok || !isRecord(payload) || typeof payload.id !== "string") {
    const message =
      isRecord(payload) &&
      isRecord(payload.error) &&
      typeof payload.error.description === "string"
        ? payload.error.description
        : "Razorpay could not start the platform-fee refund.";
    throw new BookingError(message, 502);
  }

  const feeStatus =
    payload.status === "processed"
      ? "refunded"
      : payload.status === "failed"
        ? "refund_failed"
        : "refund_initiated";
  const { data, error } = await supabase
    .from("bookings")
    .update({
      platform_fee_status: feeStatus,
      razorpay_refund_id: payload.id,
    })
    .eq("id", input.bookingId)
    .eq("razorpay_payment_id", input.paymentId)
    .eq("platform_fee_status", "refund_required")
    .select("id")
    .maybeSingle();
  if (error) {
    console.error(`Platform-fee refund status update failed: ${error.code ?? ""} ${error.message}`);
    throw new BookingError("The refund was started but its status could not be saved. Contact support.", 500);
  }
  if (!data) {
    const current = await supabase
      .from("bookings")
      .select("platform_fee_status")
      .eq("id", input.bookingId)
      .maybeSingle();
    if (current.error || !current.data || !["refund_initiated", "refund_failed", "refunded"].includes(current.data.platform_fee_status)) {
      throw new BookingError("The refund could not be confirmed. Contact support.", 500);
    }
  }
}

export async function createBooking(
  customerId: string,
  input: {
    shopId: string;
    startsAt: string;
    serviceIds: string[];
    paymentMethod: BookingPaymentMethod;
    idempotencyKey?: string;
  },
): Promise<BookingDetails> {
  const idempotencyKey = input.idempotencyKey ?? randomUUID();
  const priorBooking = await supabase
    .from("bookings")
    .select("id, shop_id, starts_at, ends_at, services, total_price, payment_method, payment_status, platform_fee_paise, platform_fee_status, booking_status, expires_at, payment_url")
    .eq("customer_id", customerId)
    .eq("idempotency_key", idempotencyKey)
    .maybeSingle();
  if (priorBooking.error) {
    console.error(`Idempotent booking lookup failed: ${priorBooking.error.code ?? ""} ${priorBooking.error.message}`);
    throw new BookingError("Could not check the existing booking request.", 500);
  }
  if (priorBooking.data) {
    const savedServiceIds = Array.isArray(priorBooking.data.services)
      ? priorBooking.data.services
        .filter((service): service is Record<string, unknown> => isRecord(service))
        .map((service) => service.id)
      : [];
    const requestedStart = new Date(input.startsAt);
    if (
      priorBooking.data.shop_id !== input.shopId ||
      !Number.isFinite(requestedStart.getTime()) ||
      new Date(priorBooking.data.starts_at).getTime() !== requestedStart.getTime() ||
      priorBooking.data.payment_method !== input.paymentMethod ||
      savedServiceIds.length !== input.serviceIds.length ||
      savedServiceIds.some((id, index) => id !== input.serviceIds[index])
    ) {
      throw new BookingError("This booking request key was already used for different details.", 409);
    }

    const shopResult = await supabase
      .from("partner_shops")
      .select("name")
      .eq("id", priorBooking.data.shop_id)
      .maybeSingle();
    if (shopResult.error) {
      console.error(`Idempotent booking shop lookup failed: ${shopResult.error.code ?? ""} ${shopResult.error.message}`);
      throw new BookingError("Could not load the existing booking details.", 500);
    }
    return {
      id: priorBooking.data.id,
      shopId: priorBooking.data.shop_id,
      shopName: shopResult.data?.name ?? "GroomX shop",
      startsAt: priorBooking.data.starts_at,
      endsAt: priorBooking.data.ends_at,
      services: priorBooking.data.services as SelectedService[],
      totalPrice: priorBooking.data.total_price,
      paymentMethod: priorBooking.data.payment_method as BookingPaymentMethod,
      paymentStatus: priorBooking.data.payment_status,
      platformFeePaise: priorBooking.data.platform_fee_paise,
      platformFeeStatus: priorBooking.data.platform_fee_status,
      approvalExpiresAt: priorBooking.data.booking_status === "pending_approval"
        ? priorBooking.data.expires_at
        : null,
      status: priorBooking.data.booking_status as BookingStatus,
      paymentUrl: priorBooking.data.payment_url,
    };
  }

  const shop = await getVerifiedShop(input.shopId);
  const customerResult = await supabase
    .from("users")
    .select("first_name, second_name, last_name, email, phone")
    .eq("id", customerId)
    .maybeSingle();
  if (customerResult.error) {
    console.error(`Customer lookup failed: ${customerResult.error.code ?? ""} ${customerResult.error.message}`);
    throw new BookingError("Could not load your account details.", 500);
  }
  const customer = customerResult.data;
  if (!customer) {
    throw new BookingError("Sign in with a customer account to book.", 401);
  }

  if (input.paymentMethod !== "pay_at_shop") {
    throw new BookingError("The remaining balance is currently payable at the shop.");
  }
  const start = new Date(input.startsAt);
  if (!Number.isFinite(start.getTime())) {
    throw new BookingError("Choose a valid appointment time.");
  }
  const date = dateInKolkata(start);
  const availability = await getAvailability(input.shopId, date, input.serviceIds);
  const slot = availability.slots.find(
    (candidate) => new Date(candidate.startsAt).getTime() === start.getTime(),
  );
  if (!slot) {
    throw new BookingError("That time is no longer available. Choose another appointment time.", 409);
  }

  paymentConfiguration();
  if (availability.totalPrice < 1) {
    throw new BookingError("The service total must be greater than zero to collect the platform fee.");
  }
  const totalPricePaise = availability.totalPrice * 100;
  const platformFeePaise = getBookingPriceBreakdown(totalPricePaise).platformFeePaise;
  if (platformFeePaise < 100) {
    throw new BookingError("The 30% platform fee must be at least ₹1 to process payment.");
  }

  const customerName = [
    customer.first_name,
    customer.second_name,
    customer.last_name,
  ].filter((part): part is string => typeof part === "string" && part.trim().length > 0).join(" ");
  const customerPhone = cleanString(customer.phone);
  const customerEmail = cleanString(customer.email);
  if (!customerPhone || !customerEmail) {
    throw new BookingError("Add a mobile number and email to your account before booking.");
  }

  const { data, error } = await supabase.rpc("reserve_groomx_booking", {
    p_shop_id: input.shopId,
    p_customer_id: customerId,
    p_customer_name: customerName,
    p_customer_phone: customerPhone,
    p_customer_email: customerEmail,
    p_starts_at: slot.startsAt,
    p_ends_at: slot.endsAt,
    p_services: availability.services,
    p_total_price: availability.totalPrice,
    p_platform_fee_paise: platformFeePaise,
    p_payment_method: "pay_at_shop",
    p_idempotency_key: idempotencyKey,
  });
  if (error) {
    if (error.message.includes("SLOT_UNAVAILABLE")) {
      throw new BookingError("That time was just booked. Choose another appointment time.", 409);
    }
    if (error.message.includes("SHOP_UNAVAILABLE")) {
      throw new BookingError("This shop is not available for bookings.", 404);
    }
    console.error(`Booking reservation failed: ${error.code ?? ""} ${error.message}`);
    throw new BookingError("Could not save this booking. Check the booking database migration.", 500);
  }

  const reservation = Array.isArray(data) ? data[0] : data;
  if (!isRecord(reservation) || typeof reservation.booking_id !== "string") {
    throw new BookingError("The booking could not be confirmed by the server.", 500);
  }

  const booking: BookingDetails = {
    id: reservation.booking_id,
    shopId: shop.id,
    shopName: shop.name,
    startsAt: slot.startsAt,
    endsAt: slot.endsAt,
    services: availability.services,
    totalPrice: availability.totalPrice,
    paymentMethod: "pay_at_shop",
    paymentStatus: "unpaid",
    platformFeePaise,
    platformFeeStatus: "pending",
    approvalExpiresAt: null,
    status: "pending_payment",
    paymentUrl: null,
  };
  const paymentExpiresAt = new Date(Date.now() + paymentHoldSeconds * 1000).toISOString();
  let link: { id: string; shortUrl: string };
  try {
    const extendedHold = await supabase
      .from("bookings")
      .update({ expires_at: paymentExpiresAt })
      .eq("id", booking.id)
      .eq("booking_status", "pending_payment")
      .select("id")
      .maybeSingle();
    if (extendedHold.error || !extendedHold.data) {
      console.error("Could not extend booking payment hold:", extendedHold.error?.message ?? "Booking is no longer pending payment.");
      throw new BookingError("Could not prepare the payment window. Please try again.", 500);
    }

    link = await createRazorpayLink({
      bookingId: booking.id,
      paymentExpiresAt,
      amountPaise: platformFeePaise,
      description: `${shop.name.slice(0, 40)} | ${availability.services.map((service) => service.name).join(", ").slice(0, 90)} | ${date} ${slot.label} | Fee ₹${(platformFeePaise / 100).toFixed(2)} (30% of ₹${availability.totalPrice}); ₹${availability.totalPrice.toFixed(2)} due at shop`,
      notes: {
        services: availability.services.map((service) => service.name).join(", ").slice(0, 255),
        appointment_date: date,
        appointment_time: slot.label,
        service_total_inr: String(availability.totalPrice),
        platform_fee_percent: "30",
        balance_due_inr: String(availability.totalPrice),
      },
      customer: { name: customerName, email: customerEmail, phone: customerPhone },
    });
  } catch (error) {
    const released = await supabase
      .from("bookings")
      .update({ booking_status: "cancelled", platform_fee_status: "failed" })
      .eq("id", booking.id)
      .eq("booking_status", "pending_payment");
    if (released.error) {
      console.error(`Could not release reservation ${booking.id}: ${released.error.message}`);
      throw new BookingError(
        "The payment page could not be created and the reserved slot could not be released. Contact support.",
        500,
      );
    }
    throw error;
  }

  const savedLink = await supabase
    .from("bookings")
    .update({ razorpay_payment_link_id: link.id, payment_url: link.shortUrl })
    .eq("id", booking.id)
    .eq("booking_status", "pending_payment")
    .select("id")
    .maybeSingle();
  if (savedLink.error || !savedLink.data) {
    console.error("Razorpay link could not be attached to its booking:", savedLink.error?.message);
    throw new BookingError("Payment was started but could not be attached to the booking. Contact support.", 500);
  }

  return { ...booking, paymentUrl: link.shortUrl };
}

function verifyRazorpaySignature(rawBody: Buffer, suppliedSignature: string): void {
  const { webhookSecret } = paymentConfiguration();
  const expected = createHmac("sha256", webhookSecret).update(rawBody).digest("hex");
  const expectedBuffer = Buffer.from(expected, "hex");
  const suppliedBuffer = Buffer.from(suppliedSignature, "hex");
  if (
    !/^[a-f\d]{64}$/i.test(suppliedSignature) ||
    expectedBuffer.length !== suppliedBuffer.length ||
    !timingSafeEqual(expectedBuffer, suppliedBuffer)
  ) {
    throw new BookingError("Razorpay webhook signature is invalid.", 401);
  }
}

export async function processRazorpayWebhook(rawBody: Buffer, signature: string): Promise<void> {
  verifyRazorpaySignature(rawBody, signature);
  let event: unknown;
  try {
    event = JSON.parse(rawBody.toString("utf8"));
  } catch {
    throw new BookingError("Razorpay webhook payload is invalid.");
  }
  if (!isRecord(event) || !isRecord(event.payload)) {
    return;
  }
  if (event.event === "refund.processed" || event.event === "refund.failed") {
    const refund = isRecord(event.payload.refund) && isRecord(event.payload.refund.entity)
      ? event.payload.refund.entity
      : null;
    const paymentId = cleanString(refund?.payment_id);
    const refundId = cleanString(refund?.id);
    if (!paymentId || !refundId) {
      throw new BookingError("Razorpay refund notification is missing its payment details.");
    }
    const { error } = await supabase.rpc("complete_groomx_platform_fee_refund", {
      p_payment_id: paymentId,
      p_refund_id: refundId,
      p_succeeded: event.event === "refund.processed",
    });
    if (error) {
      console.error(`Platform-fee refund notification failed: ${error.code ?? ""} ${error.message}`);
      throw new BookingError("Could not update the platform-fee refund status.", 500);
    }
    return;
  }
  if (event.event !== "payment_link.paid") {
    return;
  }
  const paymentLink = event.payload.payment_link;
  if (!isRecord(paymentLink) || !isRecord(paymentLink.entity)) {
    throw new BookingError("Razorpay webhook is missing payment-link details.");
  }
  const entity = paymentLink.entity;
  const bookingId = cleanString(entity.reference_id);
  const linkId = cleanString(entity.id);
  if (!bookingId || !linkId) {
    throw new BookingError("Razorpay webhook is missing its booking reference.");
  }

  const { data: booking, error } = await supabase
    .from("bookings")
    .select("id, booking_status, payment_method, payment_status, total_price, platform_fee_paise, platform_fee_status, razorpay_payment_link_id")
    .eq("id", bookingId)
    .maybeSingle();
  if (error) {
    console.error(`Payment booking lookup failed: ${error.code ?? ""} ${error.message}`);
    throw new BookingError("Could not process the payment notification.", 500);
  }
  if (!booking || booking.razorpay_payment_link_id !== linkId) {
    throw new BookingError("Payment notification does not match a booking.", 404);
  }
  if (booking.booking_status === "confirmed" && booking.payment_status === "paid") {
    return;
  }

  const payment = isRecord(event.payload.payment) && isRecord(event.payload.payment.entity)
    ? event.payload.payment.entity
    : null;
  const paymentId = cleanString(payment?.id);
  const isPlatformFeeBooking =
    booking.payment_method === "pay_at_shop" && booking.platform_fee_paise > 0;
  const expectedAmountPaise =
    isPlatformFeeBooking
      ? booking.platform_fee_paise
      : booking.total_price * 100;
  const paymentMatchesBooking =
    entity.status === "paid" &&
    entity.currency === "INR" &&
    Number(entity.amount) === expectedAmountPaise &&
    Number(entity.amount_paid) === expectedAmountPaise &&
    payment?.status === "captured" &&
    payment.currency === "INR" &&
    Number(payment.amount) === expectedAmountPaise &&
    paymentId.length > 0;
  const paymentCreatedAt = Number(payment?.created_at);
  const paymentDate = new Date(paymentCreatedAt * 1000);
  const paidAt =
    Number.isFinite(paymentCreatedAt) &&
    paymentCreatedAt > 0 &&
    Number.isFinite(paymentDate.getTime())
      ? paymentDate.toISOString()
      : null;
  const { data: result, error: updateError } = await supabase.rpc(
    "confirm_groomx_booking_payment",
    {
      p_booking_id: bookingId,
      p_payment_link_id: linkId,
      p_payment_id: paymentId || null,
      p_paid_at: paidAt,
      p_payment_matches: paymentMatchesBooking,
    },
  );
  if (updateError) {
    console.error(`Payment status update failed: ${updateError.code ?? ""} ${updateError.message}`);
    throw new BookingError("Could not update the booking payment status.", 500);
  }
  if (result === "refund_required") {
    console.error(`Razorpay payment for booking ${bookingId} requires a refund review.`);
    const capturedAmount = Number(payment?.amount);
    if (
      isPlatformFeeBooking &&
      paymentId &&
      payment?.status === "captured" &&
      Number.isInteger(capturedAmount) &&
      capturedAmount > 0
    ) {
      await refundPlatformFee({ bookingId, paymentId, amountPaise: capturedAmount });
    }
    return;
  }
  if (result !== "confirmed" && result !== "approval_pending") {
    throw new BookingError("Could not confirm the paid booking.", 500);
  }
  await notifyBookingParty(
    bookingId,
    "partner",
    "booking_requested",
    "New Booking Request",
    "A customer has requested an appointment.",
  );
}

async function expirePendingBookings(shopId?: string, customerId?: string): Promise<void> {
  const now = new Date().toISOString();
  for (const feeStatus of ["pending", "not_required"]) {
    let query = supabase
      .from("bookings")
      .update({
        booking_status: "expired",
        payment_status: "failed",
        ...(feeStatus === "pending" ? { platform_fee_status: "failed" } : {}),
      })
      .eq("booking_status", "pending_payment")
      .eq("platform_fee_status", feeStatus)
      .lte("expires_at", now);
    if (shopId) {
      query = query.eq("shop_id", shopId);
    }
    if (customerId) {
      query = query.eq("customer_id", customerId);
    }
    const { data: expiredRows, error } = await query.select("id");
    if (error) {
      console.error(`Expired booking cleanup failed: ${error.code ?? ""} ${error.message}`);
      throw new BookingError("Could not refresh expired bookings.", 500);
    }
    for (const expired of expiredRows ?? []) {
      await notifyBookingParty(
        expired.id,
        "customer",
        "booking_expired",
        "Booking Expired",
        "The booking payment or approval window expired. The reserved chair is available again.",
      );
    }
  }

  let expiredApprovals = supabase
    .from("bookings")
    .update({ booking_status: "expired", platform_fee_status: "refund_required" })
    .eq("booking_status", "pending_approval")
    .eq("platform_fee_status", "paid")
    .lte("expires_at", now);
  if (shopId) {
    expiredApprovals = expiredApprovals.eq("shop_id", shopId);
  }
  if (customerId) {
    expiredApprovals = expiredApprovals.eq("customer_id", customerId);
  }
  const { data: expiredApprovalRows, error: expirationError } = await expiredApprovals.select("id");
  if (expirationError) {
    console.error(`Expired approval cleanup failed: ${expirationError.code ?? ""} ${expirationError.message}`);
    throw new BookingError("Could not refresh expired booking approvals.", 500);
  }
  for (const expired of expiredApprovalRows ?? []) {
    await notifyBookingParty(
      expired.id,
      "customer",
      "booking_expired",
      "Booking Expired",
      "The three-minute shop approval window ended. The reserved chair is available again.",
    );
  }

  let refunds = supabase
    .from("bookings")
    .select("id, razorpay_payment_id, platform_fee_paise")
    .eq("platform_fee_status", "refund_required")
    .gt("platform_fee_paise", 0)
    .not("razorpay_payment_id", "is", null);
  if (shopId) {
    refunds = refunds.eq("shop_id", shopId);
  }
  if (customerId) {
    refunds = refunds.eq("customer_id", customerId);
  }
  const { data: refundRows, error: refundLookupError } = await refunds;
  if (refundLookupError) {
    console.error(`Pending platform-fee refund lookup failed: ${refundLookupError.code ?? ""} ${refundLookupError.message}`);
    throw new BookingError("Could not check the platform-fee refund.", 500);
  }
  for (const booking of refundRows ?? []) {
    if (!booking.razorpay_payment_id) {
      throw new BookingError("A platform-fee refund is missing its payment reference. Contact support.", 500);
    }
    await refundPlatformFee({
      bookingId: booking.id,
      paymentId: booking.razorpay_payment_id,
      amountPaise: booking.platform_fee_paise,
    });
  }
}

export async function processExpiredBookingApprovals(): Promise<void> {
  await expirePendingBookings();
}

export async function listCustomerBookings(customerId: string): Promise<BookingDetails[]> {
  await expirePendingBookings(undefined, customerId);
  const customerBookingsWithPayment = await supabase
    .from("bookings")
    .select("id, shop_id, starts_at, ends_at, services, total_price, payment_method, payment_status, platform_fee_paise, platform_fee_status, booking_status, expires_at, payment_url, paid_at, razorpay_payment_id")
    .eq("customer_id", customerId)
    .order("starts_at", { ascending: false });
  let data = customerBookingsWithPayment.data as BookingHistoryRow[] | null;
  let error = customerBookingsWithPayment.error;
  if (error && /paid_at/i.test(error.message)) {
    const fallbackBookings = await supabase
      .from("bookings")
      .select("id, shop_id, starts_at, ends_at, services, total_price, payment_method, payment_status, platform_fee_paise, platform_fee_status, booking_status, expires_at, payment_url, razorpay_payment_id")
      .eq("customer_id", customerId)
      .order("starts_at", { ascending: false });
    data = fallbackBookings.data as BookingHistoryRow[] | null;
    error = fallbackBookings.error;
  }
  if (error) {
    console.error(`Customer bookings lookup failed: ${error.code ?? ""} ${error.message}`);
    throw new BookingError("Could not load your bookings.", 500);
  }

  const shopIds = [...new Set((data ?? []).map((booking) => booking.shop_id))];
  const shopNames = new Map<string, string>();
  if (shopIds.length > 0) {
    const shopsResult = await supabase.from("partner_shops").select("id, name").in("id", shopIds);
    if (shopsResult.error) {
      console.error(`Booking shop names lookup failed: ${shopsResult.error.code ?? ""} ${shopsResult.error.message}`);
      throw new BookingError("Could not load your booking details.", 500);
    }
    for (const shop of shopsResult.data ?? []) {
      shopNames.set(shop.id, shop.name);
    }
  }

  return (data ?? []).map((booking) => ({
    id: booking.id,
    shopId: booking.shop_id,
    shopName: shopNames.get(booking.shop_id) ?? "GroomX shop",
    startsAt: booking.starts_at,
    endsAt: booking.ends_at,
    services: booking.services as SelectedService[],
    totalPrice: booking.total_price,
    paymentMethod: booking.payment_method as BookingPaymentMethod,
    paymentStatus: booking.payment_status,
    platformFeePaise: booking.platform_fee_paise,
    platformFeeStatus: booking.platform_fee_status,
    approvalExpiresAt: booking.booking_status === "pending_approval" ? booking.expires_at : null,
    status: booking.booking_status as BookingStatus,
    paymentUrl: booking.payment_url,
    paidAt: booking.paid_at ?? null,
    razorpayPaymentId: booking.razorpay_payment_id ?? null,
  }));
}

export async function cancelCustomerBooking(customerId: string, bookingId: string): Promise<void> {
  const { data: current, error: lookupError } = await supabase
    .from("bookings")
    .select("id, booking_status, payment_method, payment_status")
    .eq("id", bookingId)
    .eq("customer_id", customerId)
    .maybeSingle();
  if (lookupError) {
    throw new BookingError("Could not load this booking.", 500);
  }
  if (!current) {
    throw new BookingError("This booking was not found for your account.", 404);
  }
  if (!["pending_payment", "pending_approval", "confirmed"].includes(current.booking_status)) {
    throw new BookingError("This appointment can no longer be cancelled.", 409);
  }

  const paymentStatus =
    current.payment_method === "razorpay" && current.payment_status === "paid"
      ? "refund_required"
      : current.payment_status;
  const { data, error } = await supabase
    .from("bookings")
    .update({
      booking_status: "cancelled",
      payment_status: paymentStatus,
    })
    .eq("id", bookingId)
    .eq("customer_id", customerId)
    .in("booking_status", ["pending_payment", "pending_approval", "confirmed"])
    .select("id")
    .maybeSingle();
  if (error) {
    throw new BookingError("Could not cancel this booking.", 500);
  }
  if (!data) {
    throw new BookingError("The appointment state changed. Refresh and try again.", 409);
  }
  await notifyBookingParty(
    bookingId,
    "partner",
    "booking_cancelled",
    "Booking Cancelled",
    "The customer cancelled an appointment.",
  );
}

export async function listPartnerBookings(ownerId: string, shopId: string): Promise<BookingDetails[]> {
  await expirePendingBookings(shopId);
  const shop = await supabase
    .from("partner_shops")
    .select("id, name")
    .eq("id", shopId)
    .eq("owner_id", ownerId)
    .maybeSingle();
  if (shop.error) {
    console.error(`Partner shop lookup failed: ${shop.error.code ?? ""} ${shop.error.message}`);
    throw new BookingError("Could not load this shop's bookings.", 500);
  }
  const shopData = shop.data;
  if (!shopData) {
    throw new BookingError("Shop not found for this partner account.", 404);
  }
  const { data, error } = await supabase
    .from("bookings")
    .select("id, shop_id, customer_name, customer_phone, starts_at, ends_at, services, total_price, payment_method, payment_status, platform_fee_paise, platform_fee_status, booking_status, expires_at")
    .eq("shop_id", shopId)
    .order("starts_at", { ascending: true });
  if (error) {
    console.error(`Partner bookings lookup failed: ${error.code ?? ""} ${error.message}`);
    throw new BookingError("Could not load shop bookings.", 500);
  }
  return (data ?? []).map((booking) => ({
    id: booking.id,
    shopId: booking.shop_id,
    shopName: shopData.name,
    startsAt: booking.starts_at,
    endsAt: booking.ends_at,
    services: booking.services as SelectedService[],
    totalPrice: booking.total_price,
    paymentMethod: booking.payment_method as BookingPaymentMethod,
    paymentStatus: booking.payment_status,
    platformFeePaise: booking.platform_fee_paise,
    platformFeeStatus: booking.platform_fee_status,
    approvalExpiresAt: booking.booking_status === "pending_approval" ? booking.expires_at : null,
    status: booking.booking_status as BookingStatus,
    paymentUrl: null,
    customerName: booking.customer_name,
    customerPhone: booking.customer_phone,
  }));
}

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
  services: SelectedService[];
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

export type PartnerVisitFilters = {
  shopId?: string;
  search?: string;
  status?: PartnerVisitStatus | "all";
  dateFrom?: string;
  dateTo?: string;
  page?: number;
  pageSize?: number;
};

function visitStatus(booking: {
  booking_status: string;
  starts_at: string;
  actual_arrival_at: string | null;
}): PartnerVisitStatus {
  if (booking.booking_status === "cancelled") return "cancelled";
  if (booking.booking_status === "no_show") return "no_show";
  if (booking.booking_status === "checked_in") return "checked_in";
  if (booking.booking_status === "completed") {
    if (!booking.actual_arrival_at) return "completed_on_time";
    const delay = Math.max(
      0,
      Math.floor((new Date(booking.actual_arrival_at).getTime() - new Date(booking.starts_at).getTime()) / 60000),
    );
    return delay <= VISIT_GRACE_PERIOD_MINUTES ? "completed_on_time" : "completed_late";
  }
  return "pending";
}

export async function listPartnerVisitHistory(
  ownerId: string,
  filters: PartnerVisitFilters,
): Promise<PartnerVisitHistory> {
  await expirePendingBookings(filters.shopId);
  let shopsQuery = supabase
    .from("partner_shops")
    .select("id, name")
    .eq("owner_id", ownerId);
  if (filters.shopId) {
    shopsQuery = shopsQuery.eq("id", filters.shopId);
  }
  const shopsResult = await shopsQuery;
  if (shopsResult.error) {
    throw new BookingError("Could not verify partner shop ownership.", 500);
  }
  const shops = shopsResult.data ?? [];
  if (shops.length === 0) {
    throw new BookingError("Shop not found for this partner account.", 404);
  }
  const shopIds = shops.map((shop) => shop.id);
  const shopNames = new Map(shops.map((shop) => [shop.id, shop.name]));

  let query = supabase
    .from("bookings")
    .select("id, shop_id, customer_name, customer_phone, starts_at, ends_at, services, booking_status, actual_arrival_at, completed_at, marked_no_show_at")
    .in("shop_id", shopIds);
  if (filters.search?.trim()) {
    query = query.ilike("customer_name", `%${filters.search.trim()}%`);
  }
  if (filters.dateFrom) query = query.gte("starts_at", `${filters.dateFrom}T00:00:00+05:30`);
  if (filters.dateTo) query = query.lte("starts_at", `${filters.dateTo}T23:59:59.999+05:30`);
  const result = await query.order("starts_at", { ascending: false });
  if (result.error) {
    throw new BookingError("Could not load customer visit history.", 500);
  }

  let records = (result.data ?? []).map((booking) => {
    const status = visitStatus(booking);
    const arrivalDelayMinutes = booking.actual_arrival_at
      ? Math.max(
          0,
          Math.floor((new Date(booking.actual_arrival_at).getTime() - new Date(booking.starts_at).getTime()) / 60000),
        )
      : null;
    return {
      id: booking.id,
      shopId: booking.shop_id,
      shopName: shopNames.get(booking.shop_id) ?? "GroomX shop",
      customerName: booking.customer_name,
      customerPhone: booking.customer_phone,
      customerCategory: null,
      barberName: null,
      services: booking.services as SelectedService[],
      scheduledAt: booking.starts_at,
      endsAt: booking.ends_at,
      actualArrivalAt: booking.actual_arrival_at,
      arrivalDelayMinutes,
      completedAt: booking.completed_at,
      markedNoShowAt: booking.marked_no_show_at,
      status,
    } satisfies PartnerVisitRecord;
  });
  if (filters.status && filters.status !== "all") {
    records = records.filter((record) => record.status === filters.status);
  }

  const summary = {
    total: records.length,
    completed: records.filter((record) => record.status === "completed_on_time" || record.status === "completed_late").length,
    onTime: records.filter((record) => record.status === "completed_on_time").length,
    late: records.filter((record) => record.status === "completed_late").length,
    noShows: records.filter((record) => record.status === "no_show").length,
    cancelled: records.filter((record) => record.status === "cancelled").length,
  };
  const page = Math.max(1, filters.page ?? 1);
  const pageSize = Math.min(100, Math.max(1, filters.pageSize ?? 25));
  const offset = (page - 1) * pageSize;
  return {
    records: records.slice(offset, offset + pageSize),
    total: records.length,
    page,
    pageSize,
    summary,
  };
}

export async function respondToPartnerBooking(
  ownerId: string,
  bookingId: string,
  response: "approved" | "declined",
): Promise<void> {
  const { data, error } = await supabase.rpc("respond_groomx_booking_approval", {
    p_booking_id: bookingId,
    p_owner_id: ownerId,
    p_approve: response === "approved",
  });
  if (error) {
    if (error.message.includes("BOOKING_NOT_FOUND")) {
      throw new BookingError("This booking was not found for your shop.", 404);
    }
    if (error.message.includes("BOOKING_NOT_PENDING")) {
      throw new BookingError("This approval request is no longer active.", 409);
    }
    console.error(`Partner approval response failed: ${error.code ?? ""} ${error.message}`);
    throw new BookingError("Could not update this approval request.", 500);
  }
  const result = Array.isArray(data) ? data[0] : data;
  if (
    !isRecord(result) ||
    (result.result !== "approved" && result.result !== "declined" && result.result !== "expired")
  ) {
    throw new BookingError("The shop's response could not be saved.", 500);
  }
  if (result.result !== "approved") {
    const paymentId = cleanString(result.razorpay_payment_id);
    const amountPaise = Number(result.platform_fee_paise);
    if (!paymentId || !Number.isInteger(amountPaise) || amountPaise < 1) {
      throw new BookingError("The booking was cancelled, but its fee refund needs support.", 500);
    }
    await refundPlatformFee({
      bookingId,
      paymentId,
      amountPaise,
    });
    await notifyBookingParty(
      bookingId,
      "customer",
      "booking_declined",
      "Booking Declined",
      "The partner could not accept this appointment.",
    );
  } else {
    await notifyBookingParty(
      bookingId,
      "customer",
      "booking_confirmed",
      "Booking Confirmed",
      "Your appointment has been confirmed.",
    );
  }
}

async function getOwnerShopIds(ownerId: string): Promise<string[]> {
  const { data, error } = await supabase
    .from("partner_shops")
    .select("id")
    .eq("owner_id", ownerId);
  if (error) {
    console.error(`Partner booking authorization failed: ${error.code ?? ""} ${error.message}`);
    throw new BookingError("Could not verify shop ownership.", 500);
  }
  const shopIds = (data ?? []).map((shop) => shop.id);
  if (shopIds.length === 0) {
    throw new BookingError("No shop is linked to this partner account.", 404);
  }
  return shopIds;
}

export async function updatePartnerBooking(
  ownerId: string,
  bookingId: string,
  status: "cancelled" | "completed",
): Promise<void> {
  const shopIds = await getOwnerShopIds(ownerId);
  const { data: current, error: lookupError } = await supabase
    .from("bookings")
    .select("payment_method, payment_status, booking_status")
    .eq("id", bookingId)
    .in("shop_id", shopIds)
    .maybeSingle();
  if (lookupError) {
    console.error(`Partner booking lookup failed: ${lookupError.code ?? ""} ${lookupError.message}`);
    throw new BookingError("Could not load this booking.", 500);
  }
  if (!current) {
    throw new BookingError("This booking was not found for your shop.", 404);
  }
  if (status === "completed" && current.booking_status !== "checked_in") {
    throw new BookingError("Check in the customer before marking the appointment complete.", 409);
  }
  if (status === "cancelled" && !["confirmed", "checked_in"].includes(current.booking_status)) {
    throw new BookingError("This appointment can no longer be cancelled.", 409);
  }
  const paymentStatus =
    status === "cancelled" &&
    current.payment_method === "razorpay" &&
    current.payment_status === "paid"
      ? "refund_required"
      : current.payment_status;
  const { data, error } = await supabase
    .from("bookings")
    .update({
      booking_status: status,
      payment_status: paymentStatus,
      ...(status === "completed" ? { completed_at: new Date().toISOString() } : {}),
    })
    .eq("id", bookingId)
    .in("shop_id", shopIds)
    .in("booking_status", status === "completed" ? ["checked_in"] : ["confirmed", "checked_in"])
    .select("id")
    .maybeSingle();
  if (error) {
    console.error(`Partner booking update failed: ${error.code ?? ""} ${error.message}`);
    throw new BookingError("Could not update this booking.", 500);
  }
  if (!data) {
    throw new BookingError("The appointment state changed. Refresh and try again.", 409);
  }
  await notifyBookingParty(
    bookingId,
    "customer",
    status === "completed" ? "service_completed" : "booking_cancelled",
    status === "completed" ? "Service Completed" : "Booking Cancelled",
    status === "completed"
      ? "Your appointment has been marked as completed. Thank you for choosing GroomX!"
      : "The partner cancelled this appointment.",
  );
}

export async function checkInPartnerBooking(ownerId: string, bookingId: string): Promise<void> {
  const shopIds = await getOwnerShopIds(ownerId);
  const now = new Date().toISOString();
  const { data, error } = await supabase
    .from("bookings")
    .update({
      booking_status: "checked_in",
      actual_arrival_at: now,
    })
    .eq("id", bookingId)
    .in("shop_id", shopIds)
    .eq("booking_status", "confirmed")
    .select("id")
    .maybeSingle();
  if (error) {
    throw new BookingError("Could not record customer check-in.", 500);
  }
  if (!data) {
    throw new BookingError("Only a confirmed appointment can be checked in.", 409);
  }
  await notifyBookingParty(
    bookingId,
    "customer",
    "customer_arrived",
    "Customer Arrived",
    "The partner has recorded your arrival.",
  );
}

export async function markPartnerBookingNoShow(ownerId: string, bookingId: string): Promise<void> {
  const shopIds = await getOwnerShopIds(ownerId);
  const now = new Date().toISOString();
  const { data, error } = await supabase
    .from("bookings")
    .update({
      booking_status: "no_show",
      marked_no_show_at: now,
      marked_no_show_by: ownerId,
    })
    .eq("id", bookingId)
    .in("shop_id", shopIds)
    .eq("booking_status", "confirmed")
    .select("id")
    .maybeSingle();
  if (error) {
    throw new BookingError("Could not mark the appointment as no-show.", 500);
  }
  if (!data) {
    throw new BookingError("Only a confirmed appointment can be marked as no-show.", 409);
  }
  await notifyBookingParty(
    bookingId,
    "customer",
    "booking_no_show",
    "Booking Marked No-Show",
    "This appointment was marked as no-show.",
  );
}

export async function markPartnerBookingPaid(ownerId: string, bookingId: string): Promise<void> {
  const shopIds = await getOwnerShopIds(ownerId);
  const { data, error } = await supabase
    .from("bookings")
    .update({ payment_status: "paid", paid_at: new Date().toISOString() })
    .eq("id", bookingId)
    .in("shop_id", shopIds)
    .eq("payment_method", "pay_at_shop")
    .eq("payment_status", "unpaid")
    .in("booking_status", ["confirmed", "checked_in", "completed"])
    .select("id")
    .maybeSingle();
  if (error) {
    console.error(`Pay-at-shop status update failed: ${error.code ?? ""} ${error.message}`);
    throw new BookingError("Could not record this payment.", 500);
  }
  if (!data) {
    throw new BookingError("Only unpaid pay-at-shop bookings can be marked paid.", 409);
  }
}

export function isBookingRequest(value: unknown): value is {
  shopId: string;
  startsAt: string;
  serviceIds: string[];
  paymentMethod: BookingPaymentMethod;
  idempotencyKey?: string;
} {
  return (
    isRecord(value) &&
    typeof value.shopId === "string" &&
    typeof value.startsAt === "string" &&
    (value.idempotencyKey === undefined ||
      (typeof value.idempotencyKey === "string" &&
        value.idempotencyKey.trim().length > 0 &&
        value.idempotencyKey.length <= 128)) &&
    Array.isArray(value.serviceIds) &&
    value.serviceIds.every((id) => typeof id === "string") &&
    (value.paymentMethod === "pay_at_shop" || value.paymentMethod === "razorpay")
  );
}

export function isPartnerBookingUpdate(value: unknown): value is
  | { status: "cancelled" | "completed" | "checked_in" | "no_show" | "approved" | "declined" }
  | { paymentStatus: "paid" } {
  return (
    isRecord(value) &&
    ((value.status === "cancelled" ||
      value.status === "completed" ||
    value.status === "checked_in" ||
    value.status === "no_show" ||
      value.status === "approved" ||
      value.status === "declined") ||
      value.paymentStatus === "paid")
  );
}

