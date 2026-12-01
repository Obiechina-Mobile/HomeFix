import { File } from "expo-file-system";
import { supabase } from "../../lib/supabase";
import { getFriendlyBackendError } from "../../utils/backend-error";
import { createBookingRequestId } from "../bookings/bookingDomain";

const providerMediaBucket = "homefix-provider-media";
const messageMediaBucket = "homefix-message-media";
const signedUrlLifetimeSeconds = 60 * 60;
const maxMessageImageBytes = 10 * 1024 * 1024;
const allowedMessageImageTypes = new Map([
  ["image/jpeg", "jpg"],
  ["image/png", "png"],
  ["image/webp", "webp"],
]);

export type MessageAttachmentAsset = {
  uri: string;
  mimeType?: string | null;
  fileName?: string | null;
  fileSize?: number | null;
};

export type RemoteConversation = {
  id: string;
  customerId: string;
  providerId: string;
  bookingId?: string;
  peerName: string;
  peerImageUrl: string;
  lastMessage: string;
  lastMessageAt: string;
  unreadCount: number;
};

export type RemoteMessage = {
  id: string;
  senderId: string;
  text: string;
  sentAt: string;
  readAt: string | null;
  attachmentUrl: string | null;
};

type ConversationRow = {
  conversation_id: string;
  customer_id: string;
  provider_id: string;
  booking_id: string | null;
  peer_name: string;
  peer_image_path: string | null;
  last_message: string | null;
  last_message_at: string;
  unread_count: number;
};

type MessageRow = {
  id: string;
  sender_id: string;
  body: string;
  created_at: string;
  read_at: string | null;
  attachment_path: string | null;
};

function throwOnError(
  error: unknown,
  fallback: string,
  operation = "messaging request",
) {
  if (error) {
    throw new Error(getFriendlyBackendError(error, fallback, operation));
  }
}

async function signedProviderImage(path: string | null) {
  if (!path) return "";
  if (/^https?:\/\//i.test(path)) return path;
  const { data, error } = await supabase.storage
    .from(providerMediaBucket)
    .createSignedUrl(path, signedUrlLifetimeSeconds);
  throwOnError(error, "Provider image could not be loaded.");
  if (!data) throw new Error("Provider image could not be loaded.");
  return data.signedUrl;
}

async function signedMessageImage(path: string | null) {
  if (!path) return null;
  const { data, error } = await supabase.storage
    .from(messageMediaBucket)
    .createSignedUrl(path, signedUrlLifetimeSeconds);
  throwOnError(error, "Message attachment could not be loaded.");
  if (!data) throw new Error("Message attachment could not be loaded.");
  return data.signedUrl;
}

function getMessageImageType(asset: MessageAttachmentAsset) {
  const mimeType = asset.mimeType?.toLowerCase();
  if (mimeType) {
    const explicitExtension = allowedMessageImageTypes.get(mimeType);
    if (!explicitExtension) {
      throw new Error("Choose a JPEG, PNG, or WebP image.");
    }
    return { mimeType, extension: explicitExtension };
  }
  const extension = (asset.fileName ?? asset.uri).split(".").pop()?.toLowerCase();
  const mimeTypeByExtension: Record<string, string> = {
    jpg: "image/jpeg",
    jpeg: "image/jpeg",
    png: "image/png",
    webp: "image/webp",
  };
  const inferred = extension ? mimeTypeByExtension[extension] : undefined;
  if (!inferred) {
    throw new Error("Choose a JPEG, PNG, or WebP image.");
  }
  const inferredExtension = allowedMessageImageTypes.get(inferred);
  if (!inferredExtension) throw new Error("Choose a JPEG, PNG, or WebP image.");
  return { mimeType: inferred, extension: inferredExtension };
}

export async function listRemoteConversations(): Promise<RemoteConversation[]> {
  const { data, error } = await supabase.rpc("list_my_conversations");
  throwOnError(error, "Conversations could not be loaded.", "conversation list RPC");
  const rows = (data ?? []) as ConversationRow[];
  return Promise.all(
    rows.map(async (row) => ({
      id: row.conversation_id,
      customerId: row.customer_id,
      providerId: row.provider_id,
      bookingId: row.booking_id ?? undefined,
      peerName: row.peer_name,
      peerImageUrl: await signedProviderImage(row.peer_image_path),
      lastMessage: row.last_message ?? "",
      lastMessageAt: row.last_message_at,
      unreadCount: Number(row.unread_count ?? 0),
    })),
  );
}

export async function listRemoteMessages(
  conversationId: string,
): Promise<RemoteMessage[]> {
  const { data, error } = await supabase
    .from("conversation_messages")
    .select("id,sender_id,body,created_at,read_at,attachment_path")
    .eq("conversation_id", conversationId)
    .order("created_at", { ascending: true })
    .order("id", { ascending: true });
  throwOnError(error, "Messages could not be loaded.");
  return Promise.all(
    ((data ?? []) as MessageRow[]).map(async (row) => ({
      id: row.id,
      senderId: row.sender_id,
      text: row.body,
      sentAt: row.created_at,
      readAt: row.read_at,
      attachmentUrl: await signedMessageImage(row.attachment_path),
    })),
  );
}

export async function createRemoteConversation(
  providerId: string,
  bookingId?: string,
) {
  const { data, error } = await supabase.rpc("create_customer_conversation", {
    p_provider_id: providerId,
    p_booking_id: bookingId ?? null,
  });
  throwOnError(error, "Conversation could not be started.");
  if (typeof data !== "string") {
    throw new Error("Conversation could not be started: the server returned no ID.");
  }
  return data;
}

export async function sendRemoteMessage(
  conversationId: string,
  body: string,
  attachment?: MessageAttachmentAsset,
) {
  if (!attachment) {
    const { error } = await supabase.rpc("send_conversation_message", {
      p_conversation_id: conversationId,
      p_body: body,
    });
    throwOnError(error, "Message could not be sent.");
    return;
  }

  const {
    data: { user },
    error: userError,
  } = await supabase.auth.getUser();
  throwOnError(userError, "Your account could not be verified.");
  if (!user) throw new Error("Sign in to send an image attachment.");

  const { mimeType, extension } = getMessageImageType(attachment);
  const file = new File(attachment.uri);
  const fileSize = attachment.fileSize ?? file.size;
  if (!fileSize || fileSize <= 0) {
    throw new Error("The selected image size could not be verified.");
  }
  if (fileSize > maxMessageImageBytes) {
    throw new Error("Choose an image smaller than 10 MB.");
  }

  const attachmentPath =
    `${user.id}/${conversationId}/${createBookingRequestId()}.${extension}`;
  const { error: uploadError } = await supabase.storage
    .from(messageMediaBucket)
    .upload(attachmentPath, await file.arrayBuffer(), {
      contentType: mimeType,
      upsert: false,
    });
  throwOnError(uploadError, "Message image could not be uploaded.");

  try {
    const { error: sendError } = await supabase.rpc(
      "send_conversation_message_with_attachment",
      {
        p_conversation_id: conversationId,
        p_body: body,
        p_attachment_path: attachmentPath,
      },
    );
    throwOnError(sendError, "Message could not be sent.");
  } catch (sendError) {
    const { error: cleanupError } = await supabase.storage
      .from(messageMediaBucket)
      .remove([attachmentPath]);
    if (cleanupError) {
      const sendMessage =
        sendError instanceof Error ? sendError.message : "Message could not be sent.";
      throw new Error(
        `${sendMessage} The uploaded image also could not be removed: ${cleanupError.message}`,
      );
    }
    throw sendError;
  }
}

export async function markRemoteConversationRead(conversationId: string) {
  const { error } = await supabase.rpc("mark_conversation_read", {
    p_conversation_id: conversationId,
  });
  throwOnError(error, "Messages could not be marked as read.");
}

export function subscribeToRemoteConversation(
  conversationId: string,
  onChange: () => void,
) {
  const channel = supabase
    .channel(`conversation:${conversationId}`)
    .on(
      "postgres_changes",
      {
        event: "*",
        schema: "public",
        table: "conversation_messages",
        filter: `conversation_id=eq.${conversationId}`,
      },
      onChange,
    )
    .subscribe();
  return channel;
}

export function subscribeToRemoteConversationList(
  column: "customer_id" | "provider_id",
  userId: string,
  onChange: () => void,
) {
  return supabase
    .channel(`conversations:${column}:${userId}`)
    .on(
      "postgres_changes",
      {
        event: "*",
        schema: "public",
        table: "conversations",
        filter: `${column}=eq.${userId}`,
      },
      onChange,
    )
    .subscribe();
}

export function removeMessagingChannel(
  channel: ReturnType<typeof supabase.channel>,
) {
  void supabase.removeChannel(channel);
}
