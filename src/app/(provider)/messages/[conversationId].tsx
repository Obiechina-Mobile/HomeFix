import { useEffect, useState } from "react";
import { router, useLocalSearchParams } from "expo-router";
import * as ImagePicker from "expo-image-picker";
import { Image, Pressable, ScrollView, Text, TextInput, View } from "react-native";
import { ProviderScreen } from "../../../components/provider/ProviderScreen";
import { ProviderDemoBanner } from "../../../components/provider/ProviderDemoBanner";
import { EmptyState } from "../../../components/customer/EmptyState";
import { demoCategories } from "../../../data/customer-demo";
import { providerDemoPortfolio } from "../../../data/provider-demo";
import { useProviderDemo } from "../../../features/provider/ProviderDemoProvider";
import { useRemoteChat } from "../../../features/messaging/useRemoteMessaging";

export default function ProviderChatScreen() {
  const params = useLocalSearchParams<{ conversationId: string }>();
  const conversationId =
    typeof params.conversationId === "string" ? params.conversationId : "";
  const {
    conversations,
    jobs,
    isRemoteProviderAccount,
    markConversationRead,
    sendMessage,
  } = useProviderDemo();
  const remote = useRemoteChat(conversationId, isRemoteProviderAccount);
  const [draft, setDraft] = useState("");
  const [showAttachments, setShowAttachments] = useState(false);
  const [selectedImage, setSelectedImage] = useState<string>();
  const [selectedAttachment, setSelectedAttachment] =
    useState<ImagePicker.ImagePickerAsset>();
  const [isSelectingImage, setIsSelectingImage] = useState(false);
  const [saveError, setSaveError] = useState("");
  const demoConversation = conversations.find((item) => item.id === conversationId);
  const jobId = isRemoteProviderAccount
    ? remote.conversation?.bookingId
    : demoConversation?.jobId;
  const job = jobs.find((item) => item.id === jobId);
  const customerName = isRemoteProviderAccount
    ? remote.conversation?.peerName ?? "Customer"
    : demoConversation?.customerName ?? "Customer";
  const messages = isRemoteProviderAccount
    ? remote.messages.map((message) => ({
        id: message.id,
        sender: message.senderId === remote.currentUserId ? "provider" as const : "customer" as const,
        text: message.text,
        sentAt: message.sentAt,
        readAt: message.readAt,
        imageUrl: message.attachmentUrl ?? undefined,
      }))
    : demoConversation?.messages ?? [];

  useEffect(() => {
    if (!isRemoteProviderAccount && demoConversation) {
      void markConversationRead(demoConversation.id).then((saved) => {
        if (!saved) {
          setSaveError("The conversation could not be saved to this device.");
        }
      });
    }
  }, [demoConversation, isRemoteProviderAccount, markConversationRead]);

  if (
    (isRemoteProviderAccount && remote.status === "loading") ||
    (!isRemoteProviderAccount && !demoConversation)
  ) {
    return (
      <ProviderScreen
        title={remote.status === "loading" && isRemoteProviderAccount ? "Loading conversation" : "Conversation unavailable"}
        onBack={() => router.back()}
      >
        {isRemoteProviderAccount ? (
          remote.error ? (
            <Text className="text-sm text-homefix-error">{remote.error}</Text>
          ) : (
            <Text className="text-sm text-homefix-muted">Loading messages...</Text>
          )
        ) : (
          <EmptyState
            title="This conversation is unavailable"
            message="Return to Messages and select a sample conversation."
            actionLabel="View messages"
            onAction={() => router.replace("/(provider)/(tabs)/messages")}
          />
        )}
      </ProviderScreen>
    );
  }
  if (isRemoteProviderAccount && remote.status === "error") {
    return (
      <ProviderScreen title="Conversation unavailable" onBack={() => router.back()}>
        <Text accessibilityRole="alert" className="text-sm text-homefix-error">
          {remote.error}
        </Text>
      </ProviderScreen>
    );
  }

  async function handleSend() {
    const text = draft.trim();
    if (!text && !selectedImage && !selectedAttachment) {
      return;
    }
    let saved = false;
    try {
      saved = await sendMessage(
        conversationId,
        text,
        isRemoteProviderAccount ? selectedAttachment : selectedImage,
      );
    } catch (sendError) {
      setSaveError(
        sendError instanceof Error ? sendError.message : "The message could not be sent.",
      );
      return;
    }
    if (!saved) {
      setSaveError("The message could not be saved to this device.");
      return;
    }
    setSaveError("");
    setDraft("");
    setSelectedImage(undefined);
    setSelectedAttachment(undefined);
    setShowAttachments(false);
  }

  async function chooseImageAttachment() {
    setSaveError("");
    setIsSelectingImage(true);
    try {
      const permission =
        await ImagePicker.requestMediaLibraryPermissionsAsync(false);
      if (!permission.granted) {
        setSaveError("Allow photo library access to attach an image.");
        return;
      }

      const result = await ImagePicker.launchImageLibraryAsync({
        mediaTypes: ["images"],
        allowsEditing: true,
        quality: 0.85,
        selectionLimit: 1,
      });
      if (result.canceled || !result.assets[0]) return;

      if (isRemoteProviderAccount) {
        setSelectedAttachment(result.assets[0]);
        setSelectedImage(undefined);
      } else {
        setSelectedImage(result.assets[0].uri);
        setSelectedAttachment(undefined);
      }
    } catch (pickerError) {
      setSaveError(
        pickerError instanceof Error
          ? pickerError.message
          : "Photo library could not be opened.",
      );
    } finally {
      setIsSelectingImage(false);
    }
  }

  return (
    <ProviderScreen
      title={customerName}
      subtitle={
        isRemoteProviderAccount
          ? "Private customer conversation"
          : "Customer demo conversation"
      }
      onBack={() => router.back()}
      scroll={false}
    >
      {!isRemoteProviderAccount ? (
        <ProviderDemoBanner message="Demo chat only. Messages and attachments are local and are not delivered." />
      ) : null}
      {saveError ? (
        <Text className="mb-2 text-xs text-homefix-error">{saveError}</Text>
      ) : null}
      {job ? (
        <Pressable
          accessibilityRole="button"
          onPress={() =>
            router.push({
              pathname: "/(provider)/jobs/[jobId]",
              params: { jobId: job.id },
            })
          }
          className="mb-2 rounded-homefix-md border border-homefix-border bg-homefix-surface p-3"
        >
          <Text className="text-sm font-bold text-homefix-navy">
            {job.reference} · {demoCategories.find((item) => item.id === job.categoryId)?.name}
          </Text>
          <Text className="mt-1 text-xs text-homefix-muted">
            {job.status} · {job.preferredDate}
          </Text>
          <Text className="mt-1 text-xs font-bold text-homefix-primary">
            View job details
          </Text>
        </Pressable>
      ) : null}
      <View className="mb-2 min-h-40 flex-1">
        <ScrollView
          contentContainerClassName="flex-grow justify-end gap-3 py-3"
          keyboardShouldPersistTaps="handled"
        >
          {messages.length ? (
            messages.map((message) => {
              const isProvider = message.sender === "provider";
              return (
                <View
                  key={message.id}
                  className={`max-w-[82%] gap-1 ${
                    isProvider ? "self-end" : "self-start"
                  }`}
                >
                  <View
                    className={`overflow-hidden rounded-homefix-lg p-3 ${
                      isProvider
                        ? "rounded-br-[4px] bg-homefix-primary"
                        : "rounded-bl-[4px] bg-homefix-surface"
                    }`}
                  >
                    {message.imageUrl ? (
                      <Image
                        source={{ uri: message.imageUrl }}
                        className="mb-1 h-[130px] w-[210px] rounded-homefix-sm"
                        resizeMode="cover"
                        accessibilityLabel={
                          isRemoteProviderAccount
                            ? "Conversation image attachment"
                            : "Demo message attachment"
                        }
                      />
                    ) : null}
                    {message.text ? (
                      <Text
                        className={`text-sm leading-5 ${
                          isProvider ? "text-homefix-surface" : "text-homefix-navy"
                        }`}
                      >
                        {message.text}
                      </Text>
                    ) : null}
                  </View>
                  <Text className="px-1 text-[10px] text-homefix-muted">
                    {new Date(message.sentAt).toLocaleString()}
                    {message.sender === "provider" && "readAt" in message && message.readAt
                      ? " · Read"
                      : ""}
                  </Text>
                </View>
              );
            })
          ) : (
            <Text className="py-8 text-center text-sm text-homefix-muted">
              {isRemoteProviderAccount
                ? "Start a conversation."
                : "Start a local demo conversation."}
            </Text>
          )}
        </ScrollView>
      </View>
      {showAttachments && !isRemoteProviderAccount ? (
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerClassName="gap-2 py-2"
        >
          {providerDemoPortfolio.map((project) => (
            <Pressable
              key={project.id}
              accessibilityRole="button"
              accessibilityLabel={`Attach sample photo: ${project.title}`}
              onPress={() => setSelectedImage(project.imageUrl)}
              className={`w-[100px] rounded-homefix-md border bg-homefix-surface p-1 ${
                selectedImage === project.imageUrl
                  ? "border-homefix-primary"
                  : "border-homefix-border"
              }`}
            >
              <Image
                source={{ uri: project.imageUrl }}
                className="h-[60px] w-full rounded-homefix-sm bg-homefix-primary-soft"
              />
              <Text numberOfLines={1} className="mt-1 text-[10px] text-homefix-navy">
                {project.title}
              </Text>
            </Pressable>
          ))}
        </ScrollView>
      ) : null}
      {selectedImage && !isRemoteProviderAccount ? (
        <View className="min-h-9 flex-row items-center justify-between">
          <Text className="text-xs text-homefix-muted">Sample photo attached</Text>
          <Pressable
            accessibilityRole="button"
            onPress={() => setSelectedImage(undefined)}
          >
            <Text className="text-xs font-semibold text-homefix-error">Remove</Text>
          </Pressable>
        </View>
      ) : null}
      {selectedAttachment ? (
        <View className="min-h-12 flex-row items-center justify-between">
          <View className="flex-row items-center gap-2">
            <Image
              source={{ uri: selectedAttachment.uri }}
              className="h-10 w-10 rounded-homefix-sm"
              accessibilityLabel="Selected message attachment"
            />
            <Text className="text-xs text-homefix-muted">Image attached</Text>
          </View>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Remove image attachment"
            onPress={() => setSelectedAttachment(undefined)}
          >
            <Text className="text-xs font-semibold text-homefix-error">Remove</Text>
          </Pressable>
        </View>
      ) : null}
      <View className="min-h-[54px] flex-row items-center gap-2 rounded-full border border-homefix-border bg-homefix-surface px-2">
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={
            isRemoteProviderAccount
              ? "Choose an image attachment"
              : "Choose a sample photo"
          }
          disabled={isSelectingImage}
          onPress={() =>
            isRemoteProviderAccount
              ? void chooseImageAttachment()
              : setShowAttachments((visible) => !visible)
          }
          className="h-10 w-9 items-center justify-center"
        >
          <Text className="text-2xl text-homefix-primary">
            {isSelectingImage ? "…" : "＋"}
          </Text>
        </Pressable>
        <TextInput
          accessibilityLabel="Write a message"
          placeholder={
            isRemoteProviderAccount ? "Write a message" : "Write a demo message"
          }
          value={draft}
          onChangeText={setDraft}
          onSubmitEditing={handleSend}
          returnKeyType="send"
          className="min-h-[42px] flex-1 text-sm text-homefix-navy"
        />
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={
            isRemoteProviderAccount ? "Send message" : "Send demo message"
          }
          disabled={!draft.trim() && !selectedImage && !selectedAttachment}
          onPress={handleSend}
          className={`min-h-[38px] justify-center rounded-full bg-homefix-primary px-3 ${
            !draft.trim() && !selectedImage && !selectedAttachment
              ? "opacity-[0.45]"
              : ""
          }`}
        >
          <Text className="text-xs font-bold text-homefix-surface">Send</Text>
        </Pressable>
      </View>
    </ProviderScreen>
  );
}
