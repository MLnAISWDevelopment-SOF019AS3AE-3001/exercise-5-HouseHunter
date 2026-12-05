import {
  Button,
  DisclosureGroup,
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
import type { HousingIntent } from "../features/housing/intent";
import {
  EMPTY_HOUSING_INTENT,
  EMPTY_MORTGAGE_INTENT,
  buildConversationPrompt,
  getMissingHousingPrompt,
  mergeHousingIntent,
  mergeMortgageIntent,
  parseModelConversation,
} from "../features/housing/intent";
import {
  requestAgentConversation,
  requestHousingPrediction,
  PredictionError,
  type HousingPrediction,
} from "../features/housing/prediction";
import { localInference } from "../features/ml/engine";
import {
  buildLocalReasoningPrompt,
  parseLocalReasoningResponse,
  REASONING_MODE_KEY,
} from "../features/ml/reasoning";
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
  reasoning?: string;
  streaming?: boolean;
  prediction?: HousingPrediction;
};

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
          {message.reasoning ? (
            <DisclosureGroup
              isExpanded={message.streaming || undefined}
              modifiers={[
                frame({ maxWidth: maxTextWidth, alignment: "leading" }),
                font({ textStyle: "caption", weight: "regular" }),
                foregroundStyle(colors.muted),
              ]}
            >
              <DisclosureGroup.Label>
                <Text
                  modifiers={[
                    font({ textStyle: "caption", weight: "regular" }),
                    foregroundStyle(
                      isUser ? colors.onBlue : colors.action,
                    ),
                  ]}
                >
                  Reasoning
                </Text>
              </DisclosureGroup.Label>
              <Text
                modifiers={[
                  font({ textStyle: "caption" }),
                  foregroundStyle(colors.muted),
                  lineSpacing(2),
                  frame({ maxWidth: maxTextWidth, alignment: "leading" }),
                ]}
              >
                {message.reasoning}
              </Text>
            </DisclosureGroup>
          ) : null}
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
  const [intent, setIntent] = useState<HousingIntent>(EMPTY_HOUSING_INTENT);
  const [mortgageIntent, setMortgageIntent] = useState(
    EMPTY_MORTGAGE_INTENT,
  );
  const [isSending, setIsSending] = useState(false);
  const [agentUrl, setAgentUrl] = useState("");
  const [coursePassword, setCoursePassword] = useState("");
  const [accessLoaded, setAccessLoaded] = useState(false);
  const [accessError, setAccessError] = useState<string | null>(null);
  const [reasoningEnabled, setReasoningEnabled] = useState(false);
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
        SecureStore.getItemAsync(REASONING_MODE_KEY),
      ])
        .then(([savedUrl, savedPassword, savedReasoning]) => {
          if (!active) return;
          setAgentUrl(savedUrl ?? process.env.EXPO_PUBLIC_AGENT_URL ?? "");
          setCoursePassword(savedPassword ?? "");
          setReasoningEnabled(savedReasoning === "true");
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
    let streamedText = "";
    let streamedMessageId: string | null = null;
    const generationSubscription = reasoningEnabled
      ? localInference.addListener("onGenerationText", (event) => {
          streamedText += event.text;
          const streamedResponse =
            parseLocalReasoningResponse(streamedText);
          if (!streamedResponse.reasoning) return;
          if (!streamedMessageId) {
            streamedMessageId = messageId();
            setMessages((current) => [
              ...current,
              {
                id: streamedMessageId!,
                role: "assistant",
                text: "Working through the details…",
                reasoning: streamedResponse.reasoning ?? undefined,
                streaming: true,
              },
            ]);
            return;
          }
          setMessages((current) =>
            current.map((message) =>
              message.id === streamedMessageId
                ? {
                    ...message,
                    reasoning: streamedResponse.reasoning ?? "",
                  }
                : message,
            ),
          );
        })
      : null;
    try {
      let raw: string;
      try {
        raw = await localInference.generate(
          buildLocalReasoningPrompt(
            buildConversationPrompt(
              userMessage,
              intent,
              [...messages, { role: "user", text: userMessage }],
            ),
            reasoningEnabled,
          ),
        );
      } catch (error) {
        console.error("Assistant couldn't process the message.", error);
        setMessages((current) => [
          ...current,
          {
            id: messageId(),
            role: "assistant",
            text: "I couldn't understand your request just now. Please try again.",
          },
        ]);
        return;
      }
      const localResponse = parseLocalReasoningResponse(raw);
      if (streamedMessageId) {
        setMessages((current) =>
          current.filter((message) => message.id !== streamedMessageId),
        );
      }
      const extraction = parseModelConversation(localResponse.jsonText);
      if (!extraction) {
        setMessages((current) => [
          ...current,
          {
            id: messageId(),
            role: "assistant",
            text: "I couldn't understand that. Please try asking in a different way.",
          },
        ]);
        return;
      }
      const extracted = extraction.intent;
      if (extraction.requestType === "mortgage") {
        const nextMortgageIntent = mergeMortgageIntent(
          mortgageIntent,
          extraction.mortgage,
        );
        setMortgageIntent(nextMortgageIntent);
        const missingMortgagePrompt =
          nextMortgageIntent.purchasePrice === null
            ? "What is the purchase price in euros?"
            : nextMortgageIntent.downPayment === null
              ? "What is the down payment in euros?"
              : nextMortgageIntent.annualInterestRate === null
                ? "What annual interest rate should I use, for example 4.5 percent?"
                : nextMortgageIntent.termYears === null
                  ? "What loan term should I use, in years?"
                  : null;
        if (missingMortgagePrompt) {
          setMessages((current) => [
            ...current,
            {
              id: messageId(),
              role: "assistant",
              text: extraction.answer ?? missingMortgagePrompt,
              reasoning: localResponse.reasoning ?? undefined,
            },
          ]);
          return;
        }
        if (!accessLoaded || !agentUrl || !coursePassword) {
          setMessages((current) => [
            ...current,
            {
              id: messageId(),
              role: "assistant",
              text: "To calculate the mortgage, first add your service details in Settings. I’ll take you there now.",
            },
          ]);
          router.push("/settings");
          return;
        }
        const mortgageQuestion =
          `Calculate an indicative mortgage payment for purchase price ` +
          `${nextMortgageIntent.purchasePrice} EUR, down payment ` +
          `${nextMortgageIntent.downPayment} EUR, annual interest rate ` +
          `${nextMortgageIntent.annualInterestRate} percent, and loan term ` +
          `${nextMortgageIntent.termYears} years.`;
        const answer = await requestAgentConversation(
          agentUrl,
          coursePassword,
          mortgageQuestion,
        );
        setMessages((current) => [
          ...current,
          {
            id: messageId(),
            role: "assistant",
            text: answer,
            reasoning: localResponse.reasoning ?? undefined,
          },
        ]);
        setMortgageIntent(EMPTY_MORTGAGE_INTENT);
        return;
      }
      const nextIntent = mergeHousingIntent(intent, extracted);
      if (!nextIntent.inScope) {
        setIntent(EMPTY_HOUSING_INTENT);
        setMessages((current) => [
          ...current,
          {
            id: messageId(),
            role: "assistant",
            text:
              extraction.answer ??
              "I can help with Helsinki housing-price estimates per square metre, but not with that request.",
            reasoning: localResponse.reasoning ?? undefined,
          },
        ]);
        return;
      }

      setIntent(nextIntent);
      const missingPrompt = getMissingHousingPrompt(nextIntent);
      if (missingPrompt) {
        setMessages((current) => [
          ...current,
          {
            id: messageId(),
            role: "assistant",
            text: extraction.answer ?? missingPrompt,
            reasoning: localResponse.reasoning ?? undefined,
          },
        ]);
        return;
      }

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
          text:
            extraction.answer ??
            "Here’s an estimated price per square metre for the home you described.",
          reasoning: localResponse.reasoning ?? undefined,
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
            error instanceof PredictionError
              ? error.message
              : "We couldn't get an estimate right now. Please try again.",
        },
      ]);
      if (!(error instanceof PredictionError)) {
        console.error("Housing estimate request failed.", error);
      }
    } finally {
      generationSubscription?.remove();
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
