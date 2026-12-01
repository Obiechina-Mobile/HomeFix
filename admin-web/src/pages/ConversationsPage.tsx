import { MessageSquareText, RefreshCw } from "lucide-react";
import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { EmptyState } from "../components/EmptyState";
import { PageTitle } from "../components/PageTitle";
import {
  loadAdminConversations,
  setAdminConversationStatus,
  subscribeToAdminConversations,
  type AdminConversation,
} from "../lib/adminOverview";
import { supabase } from "../lib/supabase";

function formatTime(value: string) {
  const date = new Date(value);
  return Number.isNaN(date.getTime())
    ? "Unavailable"
    : new Intl.DateTimeFormat("en-GB", {
        dateStyle: "medium",
        timeStyle: "short",
      }).format(date);
}

export function ConversationsPage() {
  const [conversations, setConversations] = useState<AdminConversation[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [busyId, setBusyId] = useState("");
  const [refreshAttempt, setRefreshAttempt] = useState(0);

  useEffect(() => {
    let active = true;
    setError("");
    setIsLoading(true);
    void loadAdminConversations()
      .then((result) => {
        if (active) setConversations(result);
      })
      .catch((loadError: unknown) => {
        if (active) {
          setError(
            loadError instanceof Error
              ? loadError.message
              : "Conversation records could not be loaded.",
          );
        }
      })
      .finally(() => {
        if (active) setIsLoading(false);
      });
    return () => {
      active = false;
    };
  }, [refreshAttempt]);

  async function changeStatus(conversation: AdminConversation) {
    const nextStatus = conversation.admin_status === "open" ? "resolved" : "open";
    setBusyId(conversation.id);
    setError("");
    setNotice("");
    try {
      await setAdminConversationStatus(conversation.id, nextStatus);
      setNotice(`Conversation marked ${nextStatus}.`);
      setRefreshAttempt((attempt) => attempt + 1);
    } catch (statusError) {
      setError(
        statusError instanceof Error
          ? statusError.message
          : "Conversation status could not be updated.",
      );
    } finally {
      setBusyId("");
    }
  }

  useEffect(() => {
    const channel = subscribeToAdminConversations(() => {
      setRefreshAttempt((attempt) => attempt + 1);
    });
    return () => {
      void supabase.removeChannel(channel);
    };
  }, []);

  return (
    <div className="space-y-6">
      <PageTitle
        section="HomeFix / Conversations"
        title="Conversation records"
        description="Authorized metadata only. Message contents remain private to the assigned customer and provider."
        action={
          <button
            type="button"
            onClick={() => setRefreshAttempt((attempt) => attempt + 1)}
            className="inline-flex h-9 items-center gap-2 rounded-lg border border-slate-200 bg-white px-3 text-xs font-semibold text-slate-700 hover:bg-slate-50"
          >
            <RefreshCw size={14} /> Refresh
          </button>
        }
      />
      {error ? (
        <div role="alert" className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-xs text-rose-900">
          {error}
        </div>
      ) : null}
      {notice ? (
        <div role="status" className="rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-xs text-emerald-900">
          {notice}
        </div>
      ) : null}
      {isLoading ? (
        <div role="status" className="rounded-xl border bg-white p-8 text-center text-sm text-slate-500">
          Loading conversation records...
        </div>
      ) : !error && !conversations.length ? (
        <EmptyState
          icon={MessageSquareText}
          title="No conversations yet"
          description="Customer-provider conversation records will appear here."
        />
      ) : null}
      {conversations.length ? (
        <div className="overflow-hidden rounded-2xl border border-slate-200 bg-white">
          <div className="overflow-x-auto">
            <table className="w-full min-w-[760px] text-left">
              <thead className="bg-slate-50 text-[10px] uppercase tracking-wide text-slate-500">
                <tr>
                  <th className="px-4 py-3 font-semibold">Conversation</th>
                  <th className="px-4 py-3 font-semibold">Customer</th>
                  <th className="px-4 py-3 font-semibold">Provider</th>
                  <th className="px-4 py-3 font-semibold">Linked booking</th>
                  <th className="px-4 py-3 font-semibold">Last activity</th>
                  <th className="px-4 py-3 font-semibold">Status</th>
                  <th className="px-4 py-3 text-right font-semibold">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-xs text-slate-700">
                {conversations.map((conversation) => (
                  <tr key={conversation.id}>
                    <td className="px-4 py-3 font-mono">{conversation.id}</td>
                    <td className="px-4 py-3">
                      <p className="font-medium">{conversation.customer_name}</p>
                      <p className="mt-1 font-mono text-[10px] text-slate-500">{conversation.customer_id}</p>
                    </td>
                    <td className="px-4 py-3">
                      <p className="font-medium">{conversation.provider_name}</p>
                      {conversation.provider_business_name ? (
                        <p className="mt-1 text-[10px] text-slate-500">{conversation.provider_business_name}</p>
                      ) : null}
                      <p className="mt-1 font-mono text-[10px] text-slate-500">{conversation.provider_id}</p>
                    </td>
                    <td className="px-4 py-3">
                      {conversation.booking_id ? (
                        <Link
                          to={`/admin/bookings/${conversation.booking_id}`}
                          className="font-semibold text-blue-700 hover:underline"
                        >
                          View booking
                        </Link>
                      ) : (
                        "Direct conversation"
                      )}
                    </td>
                    <td className="px-4 py-3">{formatTime(conversation.last_message_at)}</td>
                    <td className="px-4 py-3">
                      <span className={conversation.admin_status === "open" ? "rounded-full bg-emerald-50 px-2.5 py-1 text-[10px] font-semibold text-emerald-800" : "rounded-full bg-slate-100 px-2.5 py-1 text-[10px] font-semibold text-slate-700"}>
                        {conversation.admin_status}
                      </span>
                    </td>
                    <td className="px-4 py-3 text-right">
                      <button
                        type="button"
                        disabled={busyId === conversation.id}
                        onClick={() => void changeStatus(conversation)}
                        className="rounded-lg border border-slate-200 px-2.5 py-1.5 text-[10px] font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-50"
                      >
                        {busyId === conversation.id
                          ? "Saving…"
                          : conversation.admin_status === "open"
                            ? "Resolve"
                            : "Reopen"}
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      ) : null}
    </div>
  );
}
