import {
  Button,
  Host,
  HStack,
  Image,
  ScrollView,
  Spacer,
  Text,
  TextField,
  VStack,
  useNativeState,
} from "@expo/ui/swift-ui";
import { router, useFocusEffect } from "expo-router";
import * as SecureStore from "expo-secure-store";
import { useCallback, useEffect, useRef, useState } from "react";
import { useColorScheme, useWindowDimensions } from "react-native";
import {
  accessibilityLabel,
  background,
  buttonBorderShape,
  buttonStyle,
  disabled,
  font,
  foregroundStyle,
  frame,
  id as scrollTargetId,
  lineSpacing,
  onSubmit,
  padding,
  scrollDismissesKeyboard,
  scrollPosition,
  scrollTargetLayout,
  shapes,
  textFieldStyle,
  tint,
} from "@expo/ui/swift-ui/modifiers";
import { createLocalLanguageModel } from "../features/ml/localLanguageModel";
import { stepCountIs, streamText, tool, type ModelMessage } from "ai";
import { z } from "zod";
import {
  getAppColors,
} from "../theme/colors";

const AGENT_URL_KEY = "agent-service-url";
const COURSE_PASSWORD_KEY = "course-access-password";
const MAX_BUBBLE_WIDTH_RATIO = 0.8;
const BUBBLE_HORIZONTAL_PADDING = 28;

type Message = {
  id: string;
  role: "user" | "assistant";
  text: string;
  streaming?: boolean;
  prediction?: HousingPrediction;
};

type HousingPrediction = {
  Vuosi: number;
  Postinumero: string;
  Talotyyppi:
    | "Kerrostalo yksiöt"
    | "Kerrostalo kaksiot"
    | "Kerrostalo kolmiot+"
    | "Rivitalot yhteensä";
  predicted_price_eur_m2: number;
  unit: "EUR/m2";
};

const HOUSE_HUNTER_SYSTEM_PROMPT = `You are a Helsinki housing-price assistant.

Supported scope:
- Help with Helsinki housing-price estimates per square metre.
- Before predicting, collect a year from 2015 through 2025, a 5-digit Helsinki postal code, and exactly one supported housing type: Kerrostalo yksiöt, Kerrostalo kaksiot, Kerrostalo kolmiot+, or Rivitalot yhteensä.
- Use predict_housing_price only after every housing value is known.
- Never infer or invent missing values. Ask only for the next missing value.
- Report only price/tool results.
- Politely decline unsupported requests, including historical comparisons, current listings, neighborhood facts, and personalized financial advice.
- Do not claim that a tool was used unless the tool was offered and the result was returned.

Use tools when the required values are complete. Otherwise answer conversationally and ask for the next missing value.`;

function messageId(): string {
  return `${Date.now().toString(36)}-${Math.random().toString(36).slice(2)}`;
}

function MessageBubble({
  message,
  rowWidth,
}: {
  message: Message;
  rowWidth: number;
}) {
  const colors = getAppColors(useColorScheme());
  const isUser = message.role === "user";
  const foreground = isUser ? "#FFFFFF" : colors.heading;
  const maxTextWidth =
    rowWidth * MAX_BUBBLE_WIDTH_RATIO - BUBBLE_HORIZONTAL_PADDING;
  const constrainTextWidth = message.text.length > 28;

  return (
    <HStack
      spacing={0}
      modifiers={[
        padding({ horizontal: 16 }),
        frame({ width: rowWidth }),
        scrollTargetId(message.id),
      ]}
    >
      <HStack spacing={0} modifiers={[frame({ maxWidth: Infinity })]}>
        {isUser ? <Spacer minLength={0} /> : null}
        <VStack
          alignment="leading"
          spacing={8}
          modifiers={[
            padding({ all: 14 }),
            background(
              isUser ? colors.userBubble : colors.surface,
              shapes.roundedRectangle({ cornerRadius: 18 }),
            ),
          ]}
        >
          <Text
            modifiers={[
              font({ textStyle: "body", weight: "regular" }),
              foregroundStyle(foreground),
              lineSpacing(3),
              ...(constrainTextWidth
                ? [frame({ maxWidth: maxTextWidth, alignment: "leading" })]
                : []),
            ]}
          >
            {message.text}
          </Text>
          {message.prediction ? (
            <VStack
              alignment="leading"
              spacing={5}
              modifiers={[
                padding({ all: 12 }),
                background(
                  isUser
                    ? colors.userBubbleAccent
                    : colors.surfaceAccent,
                  shapes.roundedRectangle({ cornerRadius: 12 }),
                ),
              ]}
            >
              <Text
                modifiers={[
                  font({ textStyle: "caption2", weight: "bold" }),
                  foregroundStyle(isUser ? colors.onBlue : colors.muted),
                ]}
              >
                PREDICTED PRICE PER M²
              </Text>
              <Text
                modifiers={[
                  font({ textStyle: "title2", weight: "bold" }),
                  foregroundStyle(foreground),
                ]}
              >
                {message.prediction.predicted_price_eur_m2.toLocaleString(
                  "en-FI",
                  {
                    minimumFractionDigits: 2,
                    maximumFractionDigits: 2,
                  },
                )}{" "}
                EUR/m²
              </Text>
              <Text
                modifiers={[
                  font({ textStyle: "footnote" }),
                  foregroundStyle(isUser ? colors.onBlue : colors.text),
                ]}
              >
                {message.prediction.Postinumero.trim()} ·{" "}
                {message.prediction.Talotyyppi} · {message.prediction.Vuosi}
              </Text>
              <Text
                modifiers={[
                  font({ textStyle: "caption2" }),
                  foregroundStyle(isUser ? colors.onBlue : colors.muted),
                ]}
              >
                Estimate only; not a total property price.
              </Text>
            </VStack>
          ) : null}
        </VStack>
        {!isUser ? <Spacer minLength={0} /> : null}
      </HStack>
    </HStack>
  );
}

export default function HomeScreen() {
  const { width: screenWidth } = useWindowDimensions();
  const colorScheme = useColorScheme();
  const colors = getAppColors(colorScheme);
  const [messages, setMessages] = useState<Message[]>([
    {
      id: "welcome",
      role: "assistant",
      text: "Tell me about a home in Helsinki, and I’ll help estimate its price per square metre. I’ll ask for the year, postal code, and home type.",
    },
  ]);
  const [input, setInput] = useState("");
  const [isSending, setIsSending] = useState(false);
  const [agentUrl, setAgentUrl] = useState("");
  const [coursePassword, setCoursePassword] = useState("");
  const [accessLoaded, setAccessLoaded] = useState(false);
  const [accessError, setAccessError] = useState<string | null>(null);
  const composerText = useNativeState("");
  const visibleMessageId = useNativeState<string | null>(null);
  const hasMountedMessages = useRef(false);

  useFocusEffect(
    useCallback(() => {
      let active = true;
      setAccessLoaded(false);
      setAccessError(null);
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
            console.error("Couldn't load saved service details.", error);
            setAccessError(
              "We couldn't load your saved details. Please check Settings and try again.",
            );
          }
        })
        .finally(() => {
          if (active) setAccessLoaded(true);
        });
      return () => {
        active = false;
      };
    }, []),
  );

  useEffect(() => {
    if (!hasMountedMessages.current) {
      hasMountedMessages.current = true;
      return;
    }
    const target = isSending
      ? "thinking"
      : (messages[messages.length - 1]?.id ?? null);
    if (target) visibleMessageId.set(target);
  }, [isSending, messages, visibleMessageId]);

  async function sendMessage() {
    const userMessage = input.trim();
    if (!userMessage || isSending) return;
    setInput("");
    composerText.set("");
    setMessages((current) => [
      ...current,
      { id: messageId(), role: "user", text: userMessage },
    ]);
    setIsSending(true);
    let streamedMessageId: string | null = null;
    try {
      if (!accessLoaded || !agentUrl || !coursePassword) {
        setMessages((current) => [
          ...current,
          {
            id: messageId(),
            role: "assistant",
            text: "To get an estimate, first add your service details in Settings. I’ll take you there now.",
          },
        ]);
        router.push("/settings");
        return;
      }
      const modelMessages: ModelMessage[] = [
        ...messages
          .filter((message) => message.text.trim())
          .slice(-10)
          .map((message) => ({
            role: message.role,
            content: message.text,
          })),
        { role: "user", content: userMessage },
      ];
      const tools = {
        predict_housing_price: tool({
          description: "Predict Helsinki housing price per square metre.",
          inputSchema: z.object({
            Vuosi: z.number().int().min(2015).max(2025),
            Postinumero: z.string().regex(/^\d{5}$/),
            Talotyyppi: z.enum([
              "Kerrostalo yksiöt",
              "Kerrostalo kaksiot",
              "Kerrostalo kolmiot+",
              "Rivitalot yhteensä",
            ]),
          }),
          execute: async (input) => {
            const response = await fetch(
              `${agentUrl.replace(/\/+$/, "")}/chat/predict`,
              {
                method: "POST",
                headers: {
                  "content-type": "application/json",
                  "x-course-password": coursePassword,
                },
                body: JSON.stringify(input),
              },
            );
            if (!response.ok) {
              throw new Error("The housing estimate could not be retrieved.");
            }
            return (await response.json()) as HousingPrediction;
          },
        }),
      };
      const result = streamText({
        model: createLocalLanguageModel(),
        system: HOUSE_HUNTER_SYSTEM_PROMPT,
        messages: modelMessages,
        tools,
        stopWhen: stepCountIs(5),
        onError: ({ error }) => {
          console.error("AI SDK stream error", error);
        },
      });
      for await (const part of result.fullStream) {
        if (part.type === "text-delta") {
          if (!streamedMessageId) {
            streamedMessageId = messageId();
            setMessages((current) => [
              ...current,
              {
                id: streamedMessageId!,
                role: "assistant",
                text: part.text,
                streaming: true,
              },
            ]);
          } else {
            setMessages((current) =>
              current.map((message) =>
                message.id === streamedMessageId
                  ? { ...message, text: message.text + part.text }
                  : message,
              ),
            );
          }
        } else if (
          part.type === "tool-result" &&
          part.toolName === "predict_housing_price"
        ) {
          const prediction = part.output as HousingPrediction;
          setMessages((current) =>
            current.map((message) =>
              message.id === streamedMessageId
                ? { ...message, prediction }
                : message,
            ),
          );
        }
      }
      if (streamedMessageId) {
        setMessages((current) =>
          current.map((message) =>
            message.id === streamedMessageId
              ? { ...message, streaming: false }
              : message,
          ),
        );
      }
    } catch (error) {
      setMessages((current) => [
        ...current,
        {
          id: messageId(),
          role: "assistant",
          text: "We couldn't complete that request right now. Please try again.",
        },
      ]);
      console.error("Local agent request failed.", error);
    } finally {
      setIsSending(false);
    }
  }

  return (
    <Host
      style={{ flex: 1 }}
      colorScheme={colorScheme === "dark" ? "dark" : "light"}
      seedColor={colors.action}
    >
      <VStack
        spacing={0}
        modifiers={[
          frame({ maxWidth: Infinity, maxHeight: Infinity }),
          background(colors.background),
        ]}
      >
        <VStack
          alignment="leading"
          spacing={4}
          modifiers={[
            padding({ top: 14, horizontal: 20, bottom: 14 }),
            frame({ maxWidth: Infinity, alignment: "leading" }),
          ]}
        >
          <Text
            modifiers={[
              font({ textStyle: "caption2", weight: "bold", smallCaps: true }),
              foregroundStyle(colors.eyebrow),
            ]}
          >
            HEL HOUSING HUNTER
          </Text>
          <Text
            modifiers={[
              font({ textStyle: "title2", weight: "bold" }),
              foregroundStyle(colors.heading),
            ]}
          >
            Estimate with confidence
          </Text>
        </VStack>

        {accessError ? (
          <Text
            modifiers={[
              padding({ horizontal: 18, bottom: 8 }),
              font({ textStyle: "footnote", weight: "medium" }),
              foregroundStyle(colors.error),
              accessibilityLabel("Saved settings error"),
            ]}
          >
            {accessError}
          </Text>
        ) : null}

        <ScrollView
          modifiers={[
            frame({ maxWidth: Infinity, maxHeight: Infinity }),
            scrollPosition(visibleMessageId, { anchor: "bottom" }),
            scrollDismissesKeyboard("interactively"),
          ]}
          showsIndicators={false}
        >
          <VStack
            alignment="leading"
            spacing={12}
            modifiers={[
              padding({ vertical: 12 }),
              frame({ maxWidth: Infinity }),
              scrollTargetLayout(),
            ]}
          >
            {messages.map((message) => (
              <MessageBubble
                key={message.id}
                message={message}
                rowWidth={screenWidth}
              />
            ))}
            {isSending ? (
              <Text
                modifiers={[
                  padding({ horizontal: 30, vertical: 6 }),
                  font({ textStyle: "footnote", weight: "regular" }),
                  foregroundStyle(colors.muted),
                  frame({ maxWidth: Infinity, alignment: "leading" }),
                  scrollTargetId("thinking"),
                ]}
              >
                Thinking locally…
              </Text>
            ) : null}
          </VStack>
        </ScrollView>

        <VStack
          spacing={6}
          modifiers={[
            padding({
              horizontal: 12,
              top: 10,
              bottom: 4,
            }),
            background(colors.surface),
            frame({ maxWidth: Infinity }),
          ]}
        >
          <HStack spacing={10} modifiers={[frame({ maxWidth: Infinity })]}>
            <TextField
              text={composerText}
              onTextChange={setInput}
              placeholder="e.g. 2025, 00100, kerrostalo yksiöt"
              modifiers={[
                accessibilityLabel("Housing estimate message"),
                textFieldStyle("roundedBorder"),
                font({ textStyle: "body" }),
                foregroundStyle(colors.heading),
                frame({ maxWidth: Infinity }),
                onSubmit(() => {
                  void sendMessage();
                }),
              ]}
            />
            <Button
              onPress={() => void sendMessage()}
              modifiers={[
                accessibilityLabel("Send message"),
                buttonStyle("borderedProminent"),
                buttonBorderShape("capsule"),
                tint(colors.action),
                disabled(isSending || !input.trim()),
              ]}
            >
              <Image systemName="arrow.up" />
            </Button>
          </HStack>
          <Text
            modifiers={[
              font({ textStyle: "caption2" }),
              foregroundStyle(colors.muted),
              frame({ maxWidth: Infinity, alignment: "center" }),
            ]}
          >
            Estimates are for guidance only and may not reflect a final sale price.
          </Text>
        </VStack>
      </VStack>
    </Host>
  );
}
