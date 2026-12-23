export const weekdays = [
  "Sunday",
  "Monday",
  "Tuesday",
  "Wednesday",
  "Thursday",
  "Friday",
  "Saturday",
] as const;

export const slotStepMinutes = 15;
export const indiaUtcOffsetMinutes = 330;

export type ShopOpeningHours = {
  day: string;
  open: boolean;
  opensAt: string | null;
  closesAt: string | null;
};

export function getIstDateTime(date: string, minutesAfterMidnight: number): Date {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) {
    throw new Error("Choose a valid booking date.");
  }
  const [year, month, day] = date.split("-").map(Number);
  if (
    !Number.isInteger(minutesAfterMidnight) ||
    minutesAfterMidnight < 0 ||
    minutesAfterMidnight > 24 * 60
  ) {
    throw new Error("Choose a valid appointment time.");
  }

  const hours = Math.floor(minutesAfterMidnight / 60);
  const minutes = minutesAfterMidnight % 60;
  const utcTime = Date.UTC(year, month - 1, day, hours, minutes, 0, 0);
  return new Date(utcTime - indiaUtcOffsetMinutes * 60 * 1000);
}

export function toMinutes(value: string | null): number | null {
  if (!value || !/^([01]\d|2[0-3]):[0-5]\d$/.test(value)) {
    return null;
  }
  const [hours, minutes] = value.split(":").map(Number);
  return hours * 60 + minutes;
}

export function getOperatingWindowForDay(
  openingHours: ShopOpeningHours[],
  day: string,
): { opensAt: number; closesAt: number } | null {
  const hours = openingHours.find((entry) => entry.day === day);
  if (!hours?.open) {
    return null;
  }
  const opensAt = toMinutes(hours.opensAt);
  const closesAt = toMinutes(hours.closesAt);
  if (opensAt === null || closesAt === null || closesAt <= opensAt) {
    return null;
  }
  return { opensAt, closesAt };
}

export function getSlotStartMinutes(opensAt: number, closesAt: number): number[] {
  if (
    !Number.isInteger(opensAt) ||
    !Number.isInteger(closesAt) ||
    opensAt < 0 ||
    closesAt > 24 * 60 ||
    closesAt <= opensAt
  ) {
    return [];
  }

  const starts: number[] = [];
  for (let startMinute = opensAt; startMinute <= closesAt; startMinute += slotStepMinutes) {
    starts.push(startMinute);
  }
  return starts;
}

export function getRemainingCapacityForSlot(
  capacity: number,
  startsAt: Date,
  bookings: readonly { starts_at: string; ends_at: string }[],
): number {
  const reservationsForSlot = bookings.filter(
    (booking) => new Date(booking.starts_at).getTime() === startsAt.getTime(),
  ).length;
  return Math.max(0, capacity - reservationsForSlot);
}

export function getRemainingCapacityForInterval(
  capacity: number,
  startsAt: Date,
  endsAt: Date,
  bookings: readonly { starts_at: string; ends_at: string }[],
): number {
  if (
    !Number.isInteger(capacity) ||
    capacity < 0 ||
    !Number.isFinite(startsAt.getTime()) ||
    !Number.isFinite(endsAt.getTime()) ||
    endsAt.getTime() <= startsAt.getTime()
  ) {
    return 0;
  }
  const overlapping = bookings.filter((booking) => {
    const bookingStartsAt = new Date(booking.starts_at).getTime();
    const bookingEndsAt = new Date(booking.ends_at).getTime();
    if (!Number.isFinite(bookingStartsAt) || !Number.isFinite(bookingEndsAt)) {
      return false;
    }
    return bookingStartsAt < endsAt.getTime() && bookingEndsAt > startsAt.getTime();
  }).length;
  return Math.max(0, capacity - overlapping);
}
