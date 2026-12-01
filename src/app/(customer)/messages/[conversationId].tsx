import { useEffect, useState } from "react";
import { router, useLocalSearchParams } from "expo-router";
import * as ImagePicker from "expo-image-picker";
import {
  Image,
  Pressable,
  ScrollView,
  Text,
  TextInput,
  View,
} from "react-native";
import { CustomerScreen } from "../../../components/customer/CustomerScreen";
import { DemoBanner } from "../../../components/customer/DemoBanner";
import { ProviderAvatar } from "../../../components/customer/ProviderAvatar";
import { colors } from "../../../constants/design-system";
import { demoPortfolio } from "../../../data/customer-demo";
import { useCustomerDemo } from "../../../features/customer/CustomerDemoProvider";
import { useDemoMarketplace } from "../../../features/demo-marketplace/DemoMarketplaceProvider";
import { useRemoteChat } from "../../../features/messaging/useRemoteMessaging";

export default function CustomerChatScreen() {
  const params = useLocalSearchParams<{ conversationId: string }>();
  const conversationId =
    typeof params.conversationId === "string" ? params.conversationId : "";
  const {
    bookings,
    conversations,
    isRealCustomer,
    markConversationRead,
    sendMessage,
  } = useCustomerDemo();
  const { publicProviders } = useDemoMarketplace();
  const remote = useRemoteChat(conversationId, isRealCustomer);
  const [draft, setDraft] = useState("");
  const [showAttachments, setShowAttachments] = useState(false);
  const [selectedImage, setSelectedImage] = useState<string>();
  const [selectedAttachment, setSelectedAttachment] =
    useState<ImagePicker.ImagePickerAsset>();
  const [isSelectingImage, setIsSelectingImage] = useState(false);
  const [saveError, setSaveError] = useState("");
  const demoConversation = conversations.find((item) => item.id === conversationId);
  const providerId = isRealCustomer
    ? remote.conversation?.providerId
    : demoConversation?.providerId;
  const provider = publicProviders.find((item) => item.id === providerId);
  const conversationBookingId = isRealCustomer
    ? remote.conversation?.bookingId
    : demoConversation?.bookingId;
  const booking = bookings.find((item) => item.id === conversationBookingId);
  const conversationMessages = isRealCustomer
    ? remote.messages.map((message) => ({
        id: message.id,
        sender: message.senderId === remote.currentUserId ? "customer" as const : "provider" as const,
        text: message.text,
        sentAt: message.sentAt,
        readAt: message.readAt,
        imageUrl: message.attachmentUrl ?? undefined,
      }))
    : demoConversation?.messages ?? [];
  const providerName = isRealCustomer
    ? remote.conversation?.peerName ?? provider?.fullName ?? "Provider"
    : provider?.fullName ?? "Provider";
  const providerImage = isRealCustomer
    ? remote.conversation?.peerImageUrl ?? provider?.profileImageUrl ?? ""
    : provider?.profileImageUrl ?? "";

  useEffect(() => {
    if (!isRealCustomer && demoConversation) {
      void markConversationRead(demoConversation.id).then((saved) => {
        if (!saved) {
          setSaveError("The conversation could not be saved to this device.");
        }
      });
    }
  }, [demoConversation, isRealCustomer, markConversationRead]);

  if (
    (isRealCustomer && remote.status === "loading") ||
    (!isRealCustomer && !demoConversation)
  ) {
    return (
      <CustomerScreen
        title={remote.status === "loading" && isRealCustomer ? "Loading conversation" : "Conversation unavailable"}
        onBack={() => router.back()}
      >
        {isRealCustomer ? (
          remote.error ? (
            <Text className="text-sm text-homefix-error">{remote.error}</Text>
          ) : (
            <Text className="text-sm text-homefix-muted">Loading messages...</Text>
          )
        ) : (
          <DemoBanner message="This conversation is not part of the current demo data." />
        )}
      </CustomerScreen>
    );
  }

  if (isRealCustomer && remote.status === "error") {
    return (
      <CustomerScreen title="Conversation unavailable" onBack={() => router.back()}>
        <Text accessibilityRole="alert" className="text-sm text-homefix-error">
          {remote.error}
        </Text>
      </CustomerScreen>
    );
  }
  if (!provider && !isRealCustomer) {
    return (
      <CustomerScreen title="Conversation unavailable" onBack={() => router.back()}>
        <DemoBanner message="This conversation is not part of the current demo data." />
      </CustomerScreen>
    );
  }

  const attachmentChoices = demoPortfolio.slice(0, 4);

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

      if (isRealCustomer) {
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

  async function handleSend() {
    const message = draft.trim();
    if (!message && !selectedImage && !selectedAttachment) {
      return;
    }
    let saved = false;
    try {
      saved = await sendMessage(
        conversationId,
        message,
        isRealCustomer ? selectedAttachment : selectedImage,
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

  return (
    <CustomerScreen
      title={providerName}
      subtitle={provider?.businessName ?? "Home service professional"}
      onBack={() => router.back()}
      scroll={false}
    >
      {!isRealCustomer ? (
        <DemoBanner message="Demo chat only. Messages and attachments are stored in local app state, not delivered." />
      ) : null}
      {saveError ? (
        <Text className="mb-2 text-xs text-homefix-error">{saveError}</Text>
      ) : null}
      {booking ? (
        <Pressable
          accessibilityRole="button"
          onPress={() =>
            router.push({
              pathname: "/(customer)/bookings/[bookingId]",
              params: { bookingId: booking.id },
            })
          }
          className="mb-2 rounded-homefix-md border border-homefix-border bg-homefix-surface p-3"
        >
          <Text className="text-sm font-bold text-homefix-navy">
            Booking {booking.reference}
          </Text>
          <Text className="mt-1 text-xs text-homefix-muted">
            {booking.status} · {booking.preferredDate}
          </Text>
          <Text className="mt-1 text-xs font-bold text-homefix-primary">
            View booking details
          </Text>
        </Pressable>
      ) : null}
      <View className="mb-2 min-h-40 flex-1">
        <ScrollView
          contentContainerClassName="flex-grow justify-end gap-3 py-3"
          keyboardShouldPersistTaps="handled"
        >
          {conversationMessages.length ? (
            conversationMessages.map((message) => {
              const isCustomer = message.sender === "customer";
              return (
                <View
                  key={message.id}
                  className={`max-w-[82%] gap-1 ${
                    isCustomer ? "self-end" : "self-start"
                  }`}
                >
                  <View
                    className={`overflow-hidden rounded-homefix-lg p-3 ${
                      isCustomer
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
                          isRealCustomer
                            ? "Conversation image attachment"
                            : "Demo message attachment"
                        }
                      />
                    ) : null}
                    {message.text ? (
                      <Text
                        className={`text-sm leading-5 ${
                          isCustomer ? "text-homefix-surface" : "text-homefix-navy"
                        }`}
                      >
                        {message.text}
                      </Text>
                    ) : null}
                  </View>
                  <Text className="px-1 text-[10px] text-homefix-muted">
                    {new Date(message.sentAt).toLocaleString()}
                    {message.sender === "customer" && "readAt" in message && message.readAt
                      ? " · Read"
                      : ""}
                  </Text>
                </View>
              );
            })
          ) : (
            <View className="flex-1 items-center justify-center gap-2">
              <ProviderAvatar
                name={providerName}
                imageUrl={providerImage}
                size={62}
              />
              <Text className="text-base font-bold text-homefix-navy">
                {isRealCustomer ? "Start a conversation" : "Start a demo conversation"}
              </Text>
              <Text className="text-center text-xs text-homefix-muted">
                {isRealCustomer
                  ? "Your messages are delivered privately to this provider."
                  : "Your messages will appear here in local app state."}
              </Text>
            </View>
          )}
        </ScrollView>
      </View>
      {showAttachments && !isRealCustomer ? (
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerClassName="gap-2 py-2"
        >
          {attachmentChoices.map((item) => (
            <Pressable
              key={item.id}
              accessibilityRole="button"
              accessibilityLabel={`Attach sample photo: ${item.title}`}
              onPress={() => setSelectedImage(item.imageUrl)}
              className={`w-[100px] rounded-homefix-md border bg-homefix-surface p-1 ${
                selectedImage === item.imageUrl
                  ? "border-homefix-primary"
                  : "border-homefix-border"
              }`}
            >
              <Image
                source={{ uri: item.imageUrl }}
                className="h-[60px] w-full rounded-homefix-sm bg-homefix-primary-soft"
              />
              <Text numberOfLines={1} className="mt-1 text-[10px] text-homefix-navy">
                {item.title}
              </Text>
            </Pressable>
          ))}
        </ScrollView>
      ) : null}
      {selectedImage && !isRealCustomer ? (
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
            isRealCustomer ? "Choose an image attachment" : "Choose a sample photo"
          }
          disabled={isSelectingImage}
          onPress={() =>
            isRealCustomer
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
          placeholder={isRealCustomer ? "Write a message" : "Write a demo message"}
          placeholderTextColor={colors.muted}
          value={draft}
          onChangeText={setDraft}
          onSubmitEditing={handleSend}
          returnKeyType="send"
          className="min-h-[42px] flex-1 text-sm text-homefix-navy"
        />
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={isRealCustomer ? "Send message" : "Send demo message"}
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
    </CustomerScreen>
  );
}
