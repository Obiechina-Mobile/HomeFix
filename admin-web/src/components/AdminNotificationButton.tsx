import { Bell } from "lucide-react";
import { useCallback, useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import { supabase } from "../lib/supabase";

type AdminNotification = {
  id: string;
  title: string;
  body: string;
  created_at: string;
  read_at: string | null;
  booking_id: string | null;
  conversation_id: string | null;
};

export function AdminNotificationButton() {
  const navigate = useNavigate();
  const [userId, setUserId] = useState("");
  const [items, setItems] = useState<AdminNotification[]>([]);
  const [unreadCount, setUnreadCount] = useState(0);
  const [isOpen, setIsOpen] = useState(false);
  const [error, setError] = useState("");

  const reload = useCallback(async (accountId: string) => {
    const [{ data, error: listError }, { count, error: countError }] =
      await Promise.all([
        supabase
          .from("notifications")
          .select("id,title,body,created_at,read_at,booking_id,conversation_id")
          .eq("user_id", accountId)
          .order("created_at", { ascending: false })
          .limit(6),
        supabase
          .from("notifications")
          .select("id", { count: "exact", head: true })
          .eq("user_id", accountId)
          .is("read_at", null),
      ]);
    if (listError) throw listError;
    if (countError) throw countError;
    setItems((data ?? []) as AdminNotification[]);
    setUnreadCount(count ?? 0);
    setError("");
  }, []);

  useEffect(() => {
    let active = true;
    let channel: ReturnType<typeof supabase.channel> | undefined;
    void supabase.auth.getUser().then(async ({ data, error: authError }) => {
      if (authError) throw authError;
      if (!data.user) throw new Error("Admin session is unavailable.");
      if (!active) return;
      setUserId(data.user.id);
      channel = supabase
        .channel(`admin-notifications:${data.user.id}`)
        .on(
          "postgres_changes",
          {
            event: "*",
            schema: "public",
            table: "notifications",
            filter: `user_id=eq.${data.user.id}`,
          },
          () => {
            void reload(data.user.id).catch((loadError: unknown) => {
              if (active) {
                setError(
                  loadError instanceof Error
                    ? loadError.message
                    : "Notifications could not be refreshed.",
                );
              }
            });
          },
        )
        .subscribe();
      await reload(data.user.id);
    }).catch((loadError: unknown) => {
      if (active) {
        setError(
          loadError instanceof Error
            ? loadError.message
            : "Notifications could not be loaded.",
        );
      }
    });
    return () => {
      active = false;
      if (channel) void supabase.removeChannel(channel);
    };
  }, [reload]);

  async function openNotification(item: AdminNotification) {
    try {
      if (!item.read_at) {
        const { error: updateError } = await supabase.rpc(
          "mark_notification_read",
          { p_notification_id: item.id },
        );
        if (updateError) throw updateError;
      }
      if (item.booking_id) navigate(`/admin/bookings/${item.booking_id}`);
      else if (item.conversation_id) navigate("/admin/conversations");
      setIsOpen(false);
      if (userId) await reload(userId);
    } catch (markError) {
      setError(
        markError instanceof Error
          ? markError.message
          : "Notification could not be opened.",
      );
    }
  }

  async function markAllRead() {
    const { error: markError } = await supabase.rpc(
      "mark_all_notifications_read",
    );
    if (markError) {
      setError(markError.message);
      return;
    }
    if (userId) await reload(userId);
  }

  return (
    <div className="relative">
      <button
        type="button"
        aria-label={`Notifications${unreadCount ? `, ${unreadCount} unread` : ""}`}
        aria-expanded={isOpen}
        onClick={() => setIsOpen((open) => !open)}
        className="relative rounded-lg p-2 text-slate-500 hover:bg-slate-100"
      >
        <Bell size={19} strokeWidth={1.8} />
        {unreadCount ? (
          <span className="absolute -right-1 -top-1 flex h-4 min-w-4 items-center justify-center rounded-full bg-rose-600 px-1 text-[9px] font-bold text-white">
            {unreadCount > 99 ? "99+" : unreadCount}
          </span>
        ) : null}
      </button>
      {isOpen ? (
        <section
          aria-label="Admin notifications"
          className="absolute right-0 top-12 z-50 w-[min(360px,calc(100vw-24px))] overflow-hidden rounded-xl border border-slate-200 bg-white shadow-xl"
        >
          <header className="flex items-center justify-between border-b border-slate-100 px-4 py-3">
            <h2 className="text-xs font-semibold text-slate-900">Notifications</h2>
            {unreadCount ? (
              <button
                type="button"
                onClick={() => void markAllRead()}
                className="text-[10px] font-semibold text-blue-700"
              >
                Mark all read
              </button>
            ) : null}
          </header>
          {error ? (
            <p role="alert" className="px-4 py-3 text-xs text-rose-700">
              {error}
            </p>
          ) : null}
          {items.length ? (
            <div className="max-h-[360px] overflow-y-auto divide-y divide-slate-100">
              {items.map((item) => (
                <button
                  type="button"
                  key={item.id}
                  onClick={() => void openNotification(item)}
                  className="block w-full px-4 py-3 text-left hover:bg-slate-50"
                >
                  <span className="flex items-center justify-between gap-2 text-xs font-semibold text-slate-800">
                    {item.title}
                    {!item.read_at ? (
                      <span className="text-[9px] uppercase text-blue-700">New</span>
                    ) : null}
                  </span>
                  <span className="mt-1 block text-[11px] leading-4 text-slate-500">
                    {item.body}
                  </span>
                  <span className="mt-1 block text-[10px] text-slate-400">
                    {new Date(item.created_at).toLocaleString()}
                  </span>
                </button>
              ))}
            </div>
          ) : !error ? (
            <p className="px-4 py-6 text-center text-xs text-slate-500">
              No notifications yet.
            </p>
          ) : null}
        </section>
      ) : null}
    </div>
  );
}
