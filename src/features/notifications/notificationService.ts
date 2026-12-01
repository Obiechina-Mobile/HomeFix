import { supabase } from "../../lib/supabase";
import { getFriendlyBackendError } from "../../utils/backend-error";
import { isNotificationSubscriptionFailure } from "./notificationRuntime";

export type HomeFixNotification = {
  id: string;
  type: string;
  title: string;
  body: string;
  createdAt: string;
  readAt: string | null;
  bookingId: string | null;
  conversationId: string | null;
};

type NotificationRow = {
  id: string;
  notification_type: string;
  title: string;
  body: string;
  created_at: string;
  read_at: string | null;
  booking_id: string | null;
  conversation_id: string | null;
};

let nextNotificationChannelId = 0;

export async function listNotifications() {
  const {
    data: { user },
    error: authError,
  } = await supabase.auth.getUser();
  if (authError) {
    throw new Error(
      getFriendlyBackendError(
        authError,
        "Your account could not be verified.",
        "notification user lookup",
      ),
    );
  }
  if (!user) throw new Error("Sign in to view notifications.");

  const { data, error } = await supabase
    .from("notifications")
    .select(
      "id,notification_type,title,body,created_at,read_at,booking_id,conversation_id",
    )
    .eq("user_id", user.id)
    .order("created_at", { ascending: false })
    .limit(50);
  if (error) {
    throw new Error(
      getFriendlyBackendError(
        error,
        "Notifications could not be loaded.",
        "notifications query",
      ),
    );
  }
  return ((data ?? []) as NotificationRow[]).map((row): HomeFixNotification => ({
    id: row.id,
    type: row.notification_type,
    title: row.title,
    body: row.body,
    createdAt: row.created_at,
    readAt: row.read_at,
    bookingId: row.booking_id,
    conversationId: row.conversation_id,
  }));
}

export async function loadUnreadNotificationCount(userId: string) {
  const { count, error } = await supabase
    .from("notifications")
    .select("id", { count: "exact", head: true })
    .eq("user_id", userId)
    .is("read_at", null);
  if (error) {
    throw new Error(
      getFriendlyBackendError(error, "Unread notifications could not be loaded."),
    );
  }
  return count ?? 0;
}

export async function markNotificationRead(notificationId: string) {
  const { data, error } = await supabase.rpc("mark_notification_read", {
    p_notification_id: notificationId,
  });
  if (error) {
    throw new Error(
      getFriendlyBackendError(error, "Notification could not be marked as read."),
    );
  }
  if (data !== true) throw new Error("This notification is no longer available.");
}

export async function markAllNotificationsRead() {
  const { error } = await supabase.rpc("mark_all_notifications_read");
  if (error) {
    throw new Error(
      getFriendlyBackendError(error, "Notifications could not be marked as read."),
    );
  }
}

export function subscribeToNotifications(
  userId: string,
  onChange: () => void,
  onSubscriptionError: () => void,
) {
  const channel = supabase
    .channel(`notifications:${userId}:${++nextNotificationChannelId}`)
    .on(
      "postgres_changes",
      {
        event: "*",
        schema: "public",
        table: "notifications",
        filter: `user_id=eq.${userId}`,
      },
      () => {
        try {
          onChange();
        } catch {
          onSubscriptionError();
        }
      },
    );

  try {
    return channel.subscribe((status) => {
      if (isNotificationSubscriptionFailure(status)) onSubscriptionError();
    });
  } catch {
    onSubscriptionError();
    return channel;
  }
}
