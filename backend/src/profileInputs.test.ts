import assert from "node:assert/strict";
import { test } from "node:test";
import {
  isPartnerShopProfileUpdateBody,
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

test("shop profile updates persist closed days with null times and normalize stale closed values", () => {
  const openingHours = [
    "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday",
  ].map((day) => ({
    day,
    open: day !== "Sunday",
    opensAt: day === "Sunday" ? "09:00" : "09:00",
    closesAt: day === "Sunday" ? "18:00" : "18:00",
  }));
  const result = parsePartnerShopProfileUpdate({
    name: "GroomX Studio",
    description: "Modern grooming",
    phone: "9876543210",
    address: "12 Main Street",
    area: "Central",
    city: "Pune",
    state: "Maharashtra",
    postalCode: "411001",
    openingHours,
  });

  assert.deepEqual(result, {
    value: {
      name: "GroomX Studio",
      description: "Modern grooming",
      phone: "9876543210",
      address: "12 Main Street",
      area: "Central",
      city: "Pune",
      state: "Maharashtra",
      postalCode: "411001",
      openingHours: openingHours.map((hours) => hours.open
        ? hours
        : { day: hours.day, open: false, opensAt: null, closesAt: null }),
    },
  });
});

test("shop profile updates accept the browser PATCH payload and report exact invalid open hours", () => {
  const openingHours = [
    "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday",
  ].map((day) => ({
    day,
    open: day === "Saturday",
    opensAt: day === "Saturday" ? "09:00" : null,
    closesAt: day === "Saturday" ? "18:00" : null,
  }));
  const details = {
    name: "Shop 1",
    description: "Description",
    phone: "9875487598",
    address: "Street 1",
    area: "Area",
    city: "Jaipur",
    state: "Rajasthan",
    postalCode: "547841",
    openingHours,
  };

  assert.equal(isPartnerShopProfileUpdateBody(details), true);

  assert.deepEqual(parsePartnerShopProfileUpdate(details), {
    value: {
      name: "Shop 1",
      description: "Description",
      phone: "9875487598",
      address: "Street 1",
      area: "Area",
      city: "Jaipur",
      state: "Rajasthan",
      postalCode: "547841",
      openingHours,
    },
  });

  const invalid = {
    ...details,
    openingHours: openingHours.map((hours) => hours.day === "Saturday"
      ? { ...hours, closesAt: "08:00" }
      : hours),
  };
  assert.deepEqual(parsePartnerShopProfileUpdate(invalid), {
    error: "Enter a closing time later than the opening time for Saturday.",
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
