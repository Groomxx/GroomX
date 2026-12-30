import assert from "node:assert/strict";
import { scryptSync } from "node:crypto";
import { test } from "node:test";
import { hashPassword, passwordMatches, passwordProblem } from "./passwords.ts";
import { consumeRateLimit } from "./rateLimit.ts";
import { formatUnreadNotificationCount } from "../../frontend/shared/notificationUi.ts";

test("password verification remains compatible with existing scrypt hashes", async () => {
  const password = "GroomX-Test-Password-42!";
  const salt = "0123456789abcdef";
  const stored = `${salt}:${scryptSync(password, salt, 64).toString("hex")}`;

  assert.equal(await passwordMatches(password, stored), true);
  assert.equal(await passwordMatches("incorrect-password", stored), false);
  assert.equal(await passwordMatches(password, `${salt}:invalid`), false);
  assert.equal(await passwordMatches(password, await hashPassword(password)), true);
});

test("password policy rejects weak credentials and personal information", () => {
  assert.equal(passwordProblem("Strong!Pass42", ["alex@example.com", "alex"]), "");
  assert.equal(passwordProblem("short", []), "Password needs at least 8 characters.");
  assert.equal(
    passwordProblem("Alex!Pass42", ["alex@example.com", "alex"]),
    "Password must not include your name, email, or mobile number.",
  );
});

test("rate limits attempts per key until the window expires", () => {
  const key = `security-test-${Date.now()}-${Math.random()}`;

  assert.deepEqual(consumeRateLimit(key, 2, 60_000, 1_000), { allowed: true });
  assert.deepEqual(consumeRateLimit(key, 2, 60_000, 2_000), { allowed: true });
  assert.deepEqual(consumeRateLimit(key, 2, 60_000, 3_000), {
    allowed: false,
    retryAfterSeconds: 58,
  });
  assert.deepEqual(consumeRateLimit(key, 2, 60_000, 61_000), { allowed: true });
});

test("notification badges hide zero and cap counts at 99+", () => {
  assert.equal(formatUnreadNotificationCount(0), "");
  assert.equal(formatUnreadNotificationCount(1), "1");
  assert.equal(formatUnreadNotificationCount(99), "99");
  assert.equal(formatUnreadNotificationCount(100), "99+");
});
