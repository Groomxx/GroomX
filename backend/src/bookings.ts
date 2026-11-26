import { createHmac, timingSafeEqual } from "node:crypto";
import { supabase } from "./supabase.ts";

export type BookingPaymentMethod = "pay_at_shop" | "razorpay";
export type BookingStatus =
  | "pending_payment"
  | "confirmed"
  | "cancelled"
  | "completed"
  | "expired"
  | "payment_conflict";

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
  status: BookingStatus;
  paymentUrl: string | null;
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

const weekdays = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];
const slotStepMinutes = 15;
const paymentHoldSeconds = 15 * 60;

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

function getIstDateTime(date: string, minutesAfterMidnight: number): Date {
  const hours = Math.floor(minutesAfterMidnight / 60);
  const minutes = minutesAfterMidnight % 60;
  return new Date(
    `${date}T${String(hours).padStart(2, "0")}:${String(minutes).padStart(2, "0")}:00+05:30`,
  );
}

function toMinutes(value: string | null): number | null {
  if (!value || !/^([01]\d|2[0-3]):[0-5]\d$/.test(value)) {
    return null;
  }
  const [hours, minutes] = value.split(":").map(Number);
  return hours * 60 + minutes;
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
  const openingHours = shop.opening_hours.find((entry) => entry.day === dayName);
  const opensAt = openingHours?.open ? toMinutes(openingHours.opensAt) : null;
  const closesAt = openingHours?.open ? toMinutes(openingHours.closesAt) : null;
  if (opensAt === null || closesAt === null || closesAt <= opensAt) {
    return { date: dateValue, totalPrice, totalMinutes, services, slots: [] };
  }

  const startsAtDay = getIstDateTime(dateValue, 0).toISOString();
  const endsAtDay = getIstDateTime(dateValue, 24 * 60).toISOString();
  const { data: bookings, error } = await supabase
    .from("bookings")
    .select("starts_at, ends_at, booking_status, expires_at")
    .eq("shop_id", shopId)
    .in("booking_status", ["confirmed", "pending_payment"])
    .lt("starts_at", endsAtDay)
    .gt("ends_at", startsAtDay);

  if (error) {
    console.error(`Booking availability lookup failed: ${error.code ?? ""} ${error.message}`);
    throw new BookingError("Could not load appointment availability.", 500);
  }

  const now = Date.now();
  const active = (bookings ?? []).filter((booking) =>
    booking.booking_status === "confirmed" ||
    (booking.expires_at && new Date(booking.expires_at).getTime() > now),
  );
  const slots: Slot[] = [];
  for (let startMinute = opensAt; startMinute + totalMinutes <= closesAt; startMinute += slotStepMinutes) {
    const startsAt = getIstDateTime(dateValue, startMinute);
    const endsAt = getIstDateTime(dateValue, startMinute + totalMinutes);
    if (startsAt.getTime() <= now) {
      continue;
    }

    const overlapping = active.filter(
      (booking) =>
        new Date(booking.starts_at).getTime() < endsAt.getTime() &&
        new Date(booking.ends_at).getTime() > startsAt.getTime(),
    ).length;
    const remainingCapacity = shop.booking_capacity - overlapping;
    if (remainingCapacity > 0) {
      slots.push({
        startsAt: startsAt.toISOString(),
        endsAt: endsAt.toISOString(),
        label: labelTime(startsAt),
        remainingCapacity,
      });
    }
  }

  return { date: dateValue, totalPrice, totalMinutes, services, slots };
}

function paymentConfiguration(): { keyId: string; keySecret: string; webhookSecret: string } {
  const keyId = process.env.RAZORPAY_KEY_ID;
  const keySecret = process.env.RAZORPAY_KEY_SECRET;
  const webhookSecret = process.env.RAZORPAY_WEBHOOK_SECRET;
  if (!keyId || !keySecret || !webhookSecret) {
    throw new BookingError("Online payments are not configured yet. Choose pay at the shop.", 503);
  }
  return { keyId, keySecret, webhookSecret };
}

async function createRazorpayLink(input: {
  bookingId: string;
  paymentExpiresAt: string;
  amount: number;
  description: string;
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
      amount: input.amount * 100,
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

export async function createBooking(
  customerId: string,
  input: {
    shopId: string;
    startsAt: string;
    serviceIds: string[];
    paymentMethod: BookingPaymentMethod;
  },
): Promise<BookingDetails> {
  const shop = await getVerifiedShop(input.shopId);
  const customerResult = await supabase
    .from("users")
    .select("role, first_name, second_name, last_name, email, phone")
    .eq("id", customerId)
    .maybeSingle();
  if (customerResult.error) {
    console.error(`Customer lookup failed: ${customerResult.error.code ?? ""} ${customerResult.error.message}`);
    throw new BookingError("Could not load your account details.", 500);
  }
  const customer = customerResult.data;
  if (!customer || customer.role !== "customer") {
    throw new BookingError("Sign in with a customer account to book.", 401);
  }

  if (input.paymentMethod !== "pay_at_shop" && input.paymentMethod !== "razorpay") {
    throw new BookingError("Choose a valid payment method.");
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

  if (input.paymentMethod === "razorpay") {
    paymentConfiguration();
    if (availability.totalPrice < 1) {
      throw new BookingError("Online payment requires a service total greater than zero.");
    }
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
    p_payment_method: input.paymentMethod,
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
    paymentMethod: input.paymentMethod,
    paymentStatus: input.paymentMethod === "pay_at_shop" ? "unpaid" : "pending",
    status: input.paymentMethod === "pay_at_shop" ? "confirmed" : "pending_payment",
    paymentUrl: null,
  };
  if (input.paymentMethod === "pay_at_shop") {
    return booking;
  }

  const paymentExpiresAt =
    typeof reservation.payment_expires_at === "string"
      ? reservation.payment_expires_at
      : new Date(Date.now() + paymentHoldSeconds * 1000).toISOString();
  let link: { id: string; shortUrl: string };
  try {
    link = await createRazorpayLink({
      bookingId: booking.id,
      paymentExpiresAt,
      amount: booking.totalPrice,
      description: `${shop.name} appointment`,
      customer: { name: customerName, email: customerEmail, phone: customerPhone },
    });
  } catch (error) {
    const released = await supabase
      .from("bookings")
      .update({ booking_status: "cancelled", payment_status: "failed" })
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
  if (!isRecord(event) || event.event !== "payment_link.paid" || !isRecord(event.payload)) {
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
    .select("id, booking_status, payment_status, total_price, razorpay_payment_link_id")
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
  const paymentMatchesBooking =
    entity.status === "paid" &&
    entity.currency === "INR" &&
    Number(entity.amount) === booking.total_price * 100 &&
    Number(entity.amount_paid) === booking.total_price * 100 &&
    payment?.status === "captured" &&
    payment.currency === "INR" &&
    Number(payment.amount) === booking.total_price * 100;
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
    return;
  }
  if (result !== "confirmed") {
    throw new BookingError("Could not confirm the paid booking.", 500);
  }
}

async function expirePendingBookings(shopId?: string, customerId?: string): Promise<void> {
  let query = supabase
    .from("bookings")
    .update({ booking_status: "expired", payment_status: "failed" })
    .eq("booking_status", "pending_payment")
    .lte("expires_at", new Date().toISOString());
  if (shopId) {
    query = query.eq("shop_id", shopId);
  }
  if (customerId) {
    query = query.eq("customer_id", customerId);
  }
  const { error } = await query;
  if (error) {
    console.error(`Expired booking cleanup failed: ${error.code ?? ""} ${error.message}`);
    throw new BookingError("Could not refresh expired bookings.", 500);
  }
}

export async function listCustomerBookings(customerId: string): Promise<BookingDetails[]> {
  await expirePendingBookings(undefined, customerId);
  const { data, error } = await supabase
    .from("bookings")
    .select("id, shop_id, starts_at, ends_at, services, total_price, payment_method, payment_status, booking_status, payment_url")
    .eq("customer_id", customerId)
    .order("starts_at", { ascending: false });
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
    status: booking.booking_status as BookingStatus,
    paymentUrl: booking.payment_url,
  }));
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
    .select("id, shop_id, customer_name, customer_phone, starts_at, ends_at, services, total_price, payment_method, payment_status, booking_status")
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
    status: booking.booking_status as BookingStatus,
    paymentUrl: null,
    customerName: booking.customer_name,
    customerPhone: booking.customer_phone,
  }));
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
    .select("payment_method, payment_status")
    .eq("id", bookingId)
    .in("shop_id", shopIds)
    .eq("booking_status", "confirmed")
    .maybeSingle();
  if (lookupError) {
    console.error(`Partner booking lookup failed: ${lookupError.code ?? ""} ${lookupError.message}`);
    throw new BookingError("Could not load this booking.", 500);
  }
  if (!current) {
    throw new BookingError("Only confirmed bookings can be cancelled or completed.", 409);
  }
  const paymentStatus =
    status === "cancelled" &&
    current.payment_method === "razorpay" &&
    current.payment_status === "paid"
      ? "refund_required"
      : current.payment_status;
  const { data, error } = await supabase
    .from("bookings")
    .update({ booking_status: status, payment_status: paymentStatus })
    .eq("id", bookingId)
    .in("shop_id", shopIds)
    .eq("booking_status", "confirmed")
    .select("id")
    .maybeSingle();
  if (error) {
    console.error(`Partner booking update failed: ${error.code ?? ""} ${error.message}`);
    throw new BookingError("Could not update this booking.", 500);
  }
  if (!data) {
    throw new BookingError("Only confirmed bookings can be cancelled or completed.", 409);
  }
}

export async function markPartnerBookingPaid(ownerId: string, bookingId: string): Promise<void> {
  const shopIds = await getOwnerShopIds(ownerId);
  const { data, error } = await supabase
    .from("bookings")
    .update({ payment_status: "paid" })
    .eq("id", bookingId)
    .in("shop_id", shopIds)
    .eq("payment_method", "pay_at_shop")
    .eq("payment_status", "unpaid")
    .in("booking_status", ["confirmed", "completed"])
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
} {
  return (
    isRecord(value) &&
    typeof value.shopId === "string" &&
    typeof value.startsAt === "string" &&
    Array.isArray(value.serviceIds) &&
    value.serviceIds.every((id) => typeof id === "string") &&
    (value.paymentMethod === "pay_at_shop" || value.paymentMethod === "razorpay")
  );
}

export function isPartnerBookingUpdate(value: unknown): value is
  | { status: "cancelled" | "completed" }
  | { paymentStatus: "paid" } {
  return (
    isRecord(value) &&
    ((value.status === "cancelled" || value.status === "completed") ||
      value.paymentStatus === "paid")
  );
}

