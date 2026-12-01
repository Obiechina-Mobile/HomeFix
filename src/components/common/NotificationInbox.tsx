import { useCallback, useEffect, useState } from "react";
import { router } from "expo-router";
import { Pressable, Text, View } from "react-native";
import { supabase } from "../../lib/supabase";
import { getFriendlyBackendError } from "../../utils/backend-error";
import {
  listNotifications,
  markAllNotificationsRead,
  markNotificationRead,
  subscribeToNotifications,
  type HomeFixNotification,
} from "../../features/notifications/notificationService";

type Props = {
  role: "customer" | "provider";
};

function formatCreatedAt(value: string) {
  const date = new Date(value);
  return Number.isNaN(date.getTime())
    ? "Date unavailable"
    : date.toLocaleString();
}

export function NotificationInbox({ role }: Props) {
  const [notifications, setNotifications] = useState<HomeFixNotification[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState("");
  const [subscriptionNotice, setSubscriptionNotice] = useState("");

  const reload = useCallback(async () => {
    setError("");
    try {
      setNotifications(await listNotifications());
    } catch (loadError) {
      setError(
        loadError instanceof Error
          ? loadError.message
          : "Notifications could not be loaded.",
      );
    } finally {
      setIsLoading(false);
    }
  }, []);

  useEffect(() => {
    let active = true;
    let channel: ReturnType<typeof supabase.channel> | undefined;
    void supabase.auth.getUser().then(async ({ data, error: authError }) => {
      if (authError) throw authError;
      if (!data.user) throw new Error("Sign in to view notifications.");
      if (!active) return;
      channel = subscribeToNotifications(data.user.id, () => {
        if (active) void reload();
      }, () => {
        if (active) {
          setSubscriptionNotice(
            "Live notification updates are unavailable. You can still refresh this inbox manually.",
          );
        }
      });
      await reload();
    }).catch((loadError: unknown) => {
      if (!active) return;
      setError(
        getFriendlyBackendError(
          loadError,
          "Notifications could not be loaded.",
        ),
      );
      setIsLoading(false);
    });
    return () => {
      active = false;
      if (channel) void supabase.removeChannel(channel);
    };
  }, [reload]);

  async function openNotification(notification: HomeFixNotification) {
    try {
      if (!notification.readAt) {
        await markNotificationRead(notification.id);
        setNotifications((current) =>
          current.map((item) =>
            item.id === notification.id
              ? { ...item, readAt: new Date().toISOString() }
              : item,
          ),
        );
      }
    } catch (markError) {
      setError(
        markError instanceof Error
          ? markError.message
          : "Notification could not be marked as read.",
      );
      return;
    }

    if (notification.conversationId) {
      router.push(
        role === "customer"
          ? {
              pathname: "/(customer)/messages/[conversationId]",
              params: { conversationId: notification.conversationId },
            }
          : {
              pathname: "/(provider)/messages/[conversationId]",
              params: { conversationId: notification.conversationId },
            },
      );
    } else if (notification.bookingId) {
      router.push(
        role === "customer"
          ? {
              pathname: "/(customer)/bookings/[bookingId]",
              params: { bookingId: notification.bookingId },
            }
          : {
              pathname: "/(provider)/jobs/[jobId]",
              params: { jobId: notification.bookingId },
            },
      );
    }
  }

  async function readAll() {
    setError("");
    try {
      await markAllNotificationsRead();
      const readAt = new Date().toISOString();
      setNotifications((current) =>
        current.map((item) => ({ ...item, readAt: item.readAt ?? readAt })),
      );
    } catch (markError) {
      setError(
        markError instanceof Error
          ? markError.message
          : "Notifications could not be marked as read.",
      );
    }
  }

  const unreadCount = notifications.filter((item) => !item.readAt).length;
  return (
    <View className="gap-3">
      {unreadCount ? (
        <Pressable
          accessibilityRole="button"
          onPress={() => void readAll()}
          className="self-end rounded-full border border-homefix-border bg-homefix-surface px-3 py-2"
        >
          <Text className="text-xs font-bold text-homefix-primary">
            Mark all as read
          </Text>
        </Pressable>
      ) : null}
      {error ? (
        <View className="gap-2">
          <Text accessibilityRole="alert" className="text-sm text-homefix-error">
            {error}
          </Text>
          <Pressable onPress={() => void reload()}>
            <Text className="text-sm font-bold text-homefix-primary">Retry</Text>
          </Pressable>
        </View>
      ) : null}
      {subscriptionNotice ? (
        <Text accessibilityRole="alert" className="text-xs text-homefix-muted">
          {subscriptionNotice}
        </Text>
      ) : null}
      {isLoading ? (
        <Text className="py-6 text-center text-sm text-homefix-muted">
          Loading notifications...
        </Text>
      ) : null}
      {!isLoading && !error && !notifications.length ? (
        <Text className="py-8 text-center text-sm text-homefix-muted">
          You are all caught up. New booking, verification, and message updates will appear here.
        </Text>
      ) : null}
      {notifications.map((notification) => (
        <Pressable
          key={notification.id}
          accessibilityRole="button"
          onPress={() => void openNotification(notification)}
          className={`rounded-homefix-lg border p-4 ${
            notification.readAt
              ? "border-homefix-border bg-homefix-surface"
              : "border-homefix-primary bg-homefix-primary-soft"
          }`}
        >
          <View className="flex-row items-start justify-between gap-3">
            <Text className="flex-1 text-sm font-bold text-homefix-navy">
              {notification.title}
            </Text>
            {!notification.readAt ? (
              <Text className="text-[10px] font-bold text-homefix-primary">
                NEW
              </Text>
            ) : null}
          </View>
          <Text className="mt-1 text-sm leading-5 text-homefix-muted">
            {notification.body}
          </Text>
          <Text className="mt-2 text-[10px] text-homefix-muted">
            {formatCreatedAt(notification.createdAt)}
          </Text>
        </Pressable>
      ))}
    </View>
  );
}
