import assert from "node:assert/strict";
import { test } from "node:test";
import { normalizeAdminSearchQuery } from "./adminSearch.ts";

test("admin search normalizes whitespace and rejects invalid queries", () => {
  assert.equal(normalizeAdminSearchQuery("  Arun   Kumar "), "Arun Kumar");
  assert.equal(normalizeAdminSearchQuery("   "), null);
  assert.equal(normalizeAdminSearchQuery("x".repeat(101)), null);
  assert.equal(normalizeAdminSearchQuery(null), null);
});
