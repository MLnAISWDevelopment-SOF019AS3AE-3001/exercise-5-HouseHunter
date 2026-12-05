import { Button, Host } from "@expo/ui/swift-ui";
import { useCallback, useEffect, useRef, useState } from "react";
import type { ReactNode } from "react";
import { StyleSheet, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { localInference } from "./engine";
import type { LocalModelInfo } from "../../../modules/househunter-mlx/src";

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
  const insets = useSafeAreaInsets();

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
        setErrorText(
          error instanceof Error
            ? error.message
            : "The local model could not be prepared.",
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
    <View
      style={[
        styles.screen,
        {
          paddingBottom: insets.bottom + 24,
          paddingLeft: insets.left + 24,
          paddingRight: insets.right + 24,
          paddingTop: insets.top + 24,
        },
      ]}
    >
      <View style={styles.card}>
        <Text style={styles.eyebrow}>HEL HOUSING HUNTER</Text>
        <Text style={styles.title}>Preparing your private assistant</Text>
        <Text style={styles.description}>
          {modelInfo
            ? `${modelInfo.name} runs locally with ${modelInfo.backend} (${modelInfo.quantization}).`
            : "The assistant runs locally on this device."}{" "}
          Chat and settings will be available once the model is ready.
        </Text>

        {phase === "error" ? (
          <>
            <Text accessibilityRole="alert" style={styles.error}>
              {errorText}
            </Text>
            <Host matchContents style={styles.retryHost}>
              <Button label="Retry download" onPress={loadModel} />
            </Host>
          </>
        ) : (
          <>
            <View style={styles.progressLabel}>
              <Text style={styles.status}>
                {phase === "loading" ? "Loading" : "Downloading"}{" "}
                {modelInfo?.name ?? "local model"}…
              </Text>
              <Text style={styles.percentage}>{percentage}%</Text>
            </View>
            <View
              accessibilityLabel={`Model download ${percentage}% complete`}
              accessibilityRole="progressbar"
              accessibilityValue={{ min: 0, max: 100, now: percentage }}
              style={styles.progressTrack}
            >
              <View
                style={[styles.progressFill, { width: `${percentage}%` }]}
              />
            </View>
            <Text style={styles.hint}>
              First download is about {modelInfo?.downloadSize ?? "several GB"}.
              Keep the app open and connected to Wi-Fi while it completes.
            </Text>
          </>
        )}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: {
    alignItems: "center",
    backgroundColor: "#f7f8f5",
    flex: 1,
    justifyContent: "center",
  },
  card: {
    backgroundColor: "#fff",
    borderColor: "#e0e5df",
    borderRadius: 22,
    borderWidth: 1,
    maxWidth: 460,
    padding: 24,
    width: "100%",
  },
  eyebrow: {
    color: "#507367",
    fontSize: 11,
    fontWeight: "800",
    letterSpacing: 1.5,
  },
  title: {
    color: "#173a30",
    fontSize: 25,
    fontWeight: "700",
    marginTop: 10,
  },
  description: {
    color: "#53645b",
    fontSize: 15,
    lineHeight: 22,
    marginTop: 10,
  },
  progressLabel: {
    alignItems: "center",
    flexDirection: "row",
    justifyContent: "space-between",
    marginTop: 28,
  },
  status: { color: "#173a30", fontSize: 14, fontWeight: "700" },
  percentage: { color: "#246b52", fontSize: 14, fontWeight: "800" },
  progressTrack: {
    backgroundColor: "#e3eae4",
    borderRadius: 6,
    height: 12,
    marginTop: 10,
    overflow: "hidden",
  },
  progressFill: {
    backgroundColor: "#4b8a66",
    borderRadius: 6,
    height: "100%",
  },
  hint: {
    color: "#7b8981",
    fontSize: 12,
    lineHeight: 18,
    marginTop: 14,
  },
  error: {
    color: "#a3332c",
    fontSize: 13,
    lineHeight: 19,
    marginTop: 20,
  },
  retryHost: { alignSelf: "flex-start", marginTop: 12 },
});
