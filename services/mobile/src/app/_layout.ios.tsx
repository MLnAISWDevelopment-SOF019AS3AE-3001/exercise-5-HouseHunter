import { NativeTabs } from "expo-router/native-tabs";
import { StatusBar } from "expo-status-bar";
import { useColorScheme } from "react-native";
import { SafeAreaProvider } from "react-native-safe-area-context";
import { ModelStartupGate } from "../features/ml/ModelStartupGate";
import { getAppColors } from "../theme/colors";

export default function RootLayout() {
  const colorScheme = useColorScheme();
  const tintColor = getAppColors(colorScheme).action;

  return (
    <SafeAreaProvider>
      <StatusBar style="auto" />
      <ModelStartupGate>
        <NativeTabs tintColor={tintColor}>
          <NativeTabs.Trigger name="index">
            <NativeTabs.Trigger.Label>Estimate</NativeTabs.Trigger.Label>
            <NativeTabs.Trigger.Icon
              sf={{ default: "house", selected: "house.fill" }}
            />
          </NativeTabs.Trigger>
          <NativeTabs.Trigger name="settings">
            <NativeTabs.Trigger.Label>Settings</NativeTabs.Trigger.Label>
            <NativeTabs.Trigger.Icon
              sf={{ default: "gearshape", selected: "gearshape.fill" }}
            />
          </NativeTabs.Trigger>
        </NativeTabs>
      </ModelStartupGate>
    </SafeAreaProvider>
  );
}
