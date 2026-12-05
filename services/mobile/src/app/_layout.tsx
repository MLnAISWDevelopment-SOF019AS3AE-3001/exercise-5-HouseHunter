import { Stack } from "expo-router";
import { StatusBar } from "expo-status-bar";
import { SafeAreaProvider } from "react-native-safe-area-context";

export default function RootLayout() {
  return (
    <SafeAreaProvider>
      <StatusBar style="dark" />
      <Stack
        screenOptions={{
          headerStyle: { backgroundColor: "#f7f8f5" },
          headerTintColor: "#173a30",
          headerTitleStyle: { fontWeight: "700" },
          contentStyle: { backgroundColor: "#f7f8f5" },
        }}
      >
        <Stack.Screen name="index" options={{ headerShown: false }} />
        <Stack.Screen name="settings" options={{ title: "Access & service" }} />
      </Stack>
    </SafeAreaProvider>
  );
}
