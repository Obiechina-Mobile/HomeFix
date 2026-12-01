import { Tabs } from "expo-router";
import { SymbolView, type SymbolViewProps } from "expo-symbols";
import { Text } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { colors, fontSizes } from "../../../constants/design-system";

type TabItem = {
  name: string;
  title: string;
  icon?: string;
  symbol?: SymbolViewProps["name"];
};

const tabItems: TabItem[] = [
  { name: "dashboard", title: "Dashboard", icon: "⌂" },
  {
    name: "jobs",
    title: "Jobs",
    symbol: {
      ios: "calendar.badge.checkmark",
      android: "event_available",
      web: "event_available",
    },
  },
  {
    name: "portfolio",
    title: "Portfolio",
    symbol: {
      ios: "photo.stack",
      android: "photo_library",
      web: "photo_library",
    },
  },
  {
    name: "messages",
    title: "Messages",
    symbol: {
      ios: "bubble.left",
      android: "chat_bubble_outline",
      web: "chat_bubble_outline",
    },
  },
  {
    name: "profile",
    title: "Profile",
    symbol: {
      ios: "person.crop.circle",
      android: "account_circle",
      web: "account_circle",
    },
  },
];

export default function ProviderTabsLayout() {
  const insets = useSafeAreaInsets();

  return (
    <Tabs
      screenOptions={{
        headerShown: false,
        tabBarActiveTintColor: colors.primary,
        tabBarInactiveTintColor: colors.muted,
        tabBarHideOnKeyboard: true,
        tabBarLabelStyle: {
          fontSize: fontSizes.caption,
          fontWeight: "600",
        },
        tabBarStyle: {
          height: 66 + insets.bottom,
          paddingTop: 6,
          paddingBottom: insets.bottom + 6,
          backgroundColor: colors.surface,
          borderTopColor: colors.border,
        },
      }}
    >
      {tabItems.map((item) => (
        <Tabs.Screen
          key={item.name}
          name={item.name}
          options={{
            title: item.title,
            tabBarAccessibilityLabel: `${item.title} tab`,
            tabBarIcon: ({ color }) => (
              item.symbol ? (
                <SymbolView
                  name={item.symbol}
                  size={20}
                  weight="regular"
                  tintColor={color}
                />
              ) : (
                <Text className="text-xl" style={{ color }}>
                  {item.icon}
                </Text>
              )
            ),
          }}
        />
      ))}
    </Tabs>
  );
}
