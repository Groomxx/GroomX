import assert from "node:assert/strict";
import { test } from "node:test";
import { getBookingPriceBreakdownFromRupees, getBookingPriceBreakdown } from "../../frontend/shared/bookingPricing.ts";

test("customer price uses a 30% markup on the original partner price", () => {
  const examples = [
    { original: 10, fee: 3, total: 13 },
    { original: 20, fee: 6, total: 26 },
    { original: 50, fee: 15, total: 65 },
    { original: 70, fee: 21, total: 91 },
    { original: 100, fee: 30, total: 130 },
    { original: 150, fee: 45, total: 195 },
    { original: 200, fee: 60, total: 260 },
    { original: 500, fee: 150, total: 650 },
  ];

  for (const example of examples) {
    const breakdown = getBookingPriceBreakdownFromRupees(example.original);
    assert.equal(breakdown.partnerPricePaise, example.original * 100);
    assert.equal(breakdown.platformFeePaise, example.fee * 100);
    assert.equal(breakdown.customerTotalPaise, example.total * 100);
  }
});

test("platform fee rounds half-up to the nearest paise", () => {
  assert.equal(getBookingPriceBreakdown(1).platformFeePaise, 0);
  assert.equal(getBookingPriceBreakdown(2).platformFeePaise, 1);
});

test("invalid rupee amounts are rejected", () => {
  assert.throws(() => getBookingPriceBreakdownFromRupees(-1), RangeError);
  assert.throws(() => getBookingPriceBreakdownFromRupees(10.5), RangeError);
});
