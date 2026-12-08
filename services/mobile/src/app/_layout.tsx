import { Stack } from "expo-router";
import { StatusBar } from "expo-status-bar";

export default function Layout() {
  return <>
    <StatusBar style="dark" />
    <Stack screenOptions={{ headerShadowVisible: false, headerStyle: { backgroundColor: "#f3f7f5" }, headerTintColor: "#142d30" }}>
      <Stack.Screen name="index" options={{ title: "HEL Housing Hunter" }} />
      <Stack.Screen name="estimate" options={{ title: "Price estimate" }} />
      <Stack.Screen name="chat" options={{ title: "Local agent" }} />
      <Stack.Screen name="settings" options={{ title: "Settings" }} />
    </Stack>
  </>;
}
