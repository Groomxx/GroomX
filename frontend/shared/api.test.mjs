import assert from "node:assert/strict";
import { test } from "node:test";
import { apiErrorMessage, apiRequest, getUserFacingError } from "./api.ts";

test("API errors keep safe validation and booking-conflict messages", () => {
  assert.equal(
    apiErrorMessage(409, null, "This slot is no longer available. Select another time.", "Try again."),
    "This slot is no longer available. Select another time.",
  );
});

test("API errors replace infrastructure details with status-appropriate guidance", () => {
  assert.equal(
    apiErrorMessage(500, null, "relation users does not exist", "Could not load your account."),
    "We're having trouble connecting. Please try again.",
  );
  assert.equal(
    apiErrorMessage(404, null, "Route not found.", "Could not load shops."),
    "This GroomX feature is not available on the current server version. Please try again after the server update.",
  );
  assert.equal(
    apiErrorMessage(400, null, "Run backend/sql/users-login.sql, then retry.", "Could not log in."),
    "Could not log in.",
  );
});

test("password endpoint 404 explains that the server needs an update", async () => {
  const originalFetch = globalThis.fetch;
  const originalError = console.error;
  globalThis.fetch = async () => new Response(JSON.stringify({ error: "Route not found." }), { status: 404 });
  console.error = () => undefined;
  try {
    await assert.rejects(
      apiRequest("/auth/password", {}, {
        operation: "update password",
        fallback: "Could not update your password.",
      }),
      (error) => error.message === "Password updates are not available on the current GroomX server version. Please contact support.",
    );
  } finally {
    globalThis.fetch = originalFetch;
    console.error = originalError;
  }
});

test("partner approval and authentication errors remain understandable", () => {
  const pending = "Your GroomX Partner account is currently under review.";
  assert.equal(apiErrorMessage(403, "PARTNER_PENDING", pending, "Try again."), pending);
  assert.equal(getUserFacingError(new Error("Invalid login credentials"), "Could not log in."), "Email or password is incorrect.");
});

test("transport and technical exceptions are not exposed to users", () => {
  assert.equal(
    getUserFacingError(new TypeError("Network request failed"), "Could not load bookings."),
    "Check your internet connection and try again.",
  );
  assert.equal(
    getUserFacingError(new Error("Server does not exist"), "Could not load bookings."),
    "Could not load bookings.",
  );
});
