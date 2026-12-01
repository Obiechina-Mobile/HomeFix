import { useEffect, useState } from "react";
import { router, type Href } from "expo-router";
import { Pressable, Text, View } from "react-native";
import { supabase } from "../../lib/supabase";
import {
  loadUnreadNotificationCount,
  subscribeToNotifications,
} from "../../features/notifications/notificationService";
import { runNotificationRefresh } from "../../features/notifications/notificationRuntime";

type Props = {
  role: "customer" | "provider";
  enabled: boolean;
};

export function NotificationBell({ role, enabled }: Props) {
  const [unreadCount, setUnreadCount] = useState(0);
  const [badgeError, setBadgeError] = useState(false);

  useEffect(() => {
    let active = true;
    let channel: ReturnType<typeof supabase.channel> | undefined;
    if (!enabled) {
      return () => {
        active = false;
      };
    }

    void supabase.auth.getUser().then(async ({ data, error }) => {
      if (error) throw error;
      if (!data.user) throw new Error("An authenticated account is required.");
      if (!active) return;
      const refresh = async () => {
        const count = await loadUnreadNotificationCount(data.user.id);
        if (active) {
          setUnreadCount(count);
          setBadgeError(false);
        }
      };
      channel = subscribeToNotifications(data.user.id, () => {
        void runNotificationRefresh(refresh, () => {
          if (active) setBadgeError(true);
        });
      }, () => {
        if (active) setBadgeError(true);
      });
      await refresh();
    }).catch((error: unknown) => {
      if (active) {
        console.error("Could not load notification badge.", error);
        setBadgeError(true);
      }
    });

    return () => {
      active = false;
      if (channel) void supabase.removeChannel(channel);
    };
  }, [enabled]);

  if (!enabled) return null;

  function openNotifications() {
    if (role === "customer") {
      router.push("/(customer)/notifications" as Href);
    } else {
      router.push("/(provider)/notifications" as Href);
    }
  }

  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={
        badgeError
          ? "Notifications, unread count unavailable"
          : `Notifications${unreadCount ? `, ${unreadCount} unread` : ""}`
      }
      onPress={openNotifications}
      className="relative min-h-10 min-w-10 items-center justify-center rounded-full border border-homefix-border bg-homefix-surface"
    >
      <Text className="text-lg text-homefix-navy">🔔</Text>
      {badgeError ? (
        <View className="absolute -right-1 -top-1 min-h-5 min-w-5 items-center justify-center rounded-full bg-homefix-error px-1">
          <Text className="text-[10px] font-bold text-homefix-surface">!</Text>
        </View>
      ) : unreadCount > 0 ? (
        <View className="absolute -right-1 -top-1 min-h-5 min-w-5 items-center justify-center rounded-full bg-homefix-error px-1">
          <Text className="text-[10px] font-bold text-homefix-surface">
            {unreadCount > 99 ? "99+" : unreadCount}
          </Text>
        </View>
      ) : null}
    </Pressable>
  );
}
