import { supabase } from "./supabase.ts";

export type GroomXNotificationType =
  | "booking_requested"
  | "booking_confirmed"
  | "booking_cancelled"
  | "booking_declined"
  | "customer_arrived"
  | "service_completed"
  | "booking_no_show"
  | "booking_rescheduled"
  | "booking_expired";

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

  const messages = uniqueTokens.map((to) => ({
    to,
    title,
    body: message,
    sound: "default",
    priority: "high",
    _contentAvailable: true,
    channelId: "groomx-bookings",
    data,
  }));
  let response: Response;
  try {
    response = await fetch("https://exp.host/--/api/v2/push/send", {
      method: "POST",
      headers: {
        "content-type": "application/json",
        accept: "application/json",
      },
      body: JSON.stringify(messages),
    });
  } catch (error) {
    console.error("Expo push delivery could not be sent:", {
      errorName: error instanceof Error ? error.name : "unknown",
    });
    return;
  }
  if (!response.ok) {
    if (response.status === 429 || response.status >= 500) {
      await new Promise((resolve) => setTimeout(resolve, 750));
      try {
        response = await fetch("https://exp.host/--/api/v2/push/send", {
          method: "POST",
          headers: {
            "content-type": "application/json",
            accept: "application/json",
          },
          body: JSON.stringify(messages),
        });
      } catch (error) {
        console.error("Expo push retry could not be sent:", {
          errorName: error instanceof Error ? error.name : "unknown",
        });
        return;
      }
    }
    if (!response.ok) {
      console.error("Expo push delivery request failed:", { status: response.status });
      return;
    }
  }

  let payload: unknown;
  try {
    payload = await response.json();
  } catch (error) {
    console.error("Expo push delivery returned unreadable ticket data:", {
      errorName: error instanceof Error ? error.name : "unknown",
    });
    return;
  }
  if (
    typeof payload !== "object" ||
    payload === null ||
    !("data" in payload) ||
    !Array.isArray(payload.data) ||
    payload.data.length !== uniqueTokens.length
  ) {
    console.error("Expo push delivery returned an unexpected ticket response.");
    return;
  }

  for (const [index, ticket] of payload.data.entries()) {
    if (typeof ticket !== "object" || ticket === null || !("status" in ticket)) {
      console.error("Expo push delivery returned an invalid ticket.", { tokenIndex: index });
      continue;
    }
    if (ticket.status === "ok") continue;

    const details =
      "details" in ticket && typeof ticket.details === "object" && ticket.details !== null
        ? ticket.details
        : null;
    const ticketError =
      details && "error" in details && typeof details.error === "string"
        ? details.error
        : "unknown";
    if (ticketError === "DeviceNotRegistered") {
      const { error: deactivateError } = await supabase
        .from("push_tokens")
        .update({ is_active: false })
        .eq("user_id", recipientUserId)
        .eq("role", recipientRole)
        .eq("expo_push_token", uniqueTokens[index]);
      if (deactivateError) {
        console.error("Could not deactivate an invalid Expo push token:", {
          code: deactivateError.code,
        });
      }
    } else {
      console.error("Expo push ticket reported a delivery error:", {
        tokenIndex: index,
        error: ticketError,
      });
    }
  }

  const ticketIds = payload.data
    .filter((ticket): ticket is Record<string, unknown> =>
      typeof ticket === "object" && ticket !== null && typeof ticket.status === "string",
    )
    .filter((ticket) => ticket.status === "ok" && typeof ticket.id === "string")
    .map((ticket) => ticket.id as string);

  if (ticketIds.length > 0) {
    await new Promise((resolve) => setTimeout(resolve, 1000));
    try {
      const receiptResponse = await fetch("https://exp.host/--/api/v2/push/getReceipts", {
        method: "POST",
        headers: {
          "content-type": "application/json",
          accept: "application/json",
        },
        body: JSON.stringify({ ids: ticketIds }),
      });
      if (!receiptResponse.ok) {
        console.error("Expo push receipt lookup failed:", { status: receiptResponse.status });
        return;
      }
      const receiptPayload: unknown = await receiptResponse.json();
      if (
        typeof receiptPayload !== "object" ||
        receiptPayload === null ||
        !("data" in receiptPayload) ||
        typeof receiptPayload.data !== "object" ||
        receiptPayload.data === null
      ) {
        console.error("Expo push receipt lookup returned unreadable data.");
        return;
      }
      for (const [ticketIndex, ticketId] of ticketIds.entries()) {
        const ticket = (receiptPayload.data as Record<string, unknown>)[ticketId];
        if (typeof ticket !== "object" || ticket === null || !("status" in ticket)) continue;
        if (ticket.status === "ok") continue;
        const details =
          "details" in ticket && typeof ticket.details === "object" && ticket.details !== null
            ? ticket.details
            : null;
        const receiptError =
          details && "error" in details && typeof details.error === "string"
            ? details.error
            : "unknown";
        if (receiptError === "DeviceNotRegistered") {
          const tokenIndex = payload.data.findIndex(
            (ticketValue) =>
              typeof ticketValue === "object" &&
              ticketValue !== null &&
              "id" in ticketValue &&
              ticketValue.id === ticketId,
          );
          const pushToken = tokenIndex >= 0 ? uniqueTokens[tokenIndex] : uniqueTokens[ticketIndex];
          if (pushToken) {
            await supabase
              .from("push_tokens")
              .update({ is_active: false })
              .eq("user_id", recipientUserId)
              .eq("role", recipientRole)
              .eq("expo_push_token", pushToken);
          }
        } else {
          console.error("Expo push receipt reported a delivery error:", {
            error: receiptError,
          });
        }
      }
    } catch (error) {
      console.error("Expo push receipt lookup could not be sent:", {
        errorName: error instanceof Error ? error.name : "unknown",
      });
    }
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
      recipientRole: input.recipientRole,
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

export async function markAllRecipientNotificationsRead(
  recipientUserId: string,
  role: "customer" | "partner",
): Promise<void> {
  const { error } = await supabase
    .from("notifications")
    .update({ is_read: true, read_at: new Date().toISOString() })
    .eq("recipient_user_id", recipientUserId)
    .eq("recipient_role", role)
    .eq("is_read", false)
    .is("archived_at", null);
  if (error) throw new Error("Could not mark all notifications as read.");
}

export async function archiveRecipientNotification(
  recipientUserId: string,
  role: "customer" | "partner",
  notificationId: string,
): Promise<void> {
  const { data, error } = await supabase
    .from("notifications")
    .update({ archived_at: new Date().toISOString() })
    .eq("id", notificationId)
    .eq("recipient_user_id", recipientUserId)
    .eq("recipient_role", role)
    .is("archived_at", null)
    .select("id")
    .maybeSingle();
  if (error) throw new Error("Could not delete the notification.");
  if (!data) throw new Error("This notification was not found.");
}

export async function deactivatePushToken(
  authUserId: string,
  role: "customer" | "partner",
  expoPushToken: string,
): Promise<void> {
  const account =
    role === "customer"
      ? await supabase.from("users").select("id").eq("supabase_auth_user_id", authUserId).maybeSingle()
      : await supabase.from("partner_accounts").select("id").eq("supabase_auth_user_id", authUserId).maybeSingle();
  if (account.error) throw new Error("Could not deactivate the device notification.");
  if (!account.data) throw new Error("Could not identify the account for notifications.");
  const { error } = await supabase
    .from("push_tokens")
    .update({ is_active: false, updated_at: new Date().toISOString() })
    .eq("user_id", account.data.id)
    .eq("role", role)
    .eq("expo_push_token", expoPushToken);
  if (error) throw new Error("Could not deactivate the device notification.");
}
