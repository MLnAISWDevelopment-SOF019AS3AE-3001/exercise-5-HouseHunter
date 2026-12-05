import { Button, Host } from "@expo/ui/swift-ui";
import { router } from "expo-router";
import * as SecureStore from "expo-secure-store";
import { useEffect, useRef, useState } from "react";
import {
  ActivityIndicator,
  Keyboard,
  KeyboardAvoidingView,
  Platform,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
  type ScrollViewInstance,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import type { LocalModelInfo } from "../../modules/househunter-mlx/src";
import {
  EMPTY_HOUSING_INTENT,
  buildIntentPrompt,
  getMissingHousingPrompt,
  mergeHousingIntent,
  parseModelIntent,
  type HousingIntent,
} from "../features/housing/intent";
import {
  requestHousingPrediction,
  type HousingPrediction,
} from "../features/housing/prediction";
import { localInference } from "../features/ml/engine";

const AGENT_URL_KEY = "agent-service-url";
const COURSE_PASSWORD_KEY = "course-access-password";
const NATIVE_TAB_BAR_CLEARANCE = 4;

type Message = {
  id: string;
  role: "user" | "assistant";
  text: string;
  prediction?: HousingPrediction;
};

function messageId(): string {
  return `${Date.now().toString(36)}-${Math.random().toString(36).slice(2)}`;
}

export default function HomeScreen() {
  const [messages, setMessages] = useState<Message[]>([
    {
      id: "welcome",
      role: "assistant",
      text: "Ask for a Helsinki housing estimate. I’ll collect the year, postal code, and housing type, then retrieve the price from the prediction service.",
    },
  ]);
  const [input, setInput] = useState("");
  const [intent, setIntent] = useState<HousingIntent>(EMPTY_HOUSING_INTENT);
  const [isSending, setIsSending] = useState(false);
  const [agentUrl, setAgentUrl] = useState("");
  const [coursePassword, setCoursePassword] = useState("");
  const [accessLoaded, setAccessLoaded] = useState(false);
  const [accessError, setAccessError] = useState<string | null>(null);
  const [modelInfo, setModelInfo] = useState<LocalModelInfo | null>(null);
  const [modelInfoError, setModelInfoError] = useState<string | null>(null);
  const [keyboardVisible, setKeyboardVisible] = useState(false);
  const scrollRef = useRef<ScrollViewInstance | null>(null);
  const insets = useSafeAreaInsets();

  useEffect(() => {
    const showSubscription = Keyboard.addListener("keyboardDidShow", () =>
      setKeyboardVisible(true),
    );
    const hideSubscription = Keyboard.addListener("keyboardDidHide", () =>
      setKeyboardVisible(false),
    );
    return () => {
      showSubscription.remove();
      hideSubscription.remove();
    };
  }, []);

  useEffect(() => {
    let active = true;
    localInference
      .getModelInfo()
      .then((info) => {
        if (active) setModelInfo(info);
      })
      .catch((error: unknown) => {
        if (active) {
          setModelInfoError(
            error instanceof Error
              ? error.message
              : "The local model information could not be loaded.",
          );
        }
      });
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    let active = true;
    Promise.all([
      SecureStore.getItemAsync(AGENT_URL_KEY),
      SecureStore.getItemAsync(COURSE_PASSWORD_KEY),
    ])
      .then(([savedUrl, savedPassword]) => {
        if (!active) return;
        setAgentUrl(savedUrl ?? process.env.EXPO_PUBLIC_AGENT_URL ?? "");
        setCoursePassword(savedPassword ?? "");
      })
      .catch((error: unknown) => {
        if (active) {
          setAccessError(
            error instanceof Error ? error.message : "Secure storage failed.",
          );
        }
      })
      .finally(() => {
        if (active) setAccessLoaded(true);
      });
    return () => {
      active = false;
    };
  }, []);

  async function sendMessage() {
    const userMessage = input.trim();
    if (!userMessage || isSending) return;
    setInput("");
    setMessages((current) => [
      ...current,
      { id: messageId(), role: "user", text: userMessage },
    ]);

    setIsSending(true);
    try {
      const raw = await localInference.generate(
        buildIntentPrompt(userMessage, intent),
      );
      const extracted = parseModelIntent(raw);
      if (!extracted) {
        throw new Error(
          "The local model returned an unreadable response. Try again.",
        );
      }
      if (!extracted.inScope) {
        setIntent(EMPTY_HOUSING_INTENT);
        setMessages((current) => [
          ...current,
          {
            id: messageId(),
            role: "assistant",
            text: "I can help with Helsinki housing-price estimates per square metre. Please tell me the year, postal code, and housing type.",
          },
        ]);
        return;
      }

      const nextIntent = mergeHousingIntent(intent, extracted);
      setIntent(nextIntent);
      const missingPrompt = getMissingHousingPrompt(nextIntent);
      if (missingPrompt) {
        setMessages((current) => [
          ...current,
          { id: messageId(), role: "assistant", text: missingPrompt },
        ]);
        return;
      }

      if (!accessLoaded || !agentUrl || !coursePassword) {
        setMessages((current) => [
          ...current,
          {
            id: messageId(),
            role: "assistant",
            text: "Connect the secured prediction service in Access & service settings before requesting an estimate.",
          },
        ]);
        router.push("/settings");
        return;
      }

      const result = await requestHousingPrediction(
        agentUrl,
        coursePassword,
        nextIntent,
      );
      setMessages((current) => [
        ...current,
        {
          id: messageId(),
          role: "assistant",
          text: "Here is the estimate returned by the housing prediction model.",
          prediction: result,
        },
      ]);
      setIntent(EMPTY_HOUSING_INTENT);
    } catch (error) {
      setMessages((current) => [
        ...current,
        {
          id: messageId(),
          role: "assistant",
          text:
            error instanceof Error
              ? error.message
              : "The request could not be completed.",
        },
      ]);
    } finally {
      setIsSending(false);
      requestAnimationFrame(() =>
        scrollRef.current?.scrollToEnd({ animated: true }),
      );
    }
  }

  return (
    <KeyboardAvoidingView
      behavior={Platform.OS === "ios" ? "padding" : undefined}
      style={[
        styles.screen,
        {
          paddingTop: insets.top + 14,
          paddingBottom: insets.bottom,
          paddingLeft: insets.left,
          paddingRight: insets.right,
        },
      ]}
    >
      <View style={styles.header}>
        <View>
          <Text style={styles.eyebrow}>HEL HOUSING HUNTER</Text>
          <Text style={styles.title}>Estimate with confidence</Text>
        </View>
      </View>

      <View style={styles.modelCard}>
        <View style={styles.modelHeading}>
          <View style={styles.statusDot} />
          <Text style={styles.modelTitle}>Private, on-device assistant</Text>
        </View>
        <Text style={styles.modelDescription}>
          {modelInfo
            ? `${modelInfo.name} · ${modelInfo.backend} · ${modelInfo.quantization} · ${modelInfo.downloadSize} first download`
            : "Preparing local model information…"}
        </Text>
        <Text style={styles.modelFootnote}>
          Your chat stays on this iPhone. Only validated estimate fields go to
          the secured prediction service.
        </Text>
        <Text style={styles.readyText}>
          {modelInfo?.name ?? "The local model"} is ready on this device.
        </Text>
      </View>
      {modelInfoError ? (
        <Text accessibilityRole="alert" style={styles.error}>
          {modelInfoError}
        </Text>
      ) : null}
      {accessError ? (
        <Text accessibilityRole="alert" style={styles.error}>
          {accessError}
        </Text>
      ) : null}

      <ScrollView
        contentContainerStyle={styles.messageList}
        keyboardShouldPersistTaps="handled"
        onContentSizeChange={() => scrollRef.current?.scrollToEnd({ animated: true })}
        ref={scrollRef}
      >
        {messages.map((message) => (
          <View
            key={message.id}
            style={[
              styles.message,
              message.role === "user"
                ? styles.userMessage
                : styles.assistantMessage,
            ]}
          >
            <Text style={styles.messageText}>{message.text}</Text>
            {message.prediction ? (
              <View style={styles.resultCard}>
                <Text style={styles.resultLabel}>PREDICTED PRICE PER M²</Text>
                <Text style={styles.resultPrice}>
                  {message.prediction.predicted_price_eur_m2.toLocaleString(
                    "en-FI",
                    {
                      minimumFractionDigits: 2,
                      maximumFractionDigits: 2,
                    },
                  )}{" "}
                  EUR/m²
                </Text>
                <Text style={styles.resultDetails}>
                  {message.prediction.Postinumero.trim()} ·{" "}
                  {message.prediction.Talotyyppi} · {message.prediction.Vuosi}
                </Text>
                <Text style={styles.resultDisclaimer}>
                  Estimate only; not a total property price.
                </Text>
              </View>
            ) : null}
          </View>
        ))}
        {isSending ? (
          <View
            style={[styles.message, styles.assistantMessage, styles.thinking]}
          >
            <ActivityIndicator color="#246b52" size="small" />
            <Text style={styles.messageText}>Thinking locally…</Text>
          </View>
        ) : null}
      </ScrollView>

      <View
        style={[
          styles.composerArea,
          styles.composerDock,
          {
            bottom:
              insets.bottom +
              (keyboardVisible ? 0 : NATIVE_TAB_BAR_CLEARANCE),
          },
        ]}
      >
        <View style={styles.composer}>
          <TextInput
            editable={!isSending}
            onChangeText={setInput}
            onSubmitEditing={sendMessage}
            placeholder="e.g. 2025, 00100, kerrostalo yksiöt"
            placeholderTextColor="#809088"
            returnKeyType="send"
            style={styles.textInput}
            value={input}
          />
          <Host matchContents>
            <Button
              label={isSending ? "Sending…" : "Send"}
              onPress={sendMessage}
            />
          </Host>
        </View>
        <Text style={styles.footer}>
          Prediction results come from the deployed housing model.
        </Text>
      </View>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  screen: { backgroundColor: "#f7f8f5", flex: 1 },
  header: {
    alignItems: "center",
    flexDirection: "row",
    justifyContent: "space-between",
    paddingHorizontal: 20,
    paddingBottom: 14,
  },
  eyebrow: {
    color: "#507367",
    fontSize: 10,
    fontWeight: "800",
    letterSpacing: 1.5,
  },
  title: { color: "#173a30", fontSize: 22, fontWeight: "700", marginTop: 4 },
  modelCard: {
    backgroundColor: "#eaf1eb",
    borderColor: "#d7e3d8",
    borderRadius: 18,
    borderWidth: 1,
    marginHorizontal: 16,
    marginBottom: 12,
    padding: 14,
  },
  modelHeading: { alignItems: "center", flexDirection: "row", gap: 8 },
  statusDot: { backgroundColor: "#4b8a66", borderRadius: 5, height: 9, width: 9 },
  modelTitle: { color: "#173a30", fontSize: 14, fontWeight: "700" },
  modelDescription: { color: "#456257", fontSize: 12, marginTop: 8 },
  modelFootnote: {
    color: "#53645b",
    fontSize: 12,
    lineHeight: 17,
    marginTop: 6,
  },
  readyText: {
    color: "#246b52",
    fontSize: 12,
    fontWeight: "700",
    marginTop: 12,
  },
  error: {
    color: "#a3332c",
    fontSize: 12,
    marginHorizontal: 16,
    marginBottom: 8,
  },
  messageList: {
    gap: 10,
    paddingBottom: 160,
    paddingHorizontal: 16,
    paddingVertical: 8,
  },
  message: { borderRadius: 16, maxWidth: "88%", padding: 13 },
  userMessage: { alignSelf: "flex-end", backgroundColor: "#dcebe0" },
  assistantMessage: {
    alignSelf: "flex-start",
    backgroundColor: "#fff",
    borderColor: "#e3e8e2",
    borderWidth: 1,
  },
  messageText: { color: "#25372e", fontSize: 14, lineHeight: 20 },
  thinking: { alignItems: "center", flexDirection: "row", gap: 8 },
  composerArea: { flexShrink: 0 },
  composerDock: { left: 0, position: "absolute", right: 0 },
  resultCard: {
    backgroundColor: "#f1f7f1",
    borderRadius: 12,
    marginTop: 12,
    padding: 12,
  },
  resultLabel: {
    color: "#507367",
    fontSize: 9,
    fontWeight: "800",
    letterSpacing: 1,
  },
  resultPrice: {
    color: "#173a30",
    fontSize: 23,
    fontWeight: "800",
    marginTop: 5,
  },
  resultDetails: {
    color: "#53645b",
    fontSize: 12,
    lineHeight: 18,
    marginTop: 6,
  },
  resultDisclaimer: { color: "#748179", fontSize: 11, marginTop: 7 },
  composer: {
    alignItems: "center",
    backgroundColor: "#fff",
    borderColor: "#e0e5df",
    borderTopWidth: 1,
    flexDirection: "row",
    gap: 10,
    paddingHorizontal: 14,
    paddingVertical: 10,
  },
  textInput: {
    backgroundColor: "#f7f8f5",
    borderColor: "#d8dfd8",
    borderRadius: 12,
    borderWidth: 1,
    color: "#17241e",
    flex: 1,
    fontSize: 15,
    minHeight: 46,
    paddingHorizontal: 12,
  },
  footer: {
    color: "#7b8981",
    fontSize: 10,
    paddingBottom: 8,
    paddingTop: 4,
    textAlign: "center",
  },
});
