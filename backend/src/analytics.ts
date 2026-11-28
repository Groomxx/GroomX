import { supabase } from "./supabase.ts";
import { BookingError } from "./bookings.ts";

export type AnalyticsPreset =
  | "today"
  | "yesterday"
  | "7"
  | "30"
  | "this_month"
  | "last_month"
  | "this_year"
  | "custom";

type DateRange = { start: Date; end: Date };

function kolkataNow(): Date {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Kolkata",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(new Date());
  const values = Object.fromEntries(parts.filter((part) => part.type !== "literal").map((part) => [part.type, part.value]));
  return new Date(`${values.year}-${values.month}-${values.day}T12:00:00+05:30`);
}

function startOfDay(date: Date): Date {
  return new Date(`${date.toISOString().slice(0, 10)}T00:00:00+05:30`);
}

function endOfDay(date: Date): Date {
  return new Date(`${date.toISOString().slice(0, 10)}T23:59:59.999+05:30`);
}

function shiftDays(date: Date, days: number): Date {
  const copy = new Date(date);
  copy.setUTCDate(copy.getUTCDate() + days);
  return copy;
}

function rangePreset(preset: AnalyticsPreset, dateFrom?: string, dateTo?: string): DateRange {
  const now = kolkataNow();
  if (preset === "today") return { start: startOfDay(now), end: endOfDay(now) };
  if (preset === "yesterday") {
    const yesterday = shiftDays(now, -1);
    return { start: startOfDay(yesterday), end: endOfDay(yesterday) };
  }
  if (preset === "7") return { start: startOfDay(shiftDays(now, -6)), end: endOfDay(now) };
  if (preset === "30") return { start: startOfDay(shiftDays(now, -29)), end: endOfDay(now) };
  if (preset === "this_month") {
    const start = new Date(`${now.toISOString().slice(0, 7)}-01T00:00:00+05:30`);
    return { start, end: endOfDay(now) };
  }
  if (preset === "last_month") {
    const firstThisMonth = new Date(`${now.toISOString().slice(0, 7)}-01T00:00:00+05:30`);
    const first = new Date(firstThisMonth);
    first.setUTCMonth(first.getUTCMonth() - 1);
    return { start: startOfDay(first), end: new Date(firstThisMonth.getTime() - 1) };
  }
  if (preset === "this_year") {
    const year = now.toISOString().slice(0, 4);
    return {
      start: new Date(`${year}-01-01T00:00:00+05:30`),
      end: endOfDay(now),
    };
  }
  if (!dateFrom || !dateTo) throw new BookingError("Choose both a start and end date.", 400);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(dateFrom) || !/^\d{4}-\d{2}-\d{2}$/.test(dateTo)) {
    throw new BookingError("Use valid custom dates.", 400);
  }
  const start = startOfDay(new Date(`${dateFrom}T12:00:00+05:30`));
  const end = endOfDay(new Date(`${dateTo}T12:00:00+05:30`));
  if (!Number.isFinite(start.getTime()) || !Number.isFinite(end.getTime())) {
    throw new BookingError("Use valid custom dates.", 400);
  }
  if (dateKey(start) !== dateFrom || dateKey(end) !== dateTo) {
    throw new BookingError("Use valid custom dates.", 400);
  }
  if (start > end) throw new BookingError("The custom start date must be before or equal to the end date.", 400);
  return { start, end };
}

function previousRange(range: DateRange): DateRange {
  const duration = range.end.getTime() - range.start.getTime() + 1;
  const end = new Date(range.start.getTime() - 1);
  return { start: new Date(end.getTime() - duration + 1), end };
}

function isInRange(value: string | null, range: DateRange): boolean {
  if (!value) return false;
  const date = new Date(value);
  return date >= range.start && date <= range.end;
}

function visitDate(booking: {
  booking_status: string;
  completed_at: string | null;
  starts_at: string;
  actual_arrival_at: string | null;
}) {
  if (booking.booking_status !== "completed") return null;
  return booking.completed_at ?? booking.starts_at;
}

function revenuePaise(booking: {
  payment_method: string;
  payment_status: string;
  platform_fee_status: string;
  platform_fee_paise: number;
  total_price: number;
  razorpay_payment_id: string | null;
  paid_at: string | null;
}) {
  if (!booking.paid_at) return 0;
  const refundedStatuses = ["refund_required", "refund_initiated", "refunded"];
  if (refundedStatuses.includes(booking.payment_status) || refundedStatuses.includes(booking.platform_fee_status)) return 0;

  if (booking.payment_method === "pay_at_shop") {
    return booking.platform_fee_status === "paid" ? booking.platform_fee_paise : 0;
  }
  if (booking.payment_status === "paid" && booking.razorpay_payment_id) {
    return booking.platform_fee_paise > 0 ? booking.platform_fee_paise : booking.total_price * 100;
  }
  return 0;
}

function dateKey(date: Date): string {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Kolkata",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(date);
  const values = Object.fromEntries(parts.filter((part) => part.type !== "literal").map((part) => [part.type, part.value]));
  return `${values.year}-${values.month}-${values.day}`;
}

function monthKey(date: Date): string {
  return dateKey(date).slice(0, 7);
}

export async function getPartnerAnalytics(
  ownerId: string,
  input: {
    shopId?: string;
    preset: AnalyticsPreset;
    dateFrom?: string;
    dateTo?: string;
  },
) {
  let shopsQuery = supabase
    .from("partner_shops")
    .select("id, name")
    .eq("owner_id", ownerId);
  if (input.shopId) shopsQuery = shopsQuery.eq("id", input.shopId);
  const shopsResult = await shopsQuery;
  if (shopsResult.error) throw new BookingError("Could not verify partner shop ownership.", 500);
  const shops = shopsResult.data ?? [];
  if (shops.length === 0) throw new BookingError("Shop not found for this partner account.", 404);
  const shopIds = shops.map((shop) => shop.id);

  const bookingsResult = await supabase
    .from("bookings")
    .select("id, shop_id, customer_id, starts_at, ends_at, booking_status, payment_method, payment_status, platform_fee_status, platform_fee_paise, total_price, razorpay_payment_id, paid_at, actual_arrival_at, completed_at")
    .in("shop_id", shopIds);
  if (bookingsResult.error) throw new BookingError("Could not load partner analytics.", 500);
  const bookings = bookingsResult.data ?? [];

  const selected = rangePreset(input.preset, input.dateFrom, input.dateTo);
  const now = kolkataNow();

  const revenueSummary = (range: DateRange) => {
    let revenue = 0;
    let transactions = 0;
    for (const booking of bookings) {
      if (!isInRange(booking.paid_at, range)) continue;
      const amount = revenuePaise(booking);
      if (amount > 0) {
        revenue += amount;
        transactions += 1;
      }
    }
    return { revenuePaise: revenue, transactions };
  };

  const footfallSummary = (range: DateRange) => {
    let visits = 0;
    const customerIds = new Set<string>();
    for (const booking of bookings) {
      const value = visitDate(booking);
      if (value && isInRange(value, range)) {
        visits += 1;
        customerIds.add(booking.customer_id);
      }
    }
    return { visits, uniqueCustomers: customerIds.size };
  };

  const today = rangePreset("today");
  const yesterday = rangePreset("yesterday");
  const last7 = rangePreset("7");
  const last30 = rangePreset("30");
  const monthStart = new Date(`${now.toISOString().slice(0, 7)}-01T00:00:00+05:30`);
  const thisMonth = { start: monthStart, end: endOfDay(now) };
  const yearStart = new Date(`${now.toISOString().slice(0, 4)}-01-01T00:00:00+05:30`);
  const thisYear = { start: yearStart, end: endOfDay(now) };

  const selectedRevenue = revenueSummary(selected);
  const previousRevenue = revenueSummary(previousRange(selected));
  const selectedFootfall = footfallSummary(selected);

  const durationDays = Math.max(1, Math.ceil((selected.end.getTime() - selected.start.getTime()) / 86400000));
  const revenueChangePercent =
    previousRevenue.revenuePaise > 0
      ? ((selectedRevenue.revenuePaise - previousRevenue.revenuePaise) / previousRevenue.revenuePaise) * 100
      : null;

  const revenueTrend: { label: string; valuePaise: number }[] = [];
  const visitTrend: { label: string; value: number }[] = [];
  const spanDays = Math.ceil((selected.end.getTime() - selected.start.getTime()) / 86400000) + 1;
  const useMonthly = spanDays > 92;
  if (useMonthly) {
    const buckets = new Map<string, number>();
    const visitBuckets = new Map<string, number>();
    for (const booking of bookings) {
      if (booking.paid_at) {
        const amount = revenuePaise(booking);
        const date = new Date(booking.paid_at);
        if (amount > 0 && date >= selected.start && date <= selected.end) {
          const key = monthKey(date);
          buckets.set(key, (buckets.get(key) ?? 0) + amount);
        }
      }
      const value = visitDate(booking);
      if (value) {
        const date = new Date(value);
        if (date >= selected.start && date <= selected.end) {
          const key = monthKey(date);
          visitBuckets.set(key, (visitBuckets.get(key) ?? 0) + 1);
        }
      }
    }
    const keys = new Set([...buckets.keys(), ...visitBuckets.keys()]);
    for (const key of [...keys].sort()) {
      revenueTrend.push({ label: key, valuePaise: buckets.get(key) ?? 0 });
      visitTrend.push({ label: key, value: visitBuckets.get(key) ?? 0 });
    }
  } else {
    for (let date = startOfDay(selected.start); date <= selected.end; date = shiftDays(date, 1)) {
      const key = dateKey(date);
      let revenue = 0;
      let visits = 0;
      for (const booking of bookings) {
        const amount = booking.paid_at ? revenuePaise(booking) : 0;
        if (amount > 0 && dateKey(new Date(booking.paid_at!)) === key) revenue += amount;
        const value = visitDate(booking);
        if (value && dateKey(new Date(value)) === key) visits += 1;
      }
      revenueTrend.push({ label: key, valuePaise: revenue });
      visitTrend.push({ label: key, value: visits });
    }
  }

  const slotNames = [
    "Before 9 AM",
    "9 AM - 11 AM",
    "11 AM - 1 PM",
    "1 PM - 3 PM",
    "3 PM - 5 PM",
    "5 PM - 7 PM",
    "7 PM - 9 PM",
    "After 9 PM",
  ];
  const slotCounts = new Array(slotNames.length).fill(0) as number[];
  for (const booking of bookings) {
    if (!booking.actual_arrival_at || !isInRange(booking.actual_arrival_at, selected)) continue;
    const hour = Number(new Intl.DateTimeFormat("en-IN", {
      timeZone: "Asia/Kolkata",
      hour: "numeric",
      hourCycle: "h23",
    }).format(new Date(booking.actual_arrival_at)));
    let index = 0;
    if (hour >= 21) index = 7;
    else if (hour < 9) index = 0;
    else if (hour < 11) index = 1;
    else if (hour < 13) index = 2;
    else if (hour < 15) index = 3;
    else if (hour < 17) index = 4;
    else if (hour < 19) index = 5;
    else index = 6;
    slotCounts[index] += 1;
  }
  const peakHours = slotNames.map((label, index) => ({ label, visits: slotCounts[index] }));
  const busiest = peakHours.reduce((best, slot) => slot.visits > best.visits ? slot : best, peakHours[0]);
  const least = peakHours.reduce((best, slot) => slot.visits < best.visits ? slot : best, peakHours[0]);

  const appointmentRecords = bookings.filter((booking) => {
    const date = new Date(booking.starts_at);
    return date >= selected.start && date <= selected.end;
  });
  const completed = appointmentRecords.filter((booking) => booking.booking_status === "completed").length;
  const cancelled = appointmentRecords.filter((booking) => booking.booking_status === "cancelled").length;
  const noShows = appointmentRecords.filter((booking) => booking.booking_status === "no_show").length;
  const eligible = appointmentRecords.filter((booking) =>
    ["confirmed", "checked_in", "completed", "no_show"].includes(booking.booking_status),
  ).length;
  const completionRate = eligible > 0 ? (completed / eligible) * 100 : 0;
  const noShowRate = eligible > 0 ? (noShows / eligible) * 100 : 0;

  return {
    shops,
    period: {
      dateFrom: dateKey(selected.start),
      dateTo: dateKey(selected.end),
    },
    revenue: {
      selectedPaise: selectedRevenue.revenuePaise,
      transactions: selectedRevenue.transactions,
      averageTransactionPaise: selectedRevenue.transactions > 0
        ? Math.round(selectedRevenue.revenuePaise / selectedRevenue.transactions)
        : 0,
      previousPaise: previousRevenue.revenuePaise,
      changePercent: revenueChangePercent,
      todayPaise: revenueSummary(today).revenuePaise,
      yesterdayPaise: revenueSummary(yesterday).revenuePaise,
      last7Paise: revenueSummary(last7).revenuePaise,
      last30Paise: revenueSummary(last30).revenuePaise,
      monthPaise: revenueSummary(thisMonth).revenuePaise,
      yearPaise: revenueSummary(thisYear).revenuePaise,
      trend: revenueTrend,
      methodology: "Net collected revenue is calculated from recorded paid_at transactions: captured Razorpay full booking payments and captured platform-fee payments. Refunded and refund-pending payments are excluded. Pay-at-shop revenue other than the recorded platform fee is not invented.",
    },
    footfall: {
      selectedVisits: selectedFootfall.visits,
      uniqueCustomers: selectedFootfall.uniqueCustomers,
      todayVisits: footfallSummary(today).visits,
      yesterdayVisits: footfallSummary(yesterday).visits,
      last7Visits: footfallSummary(last7).visits,
      last30Visits: footfallSummary(last30).visits,
      monthVisits: footfallSummary(thisMonth).visits,
      yearVisits: footfallSummary(thisYear).visits,
      averageDailyVisits: Number((selectedFootfall.visits / durationDays).toFixed(2)),
      trend: visitTrend,
    },
    peakHours: {
      slots: peakHours,
      busiest,
      least,
    },
    performance: {
      completed,
      cancelled,
      noShows,
      eligible,
      completionRate,
      noShowRate,
      averageRevenuePerVisitPaise: completed > 0
        ? Math.round(selectedRevenue.revenuePaise / completed)
        : 0,
    },
  };
}
