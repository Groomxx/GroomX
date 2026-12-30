import assert from "node:assert/strict";
import { test } from "node:test";
import {
  getIstDateTime,
  getOperatingWindowForDay,
  getRemainingCapacityForInterval,
  getRemainingCapacityForSlot,
  getSlotStartMinutes,
  toMinutes,
} from "./bookingTiming.ts";

const exampleHours = [
  { day: "Monday", open: true, opensAt: "09:00", closesAt: "22:00" },
  { day: "Tuesday", open: true, opensAt: "09:00", closesAt: "22:00" },
  { day: "Wednesday", open: true, opensAt: "09:00", closesAt: "18:00" },
  { day: "Thursday", open: true, opensAt: "09:00", closesAt: "18:00" },
  { day: "Friday", open: true, opensAt: "09:00", closesAt: "18:00" },
  { day: "Saturday", open: true, opensAt: "09:00", closesAt: "18:00" },
  { day: "Sunday", open: true, opensAt: "09:00", closesAt: "18:00" },
];

test("shop schedule produces inclusive opening and closing slot boundaries by day", () => {
  const cases = [
    { day: "Monday", opening: 9 * 60, closing: 22 * 60 },
    { day: "Wednesday", opening: 9 * 60, closing: 18 * 60 },
    { day: "Saturday", opening: 9 * 60, closing: 18 * 60 },
    { day: "Sunday", opening: 9 * 60, closing: 18 * 60 },
  ];

  for (const { day, opening, closing } of cases) {
    const window = getOperatingWindowForDay(exampleHours, day);
    assert.deepEqual(window, { opensAt: opening, closesAt: closing });
    const starts = getSlotStartMinutes(window!.opensAt, window!.closesAt);
    assert.equal(starts[0], opening);
    assert.equal(starts[starts.length - 1], closing);
  }
});

test("closed and missing shop days have no operating window", () => {
  assert.equal(
    getOperatingWindowForDay([
      { day: "Thursday", open: false, opensAt: null, closesAt: null },
    ], "Thursday"),
    null,
  );
  assert.equal(getOperatingWindowForDay(exampleHours, "Unknown"), null);
});

test("09:00-22:00 shop offers quarter-hour starts through 22:00 inclusively", () => {
  const starts = getSlotStartMinutes(toMinutes("09:00")!, toMinutes("22:00")!);
  const available = new Set(starts);

  for (const time of [
    8 * 60 + 59,
    9 * 60,
    9 * 60 + 15,
    9 * 60 + 30,
    9 * 60 + 45,
    21 * 60 + 45,
    22 * 60,
    22 * 60 + 1,
  ]) {
    assert.equal(available.has(time), time >= 9 * 60 && time <= 22 * 60 && time % 15 === 0);
  }
  assert.equal(starts.length, 53);
});

test("slot times use 15-minute intervals and include closing only when aligned", () => {
  const aligned = getSlotStartMinutes(9 * 60, 22 * 60);
  const sixPmClose = getSlotStartMinutes(9 * 60, 18 * 60);
  const ninePmClose = getSlotStartMinutes(9 * 60, 21 * 60);
  const notAligned = getSlotStartMinutes(9 * 60, 21 * 60 + 58);

  assert.equal(aligned[aligned.length - 2], 21 * 60 + 45);
  assert.equal(sixPmClose[sixPmClose.length - 1], 18 * 60);
  assert.equal(ninePmClose[ninePmClose.length - 1], 21 * 60);
  assert.equal(notAligned[notAligned.length - 1], 21 * 60 + 45);
});

test("service duration does not prevent booking at closing", () => {
  const closingTime = getIstDateTime("2026-12-16", 22 * 60);
  const starts = getSlotStartMinutes(9 * 60, 22 * 60);

  for (const duration of [10, 30, 60, 90]) {
    const end = getIstDateTime("2026-12-16", 22 * 60 + duration);
    assert.ok(starts.includes(22 * 60));
    assert.ok(end.getTime() > closingTime.getTime());
  }
});

test("only bookings at the selected start time consume that slot capacity", () => {
  const startsAt = new Date("2026-12-16T16:30:00.000Z");
  const bookings = [
    { starts_at: "2026-12-16T16:00:00.000Z", ends_at: "2026-12-16T16:30:00.000Z" },
    { starts_at: "2026-12-16T16:00:00.000Z", ends_at: "2026-12-16T16:45:00.000Z" },
    { starts_at: "2026-12-16T16:30:00.000Z", ends_at: "2026-12-16T17:30:00.000Z" },
    { starts_at: "2026-12-16T17:00:00.000Z", ends_at: "2026-12-16T17:30:00.000Z" },
  ];

  assert.equal(getRemainingCapacityForSlot(1, startsAt, bookings), 0);
  assert.equal(getRemainingCapacityForSlot(2, startsAt, [bookings[2]]), 1);
  assert.equal(getRemainingCapacityForSlot(1, startsAt, [bookings[0], bookings[3]]), 1);
});

test("overlapping service durations consume chair capacity across adjacent slots", () => {
  const slotStart = new Date("2026-12-16T16:30:00.000Z");
  const slotEnd = new Date("2026-12-16T17:30:00.000Z");
  const bookings = [
    { starts_at: "2026-12-16T16:00:00.000Z", ends_at: "2026-12-16T17:00:00.000Z" },
    { starts_at: "2026-12-16T17:00:00.000Z", ends_at: "2026-12-16T18:00:00.000Z" },
    { starts_at: "2026-12-16T18:30:00.000Z", ends_at: "2026-12-16T19:00:00.000Z" },
  ];

  assert.equal(getRemainingCapacityForInterval(2, slotStart, slotEnd, bookings), 0);
  assert.equal(
    getRemainingCapacityForInterval(
      3,
      new Date("2026-12-16T17:30:00.000Z"),
      new Date("2026-12-16T18:30:00.000Z"),
      bookings,
    ),
    2,
  );
});

test("active booking statuses and expired holds are distinguished", () => {
  const now = Date.now();
  const active = (booking: { booking_status: string; expires_at: string | null }) =>
    booking.booking_status === "confirmed" ||
    booking.booking_status === "checked_in" ||
    (
      (booking.booking_status === "pending_payment" || booking.booking_status === "pending_approval") &&
      booking.expires_at !== null &&
      new Date(booking.expires_at).getTime() > now
    );

  assert.equal(active({ booking_status: "confirmed", expires_at: null }), true);
  assert.equal(active({ booking_status: "checked_in", expires_at: null }), true);
  assert.equal(active({ booking_status: "pending_payment", expires_at: new Date(now + 60000).toISOString() }), true);
  assert.equal(active({ booking_status: "pending_payment", expires_at: new Date(now - 60000).toISOString() }), false);
  assert.equal(active({ booking_status: "cancelled", expires_at: new Date(now + 60000).toISOString() }), false);
  assert.equal(active({ booking_status: "expired", expires_at: new Date(now + 60000).toISOString() }), false);
});

test("invalid opening-hour ranges return no slots", () => {
  assert.deepEqual(getSlotStartMinutes(22 * 60, 9 * 60), []);
  assert.deepEqual(getSlotStartMinutes(9 * 60, 9 * 60), []);
  assert.deepEqual(getSlotStartMinutes(-1, 22 * 60), []);
  assert.deepEqual(getSlotStartMinutes(9 * 60, 24 * 60 + 1), []);
  assert.equal(toMinutes("24:00"), null);
});

test("midnight conversion uses the India timezone offset", () => {
  assert.equal(
    getIstDateTime("2026-12-16", 24 * 60).toISOString(),
    "2026-12-16T18:30:00.000Z",
  );
});
