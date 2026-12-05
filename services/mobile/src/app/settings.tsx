import { Button, Host } from "@expo/ui/swift-ui";
import { router } from "expo-router";
import * as SecureStore from "expo-secure-store";
import { useEffect, useState } from "react";
import {
  ActivityIndicator,
  Alert,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from "react-native";
import { validateAgentUrl } from "../features/housing/prediction";

const AGENT_URL_KEY = "agent-service-url";
const COURSE_PASSWORD_KEY = "course-access-password";

export default function SettingsScreen() {
  const [agentUrl, setAgentUrl] = useState(
    process.env.EXPO_PUBLIC_AGENT_URL ?? "",
  );
  const [coursePassword, setCoursePassword] = useState("");
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let active = true;
    Promise.all([
      SecureStore.getItemAsync(AGENT_URL_KEY),
      SecureStore.getItemAsync(COURSE_PASSWORD_KEY),
    ])
      .then(([savedUrl, savedPassword]) => {
        if (!active) return;
        if (savedUrl) setAgentUrl(savedUrl);
        if (savedPassword) setCoursePassword(savedPassword);
      })
      .catch((error: unknown) => {
        Alert.alert(
          "Could not load saved access",
          error instanceof Error ? error.message : "Secure storage failed.",
        );
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, []);

  async function saveAccess() {
    try {
      const normalizedUrl = validateAgentUrl(agentUrl);
      if (!coursePassword.trim()) {
        Alert.alert("Password required", "Enter the course access password.");
        return;
      }
      await SecureStore.setItemAsync(AGENT_URL_KEY, normalizedUrl);
      await SecureStore.setItemAsync(COURSE_PASSWORD_KEY, coursePassword);
      Alert.alert("Saved", "The password is stored securely on this device.");
      router.replace("/");
    } catch (error) {
      Alert.alert(
        "Could not save access",
        error instanceof Error ? error.message : "Secure storage failed.",
      );
    }
  }

  if (loading) {
    return (
      <View style={styles.centered}>
        <ActivityIndicator color="#246b52" />
      </View>
    );
  }

  return (
    <ScrollView contentContainerStyle={styles.container}>
      <Text style={styles.heading}>Connect to the prediction service</Text>
      <Text style={styles.description}>
        The local Gemma model runs on this device. A valid estimate is fetched
        from the secured Housing Hunter agent service.
      </Text>

      <Text style={styles.label}>Agent service URL (HTTPS)</Text>
      <TextInput
        autoCapitalize="none"
        autoCorrect={false}
        keyboardType="url"
        onChangeText={setAgentUrl}
        placeholder="https://your-agent-service.example.org"
        placeholderTextColor="#819089"
        style={styles.input}
        value={agentUrl}
      />

      <Text style={styles.label}>Course access password</Text>
      <TextInput
        autoCapitalize="none"
        autoCorrect={false}
        onChangeText={setCoursePassword}
        placeholder="Enter your course password"
        placeholderTextColor="#819089"
        secureTextEntry
        style={styles.input}
        value={coursePassword}
      />
      <Text style={styles.footnote}>
        Stored using the iOS Keychain. The server-side prediction key is never
        included in the app.
      </Text>

      <Host matchContents style={styles.buttonHost}>
        <Button label="Save access" onPress={saveAccess} />
      </Host>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  centered: { flex: 1, alignItems: "center", justifyContent: "center" },
  container: { gap: 14, padding: 24 },
  heading: { color: "#173a30", fontSize: 24, fontWeight: "700" },
  description: { color: "#53645b", fontSize: 15, lineHeight: 22 },
  label: { color: "#173a30", fontSize: 14, fontWeight: "700", marginTop: 8 },
  input: {
    backgroundColor: "#fff",
    borderColor: "#d8dfd8",
    borderRadius: 12,
    borderWidth: 1,
    color: "#17241e",
    fontSize: 16,
    minHeight: 50,
    paddingHorizontal: 14,
  },
  footnote: { color: "#68796f", fontSize: 12, lineHeight: 18 },
  buttonHost: { alignSelf: "flex-start", marginTop: 10 },
});
