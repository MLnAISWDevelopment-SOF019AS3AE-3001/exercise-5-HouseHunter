import { Stack } from "expo-router";
import { StatusBar } from "expo-status-bar";
import { SafeAreaProvider } from "react-native-safe-area-context";
import { ModelStartupGate } from "../features/ml/ModelStartupGate";

export default function RootLayout() {
  return (
    <SafeAreaProvider>
      <StatusBar style="auto" />
      <ModelStartupGate>
        <Stack screenOptions={{ headerShown: false }} />
      </ModelStartupGate>
    </SafeAreaProvider>
  );
}
