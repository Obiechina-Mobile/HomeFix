import { router } from "expo-router";
import { Pressable, Text, View } from "react-native";
import { CustomerScreen } from "../../../components/customer/CustomerScreen";
import { DemoBanner } from "../../../components/customer/DemoBanner";
import { EmptyState } from "../../../components/customer/EmptyState";
import { ProviderAvatar } from "../../../components/customer/ProviderAvatar";
import { useCustomerDemo } from "../../../features/customer/CustomerDemoProvider";
import { useDemoMarketplace } from "../../../features/demo-marketplace/DemoMarketplaceProvider";
import { useRemoteConversationList } from "../../../features/messaging/useRemoteMessaging";

export default function CustomerMessagesScreen() {
  const { conversations, isRealCustomer } = useCustomerDemo();
  const { publicProviders } = useDemoMarketplace();
  const remote = useRemoteConversationList("customer", isRealCustomer);
  const sorted = [...conversations].sort((a, b) => {
    const aTime = a.messages[a.messages.length - 1]?.sentAt ?? "";
    const bTime = b.messages[b.messages.length - 1]?.sentAt ?? "";
    return bTime.localeCompare(aTime);
  });

  return (
    <CustomerScreen
      title="Messages"
      subtitle={
        isRealCustomer
          ? "Private conversations with your service providers."
          : "Conversations in your local demo."
      }
    >
      {!isRealCustomer ? (
        <DemoBanner message="Messages stay on this device preview. They are not delivered to professionals." />
      ) : null}
      {isRealCustomer && remote.status === "loading" ? (
        <Text className="py-6 text-center text-sm text-homefix-muted">
          Loading conversations...
        </Text>
      ) : null}
      {isRealCustomer && remote.error ? (
        <View className="gap-2">
          <Text accessibilityRole="alert" className="text-sm text-homefix-error">
            {remote.error}
          </Text>
          <Pressable onPress={() => void remote.reload()}>
            <Text className="text-sm font-bold text-homefix-primary">Retry</Text>
          </Pressable>
        </View>
      ) : null}
      {isRealCustomer && remote.status === "ready" && remote.conversations.length ? (
        remote.conversations.map((conversation) => (
          <Pressable
            key={conversation.id}
            accessibilityRole="button"
            onPress={() =>
              router.push({
                pathname: "/(customer)/messages/[conversationId]",
                params: { conversationId: conversation.id },
              })
            }
            className="mb-2 min-h-[82px] flex-row items-center gap-3 rounded-homefix-lg border border-homefix-border bg-homefix-surface p-3"
          >
            <ProviderAvatar name={conversation.peerName} imageUrl={conversation.peerImageUrl} size={54} />
            <View className="flex-1 gap-1">
              <View className="flex-row items-center justify-between gap-2">
                <Text className="flex-1 text-sm font-bold text-homefix-navy">
                  {conversation.peerName}
                </Text>
                <Text className="text-xs text-homefix-muted">
                  {new Date(conversation.lastMessageAt).toLocaleString()}
                </Text>
              </View>
              <Text numberOfLines={1} className="text-xs text-homefix-muted">
                {conversation.lastMessage || "Start the conversation"}
              </Text>
            </View>
            {conversation.unreadCount > 0 ? (
              <View className="h-[22px] min-w-[22px] items-center justify-center rounded-full bg-homefix-primary px-1">
                <Text className="text-xs font-bold text-homefix-surface">
                  {conversation.unreadCount}
                </Text>
              </View>
            ) : null}
          </Pressable>
        ))
      ) : null}
      {!isRealCustomer && sorted.length ? (
        sorted.map((conversation) => {
          const provider = publicProviders.find(
            (item) => item.id === conversation.providerId,
          );
          if (!provider) {
            return null;
          }
          const lastMessage = conversation.messages[conversation.messages.length - 1];
          return (
            <Pressable
              key={conversation.id}
              accessibilityRole="button"
              onPress={() =>
                router.push({
                  pathname: "/(customer)/messages/[conversationId]",
                  params: { conversationId: conversation.id },
                })
              }
              className="mb-2 min-h-[82px] flex-row items-center gap-3 rounded-homefix-lg border border-homefix-border bg-homefix-surface p-3"
            >
              <ProviderAvatar
                name={provider.fullName}
                imageUrl={provider.profileImageUrl}
                size={54}
              />
              <View className="flex-1 gap-1">
                <View className="flex-row items-center justify-between gap-2">
                  <Text className="flex-1 text-sm font-bold text-homefix-navy">
                    {provider.fullName}
                  </Text>
                  <Text className="text-xs text-homefix-muted">
                    {lastMessage?.sentAt ?? "New"}
                  </Text>
                </View>
                <Text numberOfLines={1} className="text-xs text-homefix-muted">
                  {lastMessage?.imageUrl
                    ? "Photo attachment"
                    : lastMessage?.text ?? "Start a demo conversation"}
                </Text>
              </View>
              {conversation.unreadCount > 0 ? (
                <View className="h-[22px] min-w-[22px] items-center justify-center rounded-full bg-homefix-primary px-1">
                  <Text className="text-xs font-bold text-homefix-surface">
                    {conversation.unreadCount}
                  </Text>
                </View>
              ) : null}
            </Pressable>
          );
        })
      ) : null}
      {((isRealCustomer &&
        remote.status === "ready" &&
        remote.conversations.length === 0) ||
        (!isRealCustomer && sorted.length === 0)) ? (
        <EmptyState
          title="No conversations yet"
          message={
            isRealCustomer
              ? "Message a published professional from their profile to start a conversation."
              : "Message a professional from their profile to start a local demo chat."
          }
          actionLabel="Find a professional"
          onAction={() => router.navigate("/(customer)/(tabs)/search")}
        />
      ) : null}
    </CustomerScreen>
  );
}
