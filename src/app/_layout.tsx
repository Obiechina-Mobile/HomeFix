import { Stack } from "expo-router";
import { StatusBar } from "expo-status-bar";
import { SafeAreaProvider } from "react-native-safe-area-context";
import { DemoSessionProvider } from "../features/demo-session/DemoSessionProvider";
import { DemoMarketplaceProvider } from "../features/demo-marketplace/DemoMarketplaceProvider";
import { colors } from "../constants/design-system";
import "../../global.css";

export default function RootLayout() {
  return (
    <SafeAreaProvider>
      <DemoSessionProvider>
        <DemoMarketplaceProvider>
          <StatusBar style="dark" />
          <Stack
            screenOptions={{
              headerShown: false,
              contentStyle: { backgroundColor: colors.background },
            }}
          />
        </DemoMarketplaceProvider>
      </DemoSessionProvider>
    </SafeAreaProvider>
  );
}
