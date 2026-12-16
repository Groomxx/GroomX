import { supabase } from "./supabase.ts";

export type GroomXNotificationType =
  | "booking_requested"
  | "booking_confirmed"
  | "booking_cancelled"
  | "booking_declined"
  | "customer_arrived"
  | "service_completed"
  | "booking_no_show"
  | "booking_rescheduled";

type CreateNotificationInput = {
  recipientUserId: string;
  recipientRole: "customer" | "partner";
  bookingId: string;
  eventKey: string;
  type: GroomXNotificationType;
  title: string;
  message: string;
  data?: Record<string, unknown>;
  expiresAt?: string | null;
};

export type GroomXNotification = {
  id: string;
  bookingId: string | null;
  type: GroomXNotificationType;
  title: string;
  message: string;
  data: Record<string, unknown>;
  isRead: boolean;
  readAt: string | null;
  createdAt: string;
  expiresAt: string | null;
};

async function sendExpoPush(
  recipientUserId: string,
  recipientRole: "customer" | "partner",
  title: string,
  message: string,
  data: Record<string, unknown>,
): Promise<void> {
  const { data: tokens, error } = await supabase
    .from("push_tokens")
    .select("expo_push_token")
    .eq("user_id", recipientUserId)
    .eq("role", recipientRole)
    .eq("is_active", true);

  if (error) {
    console.error("Push-token lookup failed:", { code: error.code });
    return;
  }
  const uniqueTokens = [...new Set((tokens ?? []).map((row) => row.expo_push_token))];
  if (uniqueTokens.length === 0) return;

  try {
    const response = await fetch("https://exp.host/--/api/v2/push/send", {
      method: "POST",
      headers: {
        "content-type": "application/json",
        accept: "application/json",
      },
      body: JSON.stringify(uniqueTokens.map((to) => ({
        to,
        title,
        body: message,
        sound: "default",
        channelId: "groomx-bookings",
        data,
      }))),
    });
    if (!response.ok) {
      console.error("Expo push delivery request failed:", { status: response.status });
    }
  } catch (error) {
    console.error("Expo push delivery could not be sent:", {
      errorName: error instanceof Error ? error.name : "unknown",
    });
  }
}

export async function createGroomXNotification(input: CreateNotificationInput): Promise<void> {
  const terminalEvent = new Set<GroomXNotificationType>([
    "booking_cancelled",
    "booking_declined",
    "service_completed",
    "booking_no_show",
  ]).has(input.type);
  const expiresAt = input.expiresAt !== undefined
    ? input.expiresAt
    : terminalEvent
      ? new Date(Date.now() + 7 * 24 * 60 * 60 * 1000).toISOString()
      : null;
  const { error } = await supabase
    .from("notifications")
    .insert({
      recipient_user_id: input.recipientUserId,
      recipient_role: input.recipientRole,
      booking_id: input.bookingId,
      event_key: input.eventKey,
      notification_type: input.type,
      title: input.title,
      message: input.message,
      data: input.data ?? {},
      expires_at: expiresAt,
    });

  if (error) {
    if (!error.message.toLowerCase().includes("duplicate")) {
      console.error("Notification insert failed:", { code: error.code });
    }
    return;
  }

  await sendExpoPush(
    input.recipientUserId,
    input.recipientRole,
    input.title,
    input.message,
    {
      bookingId: input.bookingId,
      notificationType: input.type,
      ...(input.data ?? {}),
    },
  );
}

export async function registerPushToken(input: {
  authUserId: string;
  role: "customer" | "partner";
  expoPushToken: string;
  deviceId?: string | null;
}): Promise<void> {
  if (!/^ExponentPushToken\[.+\]$/.test(input.expoPushToken) && !/^ExpoPushToken\[.+\]$/.test(input.expoPushToken)) {
    throw new Error("The push notification token is not valid.");
  }
  let account;
  if (input.role === "customer") {
    const result = await supabase
      .from("users")
      .select("id")
      .eq("supabase_auth_user_id", input.authUserId)
      .maybeSingle();
    account = result.data;
  } else {
    const result = await supabase
      .from("partner_accounts")
      .select("id")
      .eq("supabase_auth_user_id", input.authUserId)
      .maybeSingle();
    account = result.data;
  }
  if (!account) throw new Error("Could not identify the account for notifications.");

  const { error } = await supabase
    .from("push_tokens")
    .upsert({
      user_id: account.id,
      role: input.role,
      expo_push_token: input.expoPushToken,
      device_id: input.deviceId ?? null,
      is_active: true,
      updated_at: new Date().toISOString(),
    }, { onConflict: "expo_push_token" });
  if (error) {
    console.error("Push-token registration failed:", { code: error.code });
    throw new Error("Could not register notifications on this device.");
  }
}

export async function resolveRecipientUserId(
  authUserId: string,
  role: "customer" | "partner",
): Promise<string | null> {
  const result =
    role === "customer"
      ? await supabase.from("users").select("id").eq("supabase_auth_user_id", authUserId).maybeSingle()
      : await supabase.from("partner_accounts").select("id").eq("supabase_auth_user_id", authUserId).maybeSingle();
  return result.data?.id ?? null;
}

export async function listGroomXNotifications(
  authUserId: string,
  role: "customer" | "partner",
): Promise<GroomXNotification[]> {
  const recipientUserId = await resolveRecipientUserId(authUserId, role);
  if (!recipientUserId) throw new Error("Could not identify the notification account.");

  const { data, error } = await supabase
    .from("notifications")
    .select("id, booking_id, notification_type, title, message, data, is_read, read_at, created_at, expires_at")
    .eq("recipient_user_id", recipientUserId)
    .eq("recipient_role", role)
    .is("archived_at", null)
    .or(`expires_at.is.null,expires_at.gt.${new Date().toISOString()}`)
    .order("created_at", { ascending: false })
    .limit(100);
  if (error) {
    console.error("Notification list lookup failed:", { code: error.code });
    throw new Error("Could not load notifications.");
  }
  return (data ?? []).map((row) => ({
    id: row.id,
    bookingId: row.booking_id,
    type: row.notification_type,
    title: row.title,
    message: row.message,
    data: row.data ?? {},
    isRead: row.is_read,
    readAt: row.read_at,
    createdAt: row.created_at,
    expiresAt: row.expires_at,
  }));
}

export async function markGroomXNotificationsRead(
  authUserId: string,
  role: "customer" | "partner",
  notificationIds: string[],
): Promise<void> {
  const recipientUserId = await resolveRecipientUserId(authUserId, role);
  if (!recipientUserId) throw new Error("Could not identify the notification account.");
  if (notificationIds.length === 0) return;
  const { error } = await supabase
    .from("notifications")
    .update({ is_read: true, read_at: new Date().toISOString() })
    .eq("recipient_user_id", recipientUserId)
    .eq("recipient_role", role)
    .in("id", notificationIds);
  if (error) {
    throw new Error("Could not update notification read status.");
  }
}

export async function listRecipientNotifications(
  recipientUserId: string,
  role: "customer" | "partner",
): Promise<GroomXNotification[]> {
  const { data, error } = await supabase
    .from("notifications")
    .select("id, booking_id, notification_type, title, message, data, is_read, read_at, created_at, expires_at")
    .eq("recipient_user_id", recipientUserId)
    .eq("recipient_role", role)
    .is("archived_at", null)
    .or(`expires_at.is.null,expires_at.gt.${new Date().toISOString()}`)
    .order("created_at", { ascending: false })
    .limit(100);
  if (error) throw new Error("Could not load notifications.");
  return (data ?? []).map((row) => ({
    id: row.id,
    bookingId: row.booking_id,
    type: row.notification_type,
    title: row.title,
    message: row.message,
    data: row.data ?? {},
    isRead: row.is_read,
    readAt: row.read_at,
    createdAt: row.created_at,
    expiresAt: row.expires_at,
  }));
}

export async function markRecipientNotificationsRead(
  recipientUserId: string,
  role: "customer" | "partner",
  notificationIds: string[],
): Promise<void> {
  if (notificationIds.length === 0) return;
  const { error } = await supabase
    .from("notifications")
    .update({ is_read: true, read_at: new Date().toISOString() })
    .eq("recipient_user_id", recipientUserId)
    .eq("recipient_role", role)
    .in("id", notificationIds);
  if (error) throw new Error("Could not update notification read status.");
}
