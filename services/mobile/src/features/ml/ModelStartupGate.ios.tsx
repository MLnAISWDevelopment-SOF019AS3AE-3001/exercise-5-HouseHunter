import {
  Button,
  Host,
  HStack,
  Image,
  ProgressView,
  Spacer,
  Text,
  VStack,
} from "@expo/ui/swift-ui";
import { useCallback, useEffect, useRef, useState } from "react";
import type { ReactNode } from "react";
import {
  accessibilityLabel,
  background,
  buttonBorderShape,
  buttonStyle,
  font,
  foregroundStyle,
  frame,
  padding,
  shapes,
  tint,
} from "@expo/ui/swift-ui/modifiers";
import { localInference } from "./engine";
import type { LocalModelInfo } from "../../../modules/househunter-mlx/src";
import { APP_COLORS, PRIMARY_ACTION_COLOR } from "../../theme/colors";

type Props = {
  children: ReactNode;
};

type StartupPhase = "downloading" | "loading" | "ready" | "error";

export function ModelStartupGate({ children }: Props) {
  const [phase, setPhase] = useState<StartupPhase>("downloading");
  const [progress, setProgress] = useState(0);
  const [errorText, setErrorText] = useState<string | null>(null);
  const [modelInfo, setModelInfo] = useState<LocalModelInfo | null>(null);
  const isMounted = useRef(false);
  const isLoading = useRef(false);

  const loadModel = useCallback(async () => {
    if (isLoading.current) return;
    isLoading.current = true;
    setErrorText(null);
    setProgress(0);
    setPhase("downloading");

    try {
      const info = await localInference.getModelInfo();
      if (isMounted.current) setModelInfo(info);
      await localInference.loadModel();
      if (isMounted.current) {
        setProgress(1);
        setPhase("ready");
      }
    } catch (error) {
      if (isMounted.current) {
        console.error("Assistant setup failed.", error);
        setErrorText(
          "We couldn't get your assistant ready. Please try again.",
        );
        setPhase("error");
      }
    } finally {
      isLoading.current = false;
    }
  }, []);

  useEffect(() => {
    isMounted.current = true;
    const subscription = localInference.addListener(
      "onDownloadProgress",
      ({ fractionCompleted }) => {
        if (!isMounted.current || !Number.isFinite(fractionCompleted)) return;
        const nextProgress = Math.max(0, Math.min(1, fractionCompleted));
        setProgress(nextProgress);
        setPhase(nextProgress >= 1 ? "loading" : "downloading");
      },
    );
    void loadModel();

    return () => {
      isMounted.current = false;
      subscription.remove();
    };
  }, [loadModel]);

  if (phase === "ready") return children;

  const percentage = Math.floor(progress * 100);

  return (
    <Host
      style={{ flex: 1 }}
      colorScheme="light"
      seedColor={PRIMARY_ACTION_COLOR}
    >
      <VStack
        alignment="center"
        spacing={0}
        modifiers={[
          padding({ all: 24 }),
          frame({ maxWidth: Infinity, maxHeight: Infinity }),
          background(APP_COLORS.background),
        ]}
      >
        <Spacer minLength={16} />
        <VStack
          alignment="leading"
          spacing={14}
          modifiers={[
            padding({ all: 24 }),
            background(
              APP_COLORS.surface,
              shapes.roundedRectangle({ cornerRadius: 24 }),
            ),
            frame({ maxWidth: 460 }),
          ]}
        >
          <Text
            modifiers={[
              font({ textStyle: "caption2", weight: "bold", smallCaps: true }),
              foregroundStyle(APP_COLORS.eyebrow),
            ]}
          >
            HEL HOUSING HUNTER
          </Text>
          <Text
            modifiers={[
              font({ textStyle: "title", weight: "bold" }),
              foregroundStyle(APP_COLORS.heading),
            ]}
          >
            Getting your assistant ready
          </Text>
          <Text
            modifiers={[
              font({ textStyle: "body" }),
              foregroundStyle(APP_COLORS.text),
            ]}
          >
            Your housing assistant will be ready soon. This may take a little
            while, especially the first time.
          </Text>

          {phase === "error" ? (
            <>
              <Text
                modifiers={[
                  accessibilityLabel("Assistant setup error"),
                  font({ textStyle: "subheadline", weight: "medium" }),
                  foregroundStyle(APP_COLORS.error),
                ]}
              >
                {errorText}
              </Text>
              <Button
                onPress={() => void loadModel()}
                modifiers={[
                  accessibilityLabel("Try again"),
                  buttonStyle("borderedProminent"),
                  buttonBorderShape("capsule"),
                  tint(PRIMARY_ACTION_COLOR),
                ]}
              >
                <Image systemName="arrow.clockwise" />
              </Button>
            </>
          ) : (
            <>
              <HStack
                alignment="center"
                spacing={8}
                modifiers={[frame({ maxWidth: Infinity })]}
              >
                <Text
                  modifiers={[
                    font({ textStyle: "subheadline", weight: "semibold" }),
                    foregroundStyle(APP_COLORS.heading),
                  ]}
                >
                  {phase === "loading"
                    ? "Getting your assistant ready…"
                    : "Downloading your assistant…"}
                </Text>
                <Spacer />
                <Text
                  modifiers={[
                    font({ textStyle: "subheadline", weight: "bold" }),
                    foregroundStyle(PRIMARY_ACTION_COLOR),
                  ]}
                >
                  {percentage}%
                </Text>
              </HStack>
              <ProgressView
                value={progress}
                modifiers={[
                  accessibilityLabel(
                    `Assistant setup ${percentage}% complete`,
                  ),
                  frame({ maxWidth: Infinity }),
                  tint(PRIMARY_ACTION_COLOR),
                ]}
              />
              <Text
                modifiers={[
                  font({ textStyle: "footnote" }),
                  foregroundStyle(APP_COLORS.muted),
                ]}
              >
                {phase === "downloading"
                  ? `The first download is about ${modelInfo?.downloadSize ?? "several GB"}. Keep the app open and connected to Wi-Fi until it finishes.`
                  : "This may take a little while. Please keep the app open while we get things ready."}
              </Text>
            </>
          )}
        </VStack>
        <Spacer minLength={16} />
      </VStack>
    </Host>
  );
}
