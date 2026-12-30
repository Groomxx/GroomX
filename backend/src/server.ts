import { createServer, type IncomingMessage, type ServerResponse } from "node:http";
import { createSessionToken, readSessionToken } from "./authToken.ts";
import {
  approvePartnerAccount,
  approveShopApplication,
  getAdminDashboardSummary,
  listAdminBusinesses,
  listAdminCustomers,
  listAdminPartners,
  listPendingPartnerApplications,
  listPendingShopApplications,
  globalAdminSearch,
  normalizeAdminSearchQuery,
  rejectShopApplication,
} from "./admin.ts";
import { getPartnerAnalytics, type AnalyticsPreset } from "./analytics.ts";
import {
  BookingError,
  cancelCustomerBooking,
  checkInPartnerBooking,
  createBooking,
  getAvailability,
  isBookingRequest,
  isPartnerBookingUpdate,
  listCustomerBookings,
  listPartnerBookings,
  listPartnerVisitHistory,
  markPartnerBookingNoShow,
  markPartnerBookingPaid,
  processExpiredBookingApprovals,
  processRazorpayWebhook,
  respondToPartnerBooking,
  type PartnerVisitStatus,
  updatePartnerBooking,
} from "./bookings.ts";
import {
  findAdmin,
  findCustomer,
  findPartner,
  restoreAppSession,
  getCustomerAccountProfile,
  getCustomerProfilePhotoSignedUrl,
  getPartnerAccountProfile,
  updateCustomerAccountProfile,
  updateAccountPasswordFromAuthSession,
  updateCustomerProfilePhotoPath,
  AccountPasswordUpdateError,
  updatePartnerAccountProfile,
  type LoginBody,
} from "./login.ts";
import {
  registerGoogleProfile,
  resolveGoogleAccount,
  submitGooglePartnerShop,
} from "./googleAuth.ts";
import {
  createShopApplication,
  deleteIncompletePartnerShop,
  listOwnerShops,
  listVerifiedShops,
  removeUnattachedPartnerShopPhotos,
  savePartnerShopPhotos,
  updatePartnerShopProfile,
  type ShopApplicationService,
  type ShopApplicationOpeningHour,
  type ShopApplicationBody,
} from "./partner.ts";
import {
  parseCustomerProfilePhotoPath,
  parsePartnerShopProfileUpdate,
  parseProfileNameUpdate,
  isPartnerShopProfileUpdateBody,
  type PartnerShopProfileUpdate,
  type ProfileNameUpdate,
} from "./profileInputs.ts";
import { createPartnerUser, createUser, type SignupBody } from "./signup.ts";
import { PARTNER_PENDING_MESSAGE } from "./identity.ts";
import { supabase } from "./supabase.ts";
import {
  listRecipientNotifications,
  markRecipientNotificationsRead,
  markAllRecipientNotificationsRead,
  archiveRecipientNotification,
  registerPushToken,
  deactivatePushToken,
} from "./notifications.ts";
import { consumeRateLimit } from "./rateLimit.ts";
import {
  deleteShopReview,
  getShopReviews,
  parseReviewInput,
  upsertShopReview,
} from "./reviews.ts";

const port = Number(process.env.PORT ?? 3000);
const maxBodyBytes = 1024 * 1024;
const startedAt = Date.now();

class PayloadTooLargeError extends Error {}

function allowAuthAttempt(
  req: IncomingMessage,
  res: ServerResponse,
  scope: string,
  maxAttempts: number,
): boolean {
  const forwarded = req.headers["x-forwarded-for"];
  const forwardedChain = (Array.isArray(forwarded) ? forwarded.join(",") : forwarded ?? "")
    .split(",")
    .map((address) => address.trim())
    .filter(Boolean);
  const clientAddress = forwardedChain[forwardedChain.length - 1] ?? req.socket.remoteAddress ?? "unknown";
  const result = consumeRateLimit(`${scope}:${clientAddress}`, maxAttempts, 60_000);
  if (result.allowed) {
    return true;
  }

  send(
    res,
    429,
    { error: "Too many authentication attempts. Please wait before trying again." },
    { "retry-after": String(result.retryAfterSeconds) },
  );
  return false;
}

function send(
  res: ServerResponse,
  status: number,
  body: unknown,
  extraHeaders: Record<string, string> = {},
): void {
  res.writeHead(status, {
    "content-type": "application/json",
    "access-control-allow-origin": "*",
    "access-control-allow-headers": "content-type, authorization, x-razorpay-signature",
    "access-control-allow-methods": "GET, POST, PATCH, DELETE, OPTIONS",
    ...extraHeaders,
  });
  res.end(JSON.stringify(body));
}

async function readRawBody(req: IncomingMessage): Promise<Buffer> {
  const chunks: Buffer[] = [];
  let size = 0;
  for await (const chunk of req) {
    const buffer = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
    size += buffer.length;
    if (size > maxBodyBytes) {
      throw new PayloadTooLargeError();
    }
    chunks.push(buffer);
  }
  return Buffer.concat(chunks);
}

async function readJson(req: IncomingMessage): Promise<unknown> {
  return JSON.parse((await readRawBody(req)).toString("utf8"));
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function hasOnlyStringFields(value: unknown, fields: string[]): boolean {
  return isRecord(value) && fields.every((field) => value[field] === undefined || typeof value[field] === "string");
}

function isSignupBody(value: unknown): value is SignupBody {
  return hasOnlyStringFields(value, ["firstName", "secondName", "lastName", "phone", "email", "password"]);
}

function isProfileNameUpdateBody(value: unknown): value is ProfileNameUpdate {
  return isRecord(value) &&
    Object.keys(value).every((field) => ["firstName", "secondName", "lastName"].includes(field)) &&
    typeof value.firstName === "string" &&
    typeof value.secondName === "string" &&
    typeof value.lastName === "string";
}

function isCustomerProfilePhotoBody(value: unknown): value is { photoPath: string } {
  return isRecord(value) &&
    Object.keys(value).length === 1 &&
    typeof value.photoPath === "string";
}

function isAccountPasswordUpdateBody(value: unknown): value is { password: string } {
  return isRecord(value) &&
    Object.keys(value).length === 1 &&
    typeof value.password === "string";
}

function isLoginBody(value: unknown): value is LoginBody {
  return hasOnlyStringFields(value, ["email", "phone", "password"]);
}

function isShopApplicationBody(value: unknown): value is ShopApplicationBody {
  if (
    !isRecord(value) ||
    value.termsAccepted !== true ||
    typeof value.termsVersion !== "string" ||
    !value.termsVersion.trim() ||
    !hasOnlyStringFields(value, [
    "submissionKey",
    "name",
    "description",
    "phone",
    "address",
    "area",
    "city",
    "state",
    "postalCode",
    "category",
    "priceFrom",
    "bookingCapacity",
    "latitude",
    "longitude",
    "termsVersion",
  ])
  ) {
    return false;
  }

  return Array.isArray(value.services) &&
    value.services.every(isShopApplicationService) &&
    Array.isArray(value.openingHours) &&
    value.openingHours.every(isShopApplicationOpeningHour);
}

function isGoogleShopApplicationRequest(
  value: unknown,
): value is { accessToken: string; application: ShopApplicationBody } {
  return isRecord(value) &&
    typeof value.accessToken === "string" &&
    value.accessToken.length > 0 &&
    isShopApplicationBody(value.application);
}

function isShopApplicationService(value: unknown): value is ShopApplicationService {
  if (!isRecord(value) || !hasOnlyStringFields(value, ["name", "minutes", "price"])) {
    return false;
  }

  return Array.isArray(value.audiences) &&
    value.audiences.every((audience) =>
      audience === "men" || audience === "women" || audience === "children",
    );
}

function isShopApplicationOpeningHour(value: unknown): value is ShopApplicationOpeningHour {
  return isRecord(value) &&
    hasOnlyStringFields(value, ["day", "opensAt", "closesAt"]) &&
    typeof value.open === "boolean";
}

async function readBody<T>(
  req: IncomingMessage,
  res: ServerResponse,
  isValid: (value: unknown) => value is T,
): Promise<T | null> {
  const contentType = req.headers["content-type"]?.split(";")[0]?.trim().toLowerCase();
  if (contentType !== "application/json") {
    send(res, 415, { error: "Send the form as JSON." });
    return null;
  }

  try {
    const value = await readJson(req);
    if (!isValid(value)) {
      send(res, 400, { error: "The form contains invalid fields." });
      return null;
    }
    return value;
  } catch (error) {
    if (error instanceof PayloadTooLargeError) {
      send(res, 413, { error: "The form is too large." });
      return null;
    }
    if (error instanceof SyntaxError) {
      send(res, 400, { error: "The form could not be read as JSON." });
      return null;
    }
    console.error("Request body could not be read:", error);
    send(res, 400, { error: "The form could not be read." });
    return null;
  }
}

async function handleSignup(req: IncomingMessage, res: ServerResponse): Promise<void> {
  if (!allowAuthAttempt(req, res, "customer-signup", 10)) {
    return;
  }
  const body = await readBody(req, res, isSignupBody);
  if (!body) {
    return;
  }

  try {
    const result = await createUser(body);
    if (result.problem || !result.accountId) {
      const message = result.problem ?? "Could not create the customer account.";
      send(res, message.includes("already") || message.includes("associated") ? 409 : 400, { error: message });
      return;
    }
    send(res, 201, {
      emailVerificationRequired: result.emailVerificationRequired === true,
      email: result.email ?? body.email?.trim().toLowerCase() ?? "",
    });
  } catch (error) {
    console.error("Signup request failed:", error);
    send(res, 500, { error: "Could not save the account. Please try again." });
  }
}

async function handleLogin(req: IncomingMessage, res: ServerResponse): Promise<void> {
  if (!allowAuthAttempt(req, res, "customer-login", 5)) {
    return;
  }
  const body = await readBody(req, res, isLoginBody);
  if (!body) {
    return;
  }

  try {
    const result = await findCustomer(body);
    if ("error" in result) {
      send(res, 400, { error: result.error });
      return;
    }
    send(res, 200, result);
  } catch (error) {
    console.error("Login request failed:", error);
    send(res, 500, { error: "Could not log in. Please try again." });
  }
}

async function handleAppSessionRestore(req: IncomingMessage, res: ServerResponse): Promise<void> {
  if (!allowAuthAttempt(req, res, "session-restore", 30)) {
    return;
  }
  const body = await readBody(
    req,
    res,
    (value): value is { role: "customer" | "partner" } =>
      isRecord(value) && (value.role === "customer" || value.role === "partner"),
  );
  if (!body) {
    return;
  }
  const authorization = req.headers.authorization ?? "";
  const accessToken = authorization.startsWith("Bearer ") ? authorization.slice(7) : "";
  if (!accessToken) {
    send(res, 401, { error: "Your secure sign-in session is unavailable." });
    return;
  }

  try {
    const restored = await restoreAppSession(accessToken, body.role);
    if (!restored) {
      send(res, 401, { error: "Your sign-in session has expired. Please log in again." });
      return;
    }
    send(res, 200, restored);
  } catch (error) {
    console.error("App session restoration failed:", error);
    send(res, 503, { error: "Could not restore your sign-in. Please try again." });
  }
}

async function handleGoogleResolve(req: IncomingMessage, res: ServerResponse): Promise<void> {
  const body = await readBody(req, res, (value): value is { accessToken: string; intendedRole?: "partner" } =>
    isRecord(value) &&
    typeof value.accessToken === "string" &&
    value.accessToken.length > 0 &&
    (value.intendedRole === undefined || value.intendedRole === "partner"),
  );
  if (!body) {
    return;
  }
  try {
    send(res, 200, await resolveGoogleAccount(body.accessToken, body.intendedRole));
  } catch (error) {
    send(res, 403, {
      error: error instanceof Error ? error.message : "Google authentication could not be verified.",
    });
  }
}

async function handleGoogleRegister(req: IncomingMessage, res: ServerResponse): Promise<void> {
  const body = await readBody(
    req,
    res,
    (value): value is {
      accessToken: string;
      role: "customer";
      firstName: string;
      secondName?: string;
      lastName: string;
      phone: string;
    } =>
      isRecord(value) &&
      typeof value.accessToken === "string" &&
      value.accessToken.length > 0 &&
      value.role === "customer" &&
      typeof value.firstName === "string" &&
      (value.secondName === undefined || typeof value.secondName === "string") &&
      typeof value.lastName === "string" &&
      typeof value.phone === "string",
  );
  if (!body) {
    return;
  }
  try {
    const result = await registerGoogleProfile(body.accessToken, body);
    send(res, 201, result);
  } catch (error) {
    const message = error instanceof Error ? error.message : "Could not save your GroomX profile.";
    const status = message.includes("already") ? 409 : 400;
    send(res, status, { error: message });
  }
}

async function handleGooglePartnerShopSubmission(
  req: IncomingMessage,
  res: ServerResponse,
): Promise<void> {
  const body = await readBody(req, res, isGoogleShopApplicationRequest);
  if (!body) return;

  try {
    const result = await submitGooglePartnerShop(body.accessToken, body.application);
    send(res, 201, result);
  } catch (error) {
    const message = error instanceof Error ? error.message : "Could not submit the Partner shop application.";
    const status = message.includes("already") || message.includes("linked") ? 409 : 400;
    send(res, status, { error: message });
  }
}

async function handlePartnerSignup(req: IncomingMessage, res: ServerResponse): Promise<void> {
  if (!allowAuthAttempt(req, res, "partner-signup", 10)) {
    return;
  }
  const body = await readBody(req, res, isSignupBody);
  if (!body) {
    return;
  }

  try {
    const result = await createPartnerUser(body);
    if (result.problem || !result.accountId) {
      const message = result.problem ?? "Could not create the partner account.";
      send(res, message.includes("already") || message.includes("associated") ? 409 : 400, { error: message });
      return;
    }

    send(res, 201, {
      emailVerificationRequired: result.emailVerificationRequired === true,
      email: result.email ?? body.email?.trim().toLowerCase() ?? "",
    });
  } catch (error) {
    console.error("Partner signup request failed:", error);
    send(res, 500, { error: "Could not create the partner account. Please try again." });
  }
}

async function handlePartnerLogin(req: IncomingMessage, res: ServerResponse): Promise<void> {
  if (!allowAuthAttempt(req, res, "partner-login", 5)) {
    return;
  }
  const body = await readBody(req, res, isLoginBody);
  if (!body) {
    return;
  }

  try {
    const result = await findPartner(body);
    if ("error" in result) {
      send(res, result.error === PARTNER_PENDING_MESSAGE ? 403 : 400, {
        error: result.error,
        ...(result.error === PARTNER_PENDING_MESSAGE ? { code: "PARTNER_PENDING" } : {}),
      });
      return;
    }
    send(res, 200, result);
  } catch (error) {
    console.error("Partner login request failed:", error);
    send(res, 500, { error: "Could not log in. Please try again." });
  }
}

async function handleAdminLogin(req: IncomingMessage, res: ServerResponse): Promise<void> {
  if (!allowAuthAttempt(req, res, "admin-login", 5)) {
    return;
  }
  const body = await readBody(req, res, isLoginBody);
  if (!body) {
    return;
  }

  try {
    const result = await findAdmin(body);
    if ("error" in result) {
      send(res, 401, { error: result.error });
      return;
    }
    send(res, 200, result);
  } catch (error) {
    console.error("Admin login request failed:", error);
    send(res, 500, { error: "Could not log in. Please try again." });
  }
}

async function partnerSession(
  req: IncomingMessage,
  res: ServerResponse,
  allowUnverifiedOnboarding = false,
) {
  const authorization = req.headers.authorization ?? "";
  const token = authorization.startsWith("Bearer ") ? authorization.slice(7) : "";
  const session = token ? readSessionToken(token) : null;
  if (!session || session.role !== "shop_owner") {
    send(res, 401, { error: "Log in with a partner account to continue." });
    return null;
  }

  let isVerified: boolean;
  try {
    const account = await getPartnerAccountProfile(session.userId);
    isVerified = account.isVerified;
    if (!account.isVerified && !allowUnverifiedOnboarding) {
      send(res, 403, { error: PARTNER_PENDING_MESSAGE, code: "PARTNER_PENDING" });
      return null;
    }
  } catch (error) {
    console.error("Partner session could not be verified:", error);
    send(res, 503, { error: "Could not verify your Partner account. Please try again." });
    return null;
  }

  return { ...session, isVerified };
}

function adminSession(req: IncomingMessage, res: ServerResponse) {
  const authorization = req.headers.authorization ?? "";
  const token = authorization.startsWith("Bearer ") ? authorization.slice(7) : "";
  const session = token ? readSessionToken(token) : null;
  if (!session || session.role !== "admin") {
    send(res, 401, { error: "Log in with an admin account to continue." });
    return null;
  }
  return session;
}

function customerSession(req: IncomingMessage, res: ServerResponse) {
  const authorization = req.headers.authorization ?? "";
  const token = authorization.startsWith("Bearer ") ? authorization.slice(7) : "";
  const session = token ? readSessionToken(token) : null;
  if (!session || session.role !== "customer") {
    send(res, 401, { error: "Log in with a customer account to continue." });
    return null;
  }
  return session;
}

async function handleCustomerAccount(req: IncomingMessage, res: ServerResponse): Promise<void> {
  const session = customerSession(req, res);
  if (!session) {
    return;
  }
  if (req.method === "GET") {
    try {
      send(res, 200, { account: await getCustomerAccountProfile(session.userId) });
    } catch (error) {
      console.error("Customer account details could not be loaded:", error);
      send(res, 500, { error: "Could not load customer account details. Please try again." });
    }
    return;
  }
  if (req.method === "PATCH") {
    const body = await readBody(req, res, isProfileNameUpdateBody);
    if (!body) return;
    const parsed = parseProfileNameUpdate(body);
    if ("error" in parsed) {
      send(res, 400, { error: parsed.error });
      return;
    }
    try {
      send(res, 200, {
        account: await updateCustomerAccountProfile(session.userId, parsed.value),
      });
    } catch (error) {
      console.error("Customer profile could not be updated:", error);
      send(res, 500, { error: "Could not save your profile. Please try again." });
    }
    return;
  }
  send(res, 405, { error: "Use GET or PATCH for this endpoint." }, { allow: "GET, PATCH, OPTIONS" });
}

async function handleCustomerProfilePhoto(req: IncomingMessage, res: ServerResponse): Promise<void> {
  const session = customerSession(req, res);
  if (!session) return;
  if (req.method !== "PATCH") {
    send(res, 405, { error: "Use PATCH to update your profile photo." }, { allow: "PATCH, OPTIONS" });
    return;
  }
  const body = await readBody(req, res, isCustomerProfilePhotoBody);
  if (!body) return;
  const parsed = parseCustomerProfilePhotoPath(session.userId, body.photoPath);
  if ("error" in parsed) {
    send(res, 400, { error: parsed.error });
    return;
  }
  try {
    const account = await updateCustomerProfilePhotoPath(session.userId, parsed.value);
    send(res, 200, { account });
  } catch (error) {
    console.error("Customer profile photo could not be updated:", error);
    send(res, 500, { error: "Could not save your profile photo. Please try again." });
  }
}

async function handleCustomerProfilePhotoUrl(req: IncomingMessage, res: ServerResponse): Promise<void> {
  const session = customerSession(req, res);
  if (!session) return;
  if (req.method !== "GET") {
    send(res, 405, { error: "Use GET for this endpoint." }, { allow: "GET, OPTIONS" });
    return;
  }
  try {
    const photoUrl = await getCustomerProfilePhotoSignedUrl(session.userId);
    send(res, 200, { photoUrl }, { "cache-control": "private, no-store" });
  } catch (error) {
    console.error("Customer profile photo URL could not be created:", {
      errorName: error instanceof Error ? error.name : "unknown",
    });
    send(res, 500, { error: "Could not load your profile photo. Please try again." });
  }
}

async function handleAccountPassword(req: IncomingMessage, res: ServerResponse): Promise<void> {
  if (req.method !== "PATCH") {
    send(res, 405, { error: "Use PATCH to update your password." }, { allow: "PATCH, OPTIONS" });
    return;
  }
  if (!allowAuthAttempt(req, res, "account-password-update", 5)) return;
  const body = await readBody(req, res, isAccountPasswordUpdateBody);
  if (!body) return;
  const authorization = req.headers.authorization ?? "";
  const accessToken = authorization.startsWith("Bearer ") ? authorization.slice(7) : "";
  if (!accessToken) {
    send(res, 401, { error: "Sign in again before updating your password." });
    return;
  }
  try {
    await updateAccountPasswordFromAuthSession(accessToken, body.password);
    send(res, 200, { ok: true });
  } catch (error) {
    if (error instanceof AccountPasswordUpdateError) {
      send(res, error.statusCode, { error: error.message });
      return;
    }
    console.error("Account password could not be updated:", error);
    send(res, 500, { error: "Could not update your password. Please try again." });
  }
}

async function handleCustomerNotifications(req: IncomingMessage, res: ServerResponse): Promise<void> {
  const session = customerSession(req, res);
  if (!session) return;
  if (req.method === "GET") {
    try {
      send(res, 200, { notifications: await listRecipientNotifications(session.userId, "customer") });
    } catch (error) {
      send(res, 500, { error: error instanceof Error ? error.message : "Could not load notifications." });
    }
    return;
  }
  if (req.method === "DELETE") {
    const body = await readBody(req, res, (value): value is { notificationId: string } =>
      isRecord(value) &&
      Object.keys(value).length === 1 &&
      typeof value.notificationId === "string",
    );
    if (!body) return;
    try {
      await archiveRecipientNotification(session.userId, "customer", body.notificationId);
      send(res, 200, { ok: true });
    } catch (error) {
      send(res, 400, { error: error instanceof Error ? error.message : "Could not delete the notification." });
    }
    return;
  }
  if (req.method !== "PATCH") {
    send(res, 405, { error: "Use GET, PATCH or DELETE for notifications." }, { allow: "GET, PATCH, DELETE, OPTIONS" });
    return;
  }
  const body = await readBody(req, res, (value): value is { notificationIds?: string[]; markAll?: true } =>
    isRecord(value) &&
    ((Object.keys(value).length === 1 && Array.isArray(value.notificationIds) &&
      value.notificationIds.every((id) => typeof id === "string")) ||
      (Object.keys(value).length === 1 && value.markAll === true)),
  );
  if (!body) return;
  try {
    if (body.markAll) {
      await markAllRecipientNotificationsRead(session.userId, "customer");
    } else if (body.notificationIds) {
      await markRecipientNotificationsRead(session.userId, "customer", body.notificationIds);
    }
    send(res, 200, { ok: true });
  } catch (error) {
    send(res, 500, { error: error instanceof Error ? error.message : "Could not update notifications." });
  }
}

async function handlePartnerNotifications(req: IncomingMessage, res: ServerResponse): Promise<void> {
  const session = await partnerSession(req, res);
  if (!session) return;
  if (req.method === "GET") {
    try {
      send(res, 200, { notifications: await listRecipientNotifications(session.userId, "partner") });
    } catch (error) {
      send(res, 500, { error: error instanceof Error ? error.message : "Could not load notifications." });
    }
    return;
  }
  if (req.method === "DELETE") {
    const body = await readBody(req, res, (value): value is { notificationId: string } =>
      isRecord(value) &&
      Object.keys(value).length === 1 &&
      typeof value.notificationId === "string",
    );
    if (!body) return;
    try {
      await archiveRecipientNotification(session.userId, "partner", body.notificationId);
      send(res, 200, { ok: true });
    } catch (error) {
      send(res, 400, { error: error instanceof Error ? error.message : "Could not delete the notification." });
    }
    return;
  }
  if (req.method !== "PATCH") {
    send(res, 405, { error: "Use GET, PATCH or DELETE for notifications." }, { allow: "GET, PATCH, DELETE, OPTIONS" });
    return;
  }
  const body = await readBody(req, res, (value): value is { notificationIds?: string[]; markAll?: true } =>
    isRecord(value) &&
    ((Object.keys(value).length === 1 && Array.isArray(value.notificationIds) &&
      value.notificationIds.every((id) => typeof id === "string")) ||
      (Object.keys(value).length === 1 && value.markAll === true)),
  );
  if (!body) return;
  try {
    if (body.markAll) {
      await markAllRecipientNotificationsRead(session.userId, "partner");
    } else if (body.notificationIds) {
      await markRecipientNotificationsRead(session.userId, "partner", body.notificationIds);
    }
    send(res, 200, { ok: true });
  } catch (error) {
    send(res, 500, { error: error instanceof Error ? error.message : "Could not update notifications." });
  }
}

async function handlePushToken(req: IncomingMessage, res: ServerResponse): Promise<void> {
  if (req.method !== "POST" && req.method !== "DELETE") {
    send(res, 405, { error: "Use POST or DELETE for this device." }, { allow: "POST, DELETE, OPTIONS" });
    return;
  }
  const body = await readBody(req, res, (value): value is {
    expoPushToken: string;
    role: "customer" | "partner";
    deviceId?: string;
  } =>
    isRecord(value) &&
    typeof value.expoPushToken === "string" &&
    (value.role === "customer" || value.role === "partner") &&
    (value.deviceId === undefined || typeof value.deviceId === "string"),
  );
  if (!body) return;
  const authorization = req.headers.authorization ?? "";
  const accessToken = authorization.startsWith("Bearer ") ? authorization.slice(7) : "";
  if (!accessToken) {
    send(res, 401, { error: "Sign in again before registering notifications." });
    return;
  }
  const { data, error } = await supabase.auth.getUser(accessToken);
  if (error || !data.user) {
    send(res, 401, { error: "Your notification sign-in session is invalid." });
    return;
  }
  try {
    if (req.method === "DELETE") {
      await deactivatePushToken(data.user.id, body.role, body.expoPushToken);
      send(res, 200, { ok: true });
    } else {
      await registerPushToken({
        authUserId: data.user.id,
        role: body.role,
        expoPushToken: body.expoPushToken,
        deviceId: body.deviceId,
      });
      send(res, 200, { ok: true });
    }
  } catch (error) {
    send(res, 400, { error: error instanceof Error ? error.message : "Could not register this device." });
  }
}

function sendBookingError(res: ServerResponse, error: unknown, fallback: string): void {
  if (error instanceof BookingError) {
    send(res, error.statusCode, { error: error.message });
    return;
  }
  console.error(fallback, error);
  send(res, 500, { error: fallback });
}

async function handleAvailability(url: URL, res: ServerResponse): Promise<void> {
  const shopId = url.searchParams.get("shopId") ?? "";
  const date = url.searchParams.get("date") ?? "";
  const serviceIdsValue = url.searchParams.get("serviceIds") ?? "";
  const serviceIds = serviceIdsValue.split(",").filter(Boolean);
  if (!shopId || !date || serviceIds.length === 0) {
    send(res, 400, { error: "Choose a shop, date, and at least one service." });
    return;
  }
  try {
    send(res, 200, await getAvailability(shopId, date, serviceIds));
  } catch (error) {
    sendBookingError(res, error, "Could not load appointment availability.");
  }
}

async function handleCustomerBookings(req: IncomingMessage, res: ServerResponse): Promise<void> {
  const session = customerSession(req, res);
  if (!session) {
    return;
  }
  if (req.method === "GET") {
    try {
      send(res, 200, { bookings: await listCustomerBookings(session.userId) });
    } catch (error) {
      sendBookingError(res, error, "Could not load your bookings.");
    }
    return;
  }
  if (req.method !== "POST") {
    send(res, 405, { error: "Use GET or POST for this endpoint." }, { allow: "GET, POST, OPTIONS" });
    return;
  }
  const body = await readBody(req, res, isBookingRequest);
  if (!body) {
    return;
  }
  try {
    send(res, 201, { booking: await createBooking(session.userId, body) });
  } catch (error) {
    sendBookingError(res, error, "Could not create this booking.");
  }
}

async function handleCustomerBookingCancel(req: IncomingMessage, res: ServerResponse, bookingId: string): Promise<void> {
  const session = customerSession(req, res);
  if (!session) return;
  if (req.method !== "PATCH") {
    send(res, 405, { error: "Use PATCH to cancel this booking." }, { allow: "PATCH, OPTIONS" });
    return;
  }
  try {
    await cancelCustomerBooking(session.userId, bookingId);
    send(res, 200, { ok: true });
  } catch (error) {
    sendBookingError(res, error, "Could not cancel this booking.");
  }
}

async function handlePartnerAnalytics(req: IncomingMessage, res: ServerResponse, url: URL): Promise<void> {
  const session = await partnerSession(req, res);
  if (!session) return;
  if (req.method !== "GET") {
    send(res, 405, { error: "Use GET to view business analytics." }, { allow: "GET, OPTIONS" });
    return;
  }
  const preset = url.searchParams.get("preset") ?? "30";
  const validPresets = ["today", "yesterday", "7", "30", "this_month", "last_month", "this_year", "custom"];
  if (!validPresets.includes(preset)) {
    send(res, 400, { error: "Choose a valid analytics date range." });
    return;
  }
  try {
    send(res, 200, await getPartnerAnalytics(session.userId, {
      shopId: url.searchParams.get("shopId") || undefined,
      preset: preset as AnalyticsPreset,
      dateFrom: url.searchParams.get("dateFrom") || undefined,
      dateTo: url.searchParams.get("dateTo") || undefined,
    }));
  } catch (error) {
    if (error instanceof BookingError) {
      send(res, error.statusCode, { error: error.message });
      return;
    }
    console.error("Partner analytics could not be loaded:", error);
    send(res, 500, { error: "Could not load business analytics." });
  }
}

async function handlePartnerVisitHistory(req: IncomingMessage, res: ServerResponse, url: URL): Promise<void> {
  const session = await partnerSession(req, res);
  if (!session) return;
  if (req.method !== "GET") {
    send(res, 405, { error: "Use GET to view appointment history." }, { allow: "GET, OPTIONS" });
    return;
  }
  const status = url.searchParams.get("status") ?? "all";
  const validStatuses = ["all", "pending", "checked_in", "completed_on_time", "completed_late", "no_show", "cancelled"];
  if (!validStatuses.includes(status)) {
    send(res, 400, { error: "Choose a valid appointment status." });
    return;
  }
  try {
    send(res, 200, await listPartnerVisitHistory(session.userId, {
      shopId: url.searchParams.get("shopId") || undefined,
      search: url.searchParams.get("search") || undefined,
      status: status as PartnerVisitStatus | "all",
      dateFrom: url.searchParams.get("dateFrom") || undefined,
      dateTo: url.searchParams.get("dateTo") || undefined,
      page: Number(url.searchParams.get("page") ?? 1),
      pageSize: Number(url.searchParams.get("pageSize") ?? 25),
    }));
  } catch (error) {
    sendBookingError(res, error, "Could not load customer visit history.");
  }
}

async function handlePartnerBookings(
  req: IncomingMessage,
  res: ServerResponse,
  url: URL,
  bookingId?: string,
): Promise<void> {
  const session = await partnerSession(req, res);
  if (!session) {
    return;
  }
  if (!bookingId && req.method === "GET") {
    const shopId = url.searchParams.get("shopId") ?? "";
    if (!shopId) {
      send(res, 400, { error: "Choose a shop to view its bookings." });
      return;
    }
    try {
      send(res, 200, { bookings: await listPartnerBookings(session.userId, shopId) });
    } catch (error) {
      sendBookingError(res, error, "Could not load shop bookings.");
    }
    return;
  }
  if (!bookingId || req.method !== "PATCH") {
    send(res, 405, { error: "Use GET for the shop schedule or PATCH to update a booking." }, { allow: "GET, PATCH, OPTIONS" });
    return;
  }
  const body = await readBody(req, res, isPartnerBookingUpdate);
  if (!body) {
    return;
  }
  try {
    if ("status" in body) {
      if (body.status === "approved" || body.status === "declined") {
        await respondToPartnerBooking(session.userId, bookingId, body.status);
      } else if (body.status === "checked_in") {
        await checkInPartnerBooking(session.userId, bookingId);
      } else if (body.status === "no_show") {
        await markPartnerBookingNoShow(session.userId, bookingId);
      } else {
        await updatePartnerBooking(session.userId, bookingId, body.status);
      }
    } else {
      await markPartnerBookingPaid(session.userId, bookingId);
    }
    send(res, 200, { ok: true });
  } catch (error) {
    sendBookingError(res, error, "Could not update this booking.");
  }
}

async function handleRazorpayWebhook(req: IncomingMessage, res: ServerResponse): Promise<void> {
  if (req.method !== "POST") {
    send(res, 405, { error: "Use POST for this endpoint." }, { allow: "POST, OPTIONS" });
    return;
  }
  const contentType = req.headers["content-type"]?.split(";")[0]?.trim().toLowerCase();
  if (contentType !== "application/json") {
    send(res, 415, { error: "Razorpay webhook must be sent as JSON." });
    return;
  }
  try {
    const rawBody = await readRawBody(req);
    const signature = req.headers["x-razorpay-signature"];
    if (typeof signature !== "string") {
      send(res, 401, { error: "Razorpay webhook signature is missing." });
      return;
    }
    await processRazorpayWebhook(rawBody, signature);
    send(res, 200, { ok: true });
  } catch (error) {
    if (error instanceof PayloadTooLargeError) {
      send(res, 413, { error: "Razorpay webhook is too large." });
      return;
    }
    sendBookingError(res, error, "Could not process the Razorpay webhook.");
  }
}

async function handlePartnerAccount(req: IncomingMessage, res: ServerResponse): Promise<void> {
  const session = await partnerSession(req, res, true);
  if (!session) return;
  if (req.method === "GET") {
    try {
      const account = await getPartnerAccountProfile(session.userId);
      send(res, 200, { account });
    } catch (error) {
      console.error("Partner account could not be loaded:", error);
      send(res, 500, { error: "Could not load your Partner account details. Please try again." });
    }
    return;
  }
  if (req.method === "PATCH") {
    const body = await readBody(req, res, isProfileNameUpdateBody);
    if (!body) return;
    const parsed = parseProfileNameUpdate(body);
    if ("error" in parsed) {
      send(res, 400, { error: parsed.error });
      return;
    }
    try {
      const account = await updatePartnerAccountProfile(session.userId, parsed.value);
      send(res, 200, { account });
    } catch (error) {
      console.error("Partner profile could not be updated:", error);
      send(res, 500, { error: "Could not save your Partner profile. Please try again." });
    }
    return;
  }
  send(res, 405, { error: "Use GET or PATCH for this endpoint." }, { allow: "GET, PATCH, OPTIONS" });
}

async function handlePartnerShopProfile(
  req: IncomingMessage,
  res: ServerResponse,
  shopId: string,
): Promise<void> {
  const session = await partnerSession(req, res, true);
  if (!session) return;
  if (req.method !== "PATCH") {
    send(res, 405, { error: "Use PATCH to update shop details." }, { allow: "PATCH, OPTIONS" });
    return;
  }
  const body = await readBody(req, res, isPartnerShopProfileUpdateBody);
  if (!body) return;
  const parsed = parsePartnerShopProfileUpdate(body);
  if ("error" in parsed) {
    send(res, 400, { error: parsed.error });
    return;
  }
  try {
    const result = await updatePartnerShopProfile(session.userId, shopId, parsed.value);
    if ("error" in result) {
      send(res, 400, result);
      return;
    }
    send(res, 200, result);
  } catch (error) {
    console.error("Partner shop details could not be updated:", error);
    send(res, 500, { error: "Could not save your shop details. Please try again." });
  }
}

async function handlePartnerShopPhotos(
  req: IncomingMessage,
  res: ServerResponse,
  shopId: string,
): Promise<void> {
  const session = await partnerSession(req, res, true);
  if (!session) return;
  if (req.method !== "PATCH") {
    send(res, 405, { error: "Use PATCH to save shop photo references." }, { allow: "PATCH, OPTIONS" });
    return;
  }
  const body = await readBody(req, res, (value): value is { paths: string[] } =>
    isRecord(value) &&
    Array.isArray(value.paths) &&
    value.paths.length <= 4 &&
    value.paths.every((path) => typeof path === "string"),
  );
  if (!body) return;
  try {
    const result = await savePartnerShopPhotos(
      session.userId,
      shopId,
      body.paths,
      !session.isVerified,
    );
    if ("error" in result) {
      send(res, 400, result);
      return;
    }
    send(res, 200, result);
  } catch (error) {
    console.error("Shop photo references could not be saved:", error);
    send(res, 500, { error: "Could not save your shop photos." });
  }
}

async function handleDeletePartnerShop(req: IncomingMessage, res: ServerResponse, shopId: string): Promise<void> {
  const session = await partnerSession(req, res, true);
  if (!session) return;
  if (req.method !== "DELETE") {
    send(res, 405, { error: "Use DELETE to remove an incomplete shop application." }, { allow: "DELETE, OPTIONS" });
    return;
  }
  try {
    const result = await deleteIncompletePartnerShop(session.userId, shopId);
    if ("error" in result) {
      send(res, 409, result);
      return;
    }
    send(res, 200, { ok: true });
  } catch (error) {
    console.error("Incomplete shop application could not be removed:", error);
    send(res, 500, { error: "Could not clean up the incomplete shop application." });
  }
}

async function handleRemovePartnerShopPhotos(
  req: IncomingMessage,
  res: ServerResponse,
  shopId: string,
): Promise<void> {
  const session = await partnerSession(req, res, true);
  if (!session) return;
  if (req.method !== "DELETE") {
    send(res, 405, { error: "Use DELETE to remove unattached shop photos." }, { allow: "DELETE, OPTIONS" });
    return;
  }
  const body = await readBody(req, res, (value): value is { paths: string[] } =>
    isRecord(value) &&
    Array.isArray(value.paths) &&
    value.paths.length <= 4 &&
    value.paths.every((path) => typeof path === "string"),
  );
  if (!body) return;
  try {
    const result = await removeUnattachedPartnerShopPhotos(
      session.userId,
      shopId,
      body.paths,
      !session.isVerified,
    );
    if ("error" in result) {
      send(res, 409, result);
      return;
    }
    send(res, 200, result);
  } catch (error) {
    console.error("Unattached shop photos could not be removed:", error);
    send(res, 500, { error: "Could not clean up unattached shop photos." });
  }
}

async function handlePartnerShops(req: IncomingMessage, res: ServerResponse): Promise<void> {
  if (req.method === "GET") {
    const session = await partnerSession(req, res, true);
    if (!session) return;
    try {
      send(res, 200, { shops: await listOwnerShops(session.userId) });
    } catch (error) {
      console.error("Partner shops could not be loaded:", error);
      send(res, 500, { error: "Could not load your shop applications." });
    }
    return;
  }

  if (req.method !== "POST") {
    send(res, 405, { error: "Use GET or POST for this endpoint." }, { allow: "GET, POST, OPTIONS" });
    return;
  }

  const session = await partnerSession(req, res, true);
  if (!session) return;

  const body = await readBody(req, res, isShopApplicationBody);
  if (!body) {
    return;
  }

  try {
    if (!session.isVerified && (await listOwnerShops(session.userId)).length > 0) {
      send(res, 403, { error: PARTNER_PENDING_MESSAGE, code: "PARTNER_PENDING" });
      return;
    }
    const result = await createShopApplication(session.userId, body);
    if ("error" in result) {
      send(res, 400, result);
      return;
    }
    send(res, 201, result);
  } catch (error) {
    console.error("Shop application request failed:", error);
    send(res, 500, { error: "Could not submit the shop application." });
  }
}

async function handleAdminShops(req: IncomingMessage, res: ServerResponse, shopId?: string): Promise<void> {
  if (!adminSession(req, res)) {
    return;
  }

  if (req.method === "GET" && !shopId) {
    try {
      send(res, 200, { shops: await listPendingShopApplications() });
    } catch (error) {
      console.error("Pending shop applications could not be loaded:", error);
      send(res, 500, { error: "Could not load pending shop applications." });
    }
    return;
  }

  if (req.method === "POST" && shopId) {
    try {
      const approved = await approveShopApplication(shopId);
      if (!approved) {
        send(res, 409, { error: "This application is no longer pending. Refresh the list." });
        return;
      }
      send(res, 200, { ok: true });
    } catch (error) {
      console.error("Shop application approval failed:", error);
      send(res, 500, { error: "Could not approve this shop application." });
    }
    return;
  }

  send(res, 405, { error: "Use GET to list applications or POST to approve one." }, {
    allow: "GET, POST, OPTIONS",
  });
}

async function handleAdminPartnerApplications(
  req: IncomingMessage,
  res: ServerResponse,
): Promise<void> {
  if (!adminSession(req, res)) return;
  if (req.method !== "GET") {
    send(res, 405, { error: "Use GET to list pending Partner applications." }, {
      allow: "GET, OPTIONS",
    });
    return;
  }
  try {
    send(res, 200, { partners: await listPendingPartnerApplications() });
  } catch (error) {
    console.error("Pending Partner applications could not be loaded:", error);
    send(res, 500, { error: "Could not load pending Partner applications." });
  }
}

async function handleAdminPartnerApproval(
  req: IncomingMessage,
  res: ServerResponse,
  partnerId: string,
): Promise<void> {
  if (!adminSession(req, res)) return;
  if (req.method !== "POST") {
    send(res, 405, { error: "Use POST to approve a Partner account." }, { allow: "POST, OPTIONS" });
    return;
  }

  try {
    const approved = await approvePartnerAccount(partnerId);
    if (!approved) {
      send(res, 409, { error: "This Partner account is already approved or no longer exists." });
      return;
    }
    send(res, 200, { ok: true });
  } catch (error) {
    console.error("Partner account approval failed:", error);
    send(res, 500, { error: "Could not approve this Partner account." });
  }
}

async function handleAdminDashboard(req: IncomingMessage, res: ServerResponse): Promise<void> {
  if (!adminSession(req, res)) {
    return;
  }
  if (req.method !== "GET") {
    send(res, 405, { error: "Use GET for this endpoint." }, { allow: "GET, OPTIONS" });
    return;
  }

  try {
    send(res, 200, await getAdminDashboardSummary());
  } catch (error) {
    console.error("Admin dashboard totals could not be loaded:", error);
    send(res, 500, { error: "Could not load admin dashboard totals." });
  }
}

async function handleAdminSearch(req: IncomingMessage, res: ServerResponse, url: URL): Promise<void> {
  if (!adminSession(req, res)) return;
  if (req.method !== "GET") {
    send(res, 405, { error: "Use GET to search." }, { allow: "GET, OPTIONS" });
    return;
  }
  const query = normalizeAdminSearchQuery(url.searchParams.get("q"));
  if (!query) {
    send(res, 400, { error: "Enter at least one search character." });
    return;
  }
  try {
    send(res, 200, await globalAdminSearch(query));
  } catch (error) {
    console.error("Admin global search failed:", error);
    send(res, 500, { error: "Could not complete the admin search." });
  }
}

async function handleAdminShopReject(
  req: IncomingMessage,
  res: ServerResponse,
  shopId: string,
): Promise<void> {
  if (!adminSession(req, res)) return;
  if (req.method !== "POST") {
    send(res, 405, { error: "Use POST to reject a shop application." }, { allow: "POST, OPTIONS" });
    return;
  }
  try {
    const rejected = await rejectShopApplication(shopId);
    if (!rejected) {
      send(res, 409, { error: "This application is no longer pending." });
      return;
    }
    send(res, 200, { ok: true });
  } catch (error) {
    console.error("Shop application rejection failed:", error);
    send(res, 500, { error: "Could not reject this shop application." });
  }
}

async function handleAdminDirectory(
  req: IncomingMessage,
  res: ServerResponse,
  url: URL,
  section: "customers" | "partners" | "businesses",
): Promise<void> {
  if (!adminSession(req, res)) {
    return;
  }
  if (req.method !== "GET") {
    send(res, 405, { error: "Use GET for this endpoint." }, { allow: "GET, OPTIONS" });
    return;
  }

  const page = Number(url.searchParams.get("page") ?? "1");
  if (!Number.isSafeInteger(page) || page < 1) {
    send(res, 400, { error: "Page must be a positive whole number." });
    return;
  }

  try {
    const pageSize = 25;
    const result =
      section === "customers"
        ? await listAdminCustomers(page, pageSize)
        : section === "partners"
          ? await listAdminPartners(page, pageSize)
          : await listAdminBusinesses(page, pageSize);
    send(res, 200, result);
  } catch (error) {
    console.error(`Admin ${section} could not be loaded:`, error);
    send(res, 500, { error: `Could not load ${section}.` });
  }
}

async function handleShopReviews(
  req: IncomingMessage,
  res: ServerResponse,
  shopId: string,
  url: URL,
): Promise<void> {
  if (req.method === "GET") {
    let authUserId: string | undefined;
    const authorization = req.headers.authorization ?? "";
    const token = authorization.startsWith("Bearer ") ? authorization.slice(7) : "";
    if (token) {
      const { data } = await supabase.auth.getUser(token);
      authUserId = data.user?.id;
    }
    try {
      send(res, 200, await getShopReviews(shopId, authUserId));
    } catch (error) {
      send(res, 400, { error: error instanceof Error ? error.message : "Could not load shop reviews." });
    }
    return;
  }
  if (req.method !== "POST" && req.method !== "DELETE") {
    send(res, 405, { error: "Use GET, POST or DELETE for shop reviews." }, { allow: "GET, POST, DELETE, OPTIONS" });
    return;
  }
  const session = customerSession(req, res);
  if (!session) return;
  if (req.method === "DELETE") {
    const reviewId = url.searchParams.get("reviewId");
    if (!reviewId) {
      send(res, 400, { error: "Choose a review to delete." });
      return;
    }
    try {
      await deleteShopReview(session.userId, reviewId);
      send(res, 200, { ok: true });
    } catch (error) {
      send(res, 400, { error: error instanceof Error ? error.message : "Could not delete the review." });
    }
    return;
  }
  const body = await readBody(req, res, (value): value is Record<string, unknown> =>
    isRecord(value),
  );
  if (!body) return;
  const parsed = parseReviewInput(body);
  if ("error" in parsed) {
    send(res, 400, { error: parsed.error });
    return;
  }
  if (parsed.shopId !== shopId) {
    send(res, 400, { error: "The shop ID in the review does not match this request." });
    return;
  }
  try {
    send(res, 200, await upsertShopReview(session.userId, parsed));
  } catch (error) {
    send(res, 400, { error: error instanceof Error ? error.message : "Could not save the review." });
  }
}

async function handlePublicShops(res: ServerResponse): Promise<void> {
  try {
    send(res, 200, { shops: await listVerifiedShops() });
  } catch (error) {
    console.error("Verified shops could not be loaded:", error);
    send(res, 500, { error: "Could not load shops right now." });
  }
}

const server = createServer((req, res) => {
  const url = new URL(req.url ?? "/", "http://localhost");
  const path = url.pathname;
  if (req.method === "OPTIONS") {
    send(res, 200, { ok: true });
    return;
  }
  if (path === "/" && req.method === "GET") {
    send(res, 200, {
      ok: true,
      message: "GroomX backend is running.",
      uptimeSeconds: Math.floor((Date.now() - startedAt) / 1000),
    });
    return;
  }
  if (path === "/shops" && req.method === "GET") {
    void handlePublicShops(res);
    return;
  }
  const shopReviewMatch = path.match(/^\/shops\/([0-9a-f-]+)\/reviews$/i);
  if (shopReviewMatch) {
    void handleShopReviews(req, res, shopReviewMatch[1], url);
    return;
  }
  if (path === "/availability" && req.method === "GET") {
    void handleAvailability(url, res);
    return;
  }
  if (path === "/customer/account/photo") {
    void handleCustomerProfilePhoto(req, res);
    return;
  }
  if (path === "/customer/account/photo-url") {
    void handleCustomerProfilePhotoUrl(req, res);
    return;
  }
  if (path === "/auth/password") {
    void handleAccountPassword(req, res);
    return;
  }
  if (path === "/auth/session/restore") {
    if (req.method !== "POST") {
      send(res, 405, { error: "Use POST for this endpoint." }, { allow: "POST, OPTIONS" });
      return;
    }
    void handleAppSessionRestore(req, res);
    return;
  }
  if (path === "/customer/notifications") {
    void handleCustomerNotifications(req, res);
    return;
  }
  if (path === "/partner/notifications") {
    void handlePartnerNotifications(req, res);
    return;
  }
  if (path === "/push-tokens") {
    void handlePushToken(req, res);
    return;
  }
  if (path === "/customer/account") {
    void handleCustomerAccount(req, res);
    return;
  }
  if (path === "/bookings") {
    void handleCustomerBookings(req, res);
    return;
  }
  const customerCancelMatch = /^\/bookings\/([^/]+)\/cancel$/.exec(path);
  if (customerCancelMatch) {
    void handleCustomerBookingCancel(req, res, decodeURIComponent(customerCancelMatch[1]));
    return;
  }
  if (path === "/partner/bookings") {
    void handlePartnerBookings(req, res, url);
    return;
  }
  if (path === "/partner/visit-history") {
    void handlePartnerVisitHistory(req, res, url);
    return;
  }
  if (path === "/partner/analytics") {
    void handlePartnerAnalytics(req, res, url);
    return;
  }
  if (path === "/partner/account") {
    void handlePartnerAccount(req, res);
    return;
  }
  if (path === "/partner/google/shops") {
    if (req.method !== "POST") {
      send(res, 405, { error: "Use POST to submit a Google Partner shop application." }, {
        allow: "POST, OPTIONS",
      });
      return;
    }
    void handleGooglePartnerShopSubmission(req, res);
    return;
  }
  const partnerShopPhotoMatch = path.match(/^\/partner\/shops\/([0-9a-f-]+)\/photos$/i);
  if (partnerShopPhotoMatch) {
    if (req.method === "DELETE") {
      void handleRemovePartnerShopPhotos(req, res, partnerShopPhotoMatch[1]);
    } else {
      void handlePartnerShopPhotos(req, res, partnerShopPhotoMatch[1]);
    }
    return;
  }
  const partnerShopMatch = path.match(/^\/partner\/shops\/([0-9a-f-]+)$/i);
  if (partnerShopMatch) {
    if (req.method === "DELETE") {
      void handleDeletePartnerShop(req, res, partnerShopMatch[1]);
    } else {
      void handlePartnerShopProfile(req, res, partnerShopMatch[1]);
    }
    return;
  }
  const partnerBookingMatch = path.match(/^\/partner\/bookings\/([0-9a-f-]+)$/i);
  if (partnerBookingMatch) {
    void handlePartnerBookings(req, res, url, partnerBookingMatch[1]);
    return;
  }
  if (path === "/webhooks/razorpay") {
    void handleRazorpayWebhook(req, res);
    return;
  }
  if (path === "/partner/signup" || path === "/partner/login") {
    if (req.method !== "POST") {
      send(res, 405, { error: "Use POST for this endpoint." }, { allow: "POST, OPTIONS" });
      return;
    }
    if (path === "/partner/signup") {
      void handlePartnerSignup(req, res);
    } else {
      void handlePartnerLogin(req, res);
    }
    return;
  }
  if (path === "/admin/login") {
    if (req.method !== "POST") {
      send(res, 405, { error: "Use POST for this endpoint." }, { allow: "POST, OPTIONS" });
      return;
    }
    void handleAdminLogin(req, res);
    return;
  }
  if (path === "/admin/dashboard") {
    void handleAdminDashboard(req, res);
    return;
  }
  if (path === "/admin/search") {
    void handleAdminSearch(req, res, url);
    return;
  }
  const adminDirectoryMatch = path.match(/^\/admin\/(customers|partners|businesses)$/);
  if (adminDirectoryMatch) {
    void handleAdminDirectory(
      req,
      res,
      url,
      adminDirectoryMatch[1] as "customers" | "partners" | "businesses",
    );
    return;
  }
  if (path === "/admin/shops") {
    void handleAdminShops(req, res);
    return;
  }
  if (path === "/admin/partner-applications") {
    void handleAdminPartnerApplications(req, res);
    return;
  }
  const adminPartnerApprovalMatch = path.match(/^\/admin\/partners\/([0-9a-f-]+)\/approve$/i);
  if (adminPartnerApprovalMatch) {
    void handleAdminPartnerApproval(req, res, adminPartnerApprovalMatch[1]);
    return;
  }
  const adminApprovalMatch = path.match(/^\/admin\/shops\/([0-9a-f-]+)\/approve$/i);
  if (adminApprovalMatch) {
    void handleAdminShops(req, res, adminApprovalMatch[1]);
    return;
  }
  const adminRejectMatch = path.match(/^\/admin\/shops\/([0-9a-f-]+)\/reject$/i);
  if (adminRejectMatch) {
    void handleAdminShopReject(req, res, adminRejectMatch[1]);
    return;
  }
  if (path === "/partner/shops") {
    void handlePartnerShops(req, res);
    return;
  }
  if (path === "/auth/google/resolve" || path === "/auth/google/register") {
    if (req.method !== "POST") {
      send(res, 405, { error: "Use POST for this endpoint." }, { allow: "POST, OPTIONS" });
      return;
    }
    if (path === "/auth/google/resolve") {
      void handleGoogleResolve(req, res);
    } else {
      void handleGoogleRegister(req, res);
    }
    return;
  }
  if (path === "/signup" || path === "/login") {
    if (req.method !== "POST") {
      send(res, 405, { error: "Use POST for this endpoint." }, { allow: "POST, OPTIONS" });
      return;
    }
    if (path === "/signup") {
      void handleSignup(req, res);
    } else {
      void handleLogin(req, res);
    }
    return;
  }
  send(res, 404, { error: "Route not found." });
});

server.listen(port, "0.0.0.0", () => {
  console.log(`GroomX backend listening on http://localhost:${port}`);
  console.log(`Environment: ${process.env.NODE_ENV ?? "development"}`);
  console.log(`LAN access: http://<laptop-LAN-IP>:${port}`);
  console.log(`Health check: http://localhost:${port}/`);
});

void processExpiredBookingApprovals().catch((error: unknown) => {
  console.error("Could not process expired booking approvals:", error);
});
const approvalExpiryTimer = setInterval(() => {
  void processExpiredBookingApprovals().catch((error: unknown) => {
    console.error("Could not process expired booking approvals:", error);
  });
}, 10_000);
approvalExpiryTimer.unref();
