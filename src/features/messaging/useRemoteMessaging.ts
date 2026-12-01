import { useCallback, useEffect, useState } from "react";
import { supabase } from "../../lib/supabase";
import {
  listRemoteConversations,
  listRemoteMessages,
  markRemoteConversationRead,
  removeMessagingChannel,
  subscribeToRemoteConversation,
  subscribeToRemoteConversationList,
  type RemoteConversation,
  type RemoteMessage,
} from "./messagingService";

type LoadStatus = "loading" | "ready" | "error";

export function useRemoteConversationList(
  participant: "customer" | "provider",
  enabled: boolean,
) {
  const [conversations, setConversations] = useState<RemoteConversation[]>([]);
  const [status, setStatus] = useState<LoadStatus>(enabled ? "loading" : "ready");
  const [error, setError] = useState("");

  const reload = useCallback(async () => {
    if (!enabled) return;
    setStatus("loading");
    setError("");
    try {
      const next = await listRemoteConversations();
      setConversations(next);
      setStatus("ready");
    } catch (loadError) {
      setStatus("error");
      setError(
        loadError instanceof Error
          ? loadError.message
          : "Conversations could not be loaded.",
      );
    }
  }, [enabled]);

  useEffect(() => {
    if (!enabled) {
      return;
    }
    let active = true;
    let channel: ReturnType<typeof supabase.channel> | undefined;
    void supabase.auth.getUser().then(async ({ data, error: authError }) => {
      if (authError) throw authError;
      if (!data.user) throw new Error("Sign in to load conversations.");
      if (!active) return;
      setStatus("loading");
      const column = participant === "customer" ? "customer_id" : "provider_id";
      channel = subscribeToRemoteConversationList(
        column,
        data.user.id,
        () => {
          if (active) void reload();
        },
      );
      await reload();
    }).catch((loadError: unknown) => {
      if (!active) return;
      setStatus("error");
      setError(
        loadError instanceof Error
          ? loadError.message
          : "Conversations could not be loaded.",
      );
    });
    return () => {
      active = false;
      if (channel) removeMessagingChannel(channel);
    };
  }, [enabled, participant, reload]);

  return {
    conversations: enabled ? conversations : [],
    status: enabled ? status : "ready",
    error,
    reload,
  };
}

export function useRemoteChat(conversationId: string, enabled: boolean) {
  const [conversation, setConversation] = useState<RemoteConversation | null>(
    null,
  );
  const [messages, setMessages] = useState<RemoteMessage[]>([]);
  const [currentUserId, setCurrentUserId] = useState("");
  const [status, setStatus] = useState<LoadStatus>(enabled ? "loading" : "ready");
  const [error, setError] = useState("");

  const reload = useCallback(async () => {
    if (!enabled || !conversationId) return;
    try {
      const [nextConversations, nextMessages] = await Promise.all([
        listRemoteConversations(),
        listRemoteMessages(conversationId),
      ]);
      const currentConversation =
        nextConversations.find((item) => item.id === conversationId) ?? null;
      if (!currentConversation) {
        throw new Error("This conversation is unavailable to your account.");
      }
      setConversation(currentConversation);
      setMessages(nextMessages);
      setStatus("ready");
      setError("");
      await markRemoteConversationRead(conversationId);
    } catch (loadError) {
      setStatus("error");
      setError(
        loadError instanceof Error
          ? loadError.message
          : "Conversation could not be loaded.",
      );
    }
  }, [conversationId, enabled]);

  useEffect(() => {
    if (!enabled || !conversationId) {
      return;
    }
    let active = true;
    let channel: ReturnType<typeof supabase.channel> | undefined;
    void supabase.auth.getUser().then(async ({ data, error: authError }) => {
      if (authError) throw authError;
      if (!data.user) throw new Error("Sign in to open this conversation.");
      if (!active) return;
      setStatus("loading");
      setCurrentUserId(data.user.id);
      channel = subscribeToRemoteConversation(conversationId, () => {
        if (active) void reload();
      });
      await reload();
    }).catch((loadError: unknown) => {
      if (!active) return;
      setStatus("error");
      setError(
        loadError instanceof Error
          ? loadError.message
          : "Conversation could not be loaded.",
      );
    });
    return () => {
      active = false;
      if (channel) removeMessagingChannel(channel);
    };
  }, [conversationId, enabled, reload]);

  return {
    conversation: enabled ? conversation : null,
    messages: enabled ? messages : [],
    currentUserId,
    status: enabled ? status : "ready",
    error,
    reload,
  };
}
