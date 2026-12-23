import assert from "node:assert/strict";
import { test } from "node:test";
import { parseReviewInput } from "./reviewInputs.ts";

test("shop review input accepts 1 through 5 stars with optional text", () => {
  for (let rating = 1; rating <= 5; rating += 1) {
    assert.deepEqual(parseReviewInput({
      shopId: "11111111-1111-4111-8111-111111111111",
      rating,
      reviewText: "",
    }), {
      shopId: "11111111-1111-4111-8111-111111111111",
      rating,
      reviewText: "",
    });
  }
});

test("shop review input rejects invalid rating and malformed shop IDs", () => {
  assert.deepEqual(parseReviewInput({
    shopId: "11111111-1111-4111-8111-111111111111",
    rating: 0,
  }), { error: "Choose a rating from 1 to 5 stars." });
  assert.deepEqual(parseReviewInput({
    shopId: "not-a-shop",
    rating: 5,
  }), { error: "Choose a valid shop." });
});
