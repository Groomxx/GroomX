import { Platform } from "react-native";
import * as Notifications from "expo-notifications";
import Constants from "expo-constants";
import { apiRequest } from "./api";
import { getSupabaseClient } from "./supabase";
import type { RealtimeChannel } from "@supabase/supabase-js";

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

type NotificationSubscription = {
  channel: RealtimeChannel;
  subscribers: Set<() => void>;
  cleanupTimer: ReturnType<typeof setTimeout> | null;
};

const notificationSubscriptions = new Map<string, NotificationSubscription>();

export function subscribeGroomXNotifications(
  recipientUserId: string,
  onChange: () => void,
): () => void {
  const supabase = getSupabaseClient();
  if (!supabase) return () => undefined;
  const channelName = `groomx-notifications-${recipientUserId}`;
  let subscription = notificationSubscriptions.get(channelName);

  if (!subscription) {
    const channel = supabase.channel(channelName);
    subscription = {
      channel,
      subscribers: new Set(),
      cleanupTimer: null,
    };
    notificationSubscriptions.set(channelName, subscription);

    channel
      .on(
        "postgres_changes",
        {
          event: "*",
          schema: "public",
          table: "notifications",
          filter: `recipient_user_id=eq.${recipientUserId}`,
        },
        () => {
          subscription?.subscribers.forEach((subscriber) => subscriber());
        },
      )
      .subscribe((status) => {
        if (status === "CHANNEL_ERROR" || status === "TIMED_OUT") {
          console.warn("GroomX notification realtime channel unavailable.", {
            channel: channelName,
            status,
          });
        } else if (status === "CLOSED") {
          console.warn("GroomX notification realtime channel closed.", {
            channel: channelName,
          });
        }
      });
  }

  if (subscription.cleanupTimer) {
    clearTimeout(subscription.cleanupTimer);
    subscription.cleanupTimer = null;
  }
  subscription.subscribers.add(onChange);
  let released = false;

  return () => {
    if (released) return;
    released = true;
    subscription?.subscribers.delete(onChange);
    if (!subscription || subscription.subscribers.size > 0) return;

    subscription.cleanupTimer = setTimeout(() => {
      if (subscription?.subscribers.size !== 0) return;
      notificationSubscriptions.delete(channelName);
      void supabase.removeChannel(subscription.channel).catch((reason: unknown) => {
        console.warn("Could not clean up the GroomX notification realtime channel.", {
          channel: channelName,
          errorName: reason instanceof Error ? reason.name : "unknown",
        });
      });
    }, 100);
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

export async function deactivateGroomXPushToken(
  supabaseAccessToken: string,
  role: "customer" | "partner",
): Promise<void> {
  const projectId =
    Constants.expoConfig?.extra?.eas?.projectId ??
    Constants.easConfig?.projectId;
  const token = await Notifications.getExpoPushTokenAsync(
    projectId ? { projectId: String(projectId) } : undefined,
  );
  await apiRequest<{ ok: true }>("/push-tokens", {
    method: "DELETE",
    headers: {
      "content-type": "application/json",
      authorization: `Bearer ${supabaseAccessToken}`,
    },
    body: JSON.stringify({ expoPushToken: token.data, role }),
  }, {
    operation: "deactivate device notifications",
    fallback: "Could not deactivate notifications on this device.",
  });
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

export function markAllCustomerNotificationsRead(token: string): Promise<{ ok: true }> {
  return apiRequest<{ ok: true }>("/customer/notifications", {
    method: "PATCH",
    headers: { "content-type": "application/json", authorization: `Bearer ${token}` },
    body: JSON.stringify({ markAll: true }),
  }, {
    operation: "mark all customer notifications read",
    fallback: "Could not mark notifications as read.",
  });
}

export function markAllPartnerNotificationsRead(token: string): Promise<{ ok: true }> {
  return apiRequest<{ ok: true }>("/partner/notifications", {
    method: "PATCH",
    headers: { "content-type": "application/json", authorization: `Bearer ${token}` },
    body: JSON.stringify({ markAll: true }),
  }, {
    operation: "mark all partner notifications read",
    fallback: "Could not mark notifications as read.",
  });
}

export function deleteCustomerNotification(token: string, notificationId: string): Promise<{ ok: true }> {
  return apiRequest<{ ok: true }>("/customer/notifications", {
    method: "DELETE",
    headers: { "content-type": "application/json", authorization: `Bearer ${token}` },
    body: JSON.stringify({ notificationId }),
  }, {
    operation: "delete customer notification",
    fallback: "Could not delete the notification.",
  });
}

export function deletePartnerNotification(token: string, notificationId: string): Promise<{ ok: true }> {
  return apiRequest<{ ok: true }>("/partner/notifications", {
    method: "DELETE",
    headers: { "content-type": "application/json", authorization: `Bearer ${token}` },
    body: JSON.stringify({ notificationId }),
  }, {
    operation: "delete partner notification",
    fallback: "Could not delete the notification.",
  });
}
