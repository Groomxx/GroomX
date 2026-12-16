import assert from "node:assert/strict";
import { test } from "node:test";
import {
  parseCustomerProfilePhotoPath,
  parsePartnerShopProfileUpdate,
  parseProfileNameUpdate,
} from "./profileInputs.ts";

test("profile name updates normalize names and allow an optional second name", () => {
  assert.deepEqual(
    parseProfileNameUpdate({ firstName: "  Alex ", secondName: "  ", lastName: " Kumar " }),
    { value: { firstName: "Alex", secondName: "", lastName: "Kumar" } },
  );
});

test("profile name updates reject protected or unsupported fields", () => {
  assert.deepEqual(
    parseProfileNameUpdate({ firstName: "Alex", lastName: "Kumar", isVerified: true }),
    { error: "Enter your first and last name." },
  );
  assert.deepEqual(
    parseProfileNameUpdate({ firstName: "A", lastName: "Kumar" }),
    { error: "Names must be between 2 and 80 characters." },
  );
});

test("shop profile updates normalize address fields and reject protected fields", () => {
  const openingHours = [
    "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday",
  ].map((day) => ({
    day,
    open: day !== "Sunday",
    opensAt: day === "Sunday" ? null : "09:00",
    closesAt: day === "Sunday" ? null : "18:00",
  }));
  const details = {
    name: " GroomX Studio ",
    description: " Modern grooming ",
    phone: " +91 98765 43210 ",
    address: " 12 Main Street ",
    area: " Central ",
    city: " Pune ",
    state: " Maharashtra ",
    postalCode: "411 001",
    openingHours,
  };
  assert.deepEqual(parsePartnerShopProfileUpdate(details), {
    value: {
      name: "GroomX Studio",
      description: "Modern grooming",
      phone: "9876543210",
      address: "12 Main Street",
      area: "Central",
      city: "Pune",
      state: "Maharashtra",
      postalCode: "411001",
      openingHours,
    },
  });
  assert.deepEqual(parsePartnerShopProfileUpdate({ ...details, verificationStatus: "verified" }), {
    error: "Check the shop details and try again.",
  });
});

test("customer photo paths are restricted to the signed-in customer's avatar folder", () => {
  assert.deepEqual(
    parseCustomerProfilePhotoPath("customer-id", "customer-customer-id/avatar-abc123.jpg"),
    { value: "customer-customer-id/avatar-abc123.jpg" },
  );
  assert.deepEqual(
    parseCustomerProfilePhotoPath("customer-id", "customer-other-id/avatar-abc123.jpg"),
    { error: "The selected profile photo is not valid." },
  );
});
