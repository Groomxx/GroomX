import { Platform } from "react-native";
import * as Notifications from "expo-notifications";
import Constants from "expo-constants";
import { apiRequest } from "./api";
import { getSupabaseClient } from "./supabase";

Notifications.setNotificationHandler({
  handleNotification: async () => ({
    shouldPlaySound: true,
    shouldSetBadge: true,
    shouldShowBanner: true,
    shouldShowList: true,
  }),
});

export type GroomXNotification = {
  id: string;
  bookingId: string | null;
  type: string;
  title: string;
  message: string;
  data: Record<string, unknown>;
  isRead: boolean;
  readAt: string | null;
  createdAt: string;
  expiresAt: string | null;
};

export function subscribeGroomXNotifications(
  recipientUserId: string,
  onChange: () => void,
): () => void {
  const supabase = getSupabaseClient();
  if (!supabase) return () => undefined;
  const channel = supabase
    .channel(`groomx-notifications-${recipientUserId}`)
    .on(
      "postgres_changes",
      {
        event: "*",
        schema: "public",
        table: "notifications",
        filter: `recipient_user_id=eq.${recipientUserId}`,
      },
      onChange,
    )
    .subscribe();
  return () => {
    void supabase.removeChannel(channel);
  };
}

export async function registerGroomXPushToken(
  supabaseAccessToken: string,
  role: "customer" | "partner",
): Promise<string | null> {
  if (Platform.OS === "android") {
    await Notifications.setNotificationChannelAsync("groomx-bookings", {
      name: "GroomX bookings",
      importance: 4,
      vibrationPattern: [0, 250, 250, 250],
    });
  }
  const permission = await Notifications.requestPermissionsAsync();
  if (!permission.granted) return null;
  const projectId =
    Constants.expoConfig?.extra?.eas?.projectId ??
    Constants.easConfig?.projectId;
  const token = await Notifications.getExpoPushTokenAsync(
    projectId ? { projectId: String(projectId) } : undefined,
  );
  await apiRequest<{ ok: true }>("/push-tokens", {
    method: "POST",
    headers: {
      "content-type": "application/json",
      authorization: `Bearer ${supabaseAccessToken}`,
    },
    body: JSON.stringify({
      expoPushToken: token.data,
      role,
    }),
  }, {
    operation: "register device notifications",
    fallback: "Could not register notifications on this device.",
  });
  return token.data;
}

export function getCustomerNotifications(token: string): Promise<{ notifications: GroomXNotification[] }> {
  return apiRequest<{ notifications: GroomXNotification[] }>("/customer/notifications", {
    headers: { authorization: `Bearer ${token}` },
  }, {
    operation: "load customer notifications",
    fallback: "Could not load your notifications.",
  });
}

export function getPartnerNotifications(token: string): Promise<{ notifications: GroomXNotification[] }> {
  return apiRequest<{ notifications: GroomXNotification[] }>("/partner/notifications", {
    headers: { authorization: `Bearer ${token}` },
  }, {
    operation: "load partner notifications",
    fallback: "Could not load your notifications.",
  });
}

export function markCustomerNotificationsRead(
  token: string,
  notificationIds: string[],
): Promise<{ ok: true }> {
  return apiRequest<{ ok: true }>("/customer/notifications", {
    method: "PATCH",
    headers: {
      "content-type": "application/json",
      authorization: `Bearer ${token}`,
    },
    body: JSON.stringify({ notificationIds }),
  }, {
    operation: "update customer notifications",
    fallback: "Could not update notifications.",
  });
}

export function markPartnerNotificationsRead(
  token: string,
  notificationIds: string[],
): Promise<{ ok: true }> {
  return apiRequest<{ ok: true }>("/partner/notifications", {
    method: "PATCH",
    headers: {
      "content-type": "application/json",
      authorization: `Bearer ${token}`,
    },
    body: JSON.stringify({ notificationIds }),
  }, {
    operation: "update partner notifications",
    fallback: "Could not update notifications.",
  });
}
