import {
  Alert,
  Button,
  Host,
  ProgressView,
  ScrollView,
  SecureField,
  Text,
  TextField,
  VStack,
  useNativeState,
} from "@expo/ui/swift-ui";
import { Checkbox } from "@expo/ui";
import * as SecureStore from "expo-secure-store";
import { useFocusEffect } from "expo-router";
import { useCallback, useEffect, useRef, useState } from "react";
import { useColorScheme } from "react-native";
import {
  accessibilityLabel,
  background,
  font,
  foregroundStyle,
  frame,
  keyboardType,
  padding,
  textFieldStyle,
  textInputAutocapitalization,
  autocorrectionDisabled,
} from "@expo/ui/swift-ui/modifiers";
import {
  PredictionError,
  validateAgentUrl,
} from "../features/housing/prediction";
import { REASONING_MODE_KEY } from "../features/ml/reasoning";
import { getAppColors } from "../theme/colors";

const AGENT_URL_KEY = "agent-service-url";
const COURSE_PASSWORD_KEY = "course-access-password";
const DEFAULT_AGENT_URL = process.env.EXPO_PUBLIC_AGENT_URL ?? "";

type Dialog = {
  title: string;
  message: string;
};

type SaveStatus = {
  message: string;
  isError: boolean;
};

export default function SettingsScreen() {
  const colorScheme = useColorScheme();
  const colors = getAppColors(colorScheme);
  const [loading, setLoading] = useState(true);
  const [dialog, setDialog] = useState<Dialog | null>(null);
  const [urlStatus, setUrlStatus] = useState<SaveStatus | null>(null);
  const [passwordStatus, setPasswordStatus] = useState<SaveStatus | null>(null);
  const [reasoningEnabled, setReasoningEnabled] = useState(false);
  const agentUrl = useNativeState(DEFAULT_AGENT_URL);
  const coursePassword = useNativeState("");
  const savedAgentUrl = useRef(DEFAULT_AGENT_URL);
  const savedCoursePassword = useRef("");

  useEffect(() => {
    let active = true;
    Promise.all([
      SecureStore.getItemAsync(AGENT_URL_KEY),
      SecureStore.getItemAsync(COURSE_PASSWORD_KEY),
      SecureStore.getItemAsync(REASONING_MODE_KEY),
    ])
      .then(([savedUrl, savedPassword, savedReasoning]) => {
        if (!active) return;
        const initialUrl = savedUrl ?? DEFAULT_AGENT_URL;
        const initialPassword = savedPassword ?? "";
        const initialReasoning = savedReasoning === "true";
        agentUrl.set(initialUrl);
        coursePassword.set(initialPassword);
        setReasoningEnabled(initialReasoning);
        savedAgentUrl.current = initialUrl;
        savedCoursePassword.current = initialPassword;
      })
      .catch((error: unknown) => {
        if (active) {
          console.error("Couldn't load saved service details.", error);
          setDialog({
            title: "Couldn't load your saved details",
            message:
              "We couldn't load your saved service details. Please close Settings and try again.",
          });
        }
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [agentUrl, coursePassword]);

  const applyAgentUrl = useCallback(async () => {
    if (loading) return;
    const value = agentUrl.get().trim();
    if (value === savedAgentUrl.current) return;
    setUrlStatus(null);
    try {
      const normalizedUrl = value ? validateAgentUrl(value) : "";
      await SecureStore.setItemAsync(AGENT_URL_KEY, normalizedUrl);
      agentUrl.set(normalizedUrl);
      savedAgentUrl.current = normalizedUrl;
      setUrlStatus({ message: "Service address saved.", isError: false });
    } catch (error) {
      if (!(error instanceof PredictionError)) {
        console.error("Couldn't save the service address.", error);
      }
      setUrlStatus({
        message:
          error instanceof PredictionError
            ? error.message
            : "We couldn't save that address. Please try again.",
        isError: true,
      });
    }
  }, [agentUrl, loading]);

  const applyCoursePassword = useCallback(async () => {
    if (loading) return;
    const password = coursePassword.get();
    if (password === savedCoursePassword.current) return;
    setPasswordStatus(null);
    try {
      if (password.trim()) {
        await SecureStore.setItemAsync(COURSE_PASSWORD_KEY, password);
      } else {
        await SecureStore.deleteItemAsync(COURSE_PASSWORD_KEY);
      }
      savedCoursePassword.current = password;
      setPasswordStatus({
        message: password.trim()
          ? "Password saved securely."
          : "Password removed.",
        isError: false,
      });
    } catch (error) {
      console.error("Couldn't save the course password.", error);
      setPasswordStatus({
        message: "We couldn't save your password. Please try again.",
        isError: true,
      });
    }
  }, [coursePassword, loading]);

  const applyReasoningMode = useCallback(async (enabled: boolean) => {
    setReasoningEnabled(enabled);
    try {
      await SecureStore.setItemAsync(REASONING_MODE_KEY, String(enabled));
    } catch (error) {
      console.error("Couldn't save the reasoning mode.", error);
      setReasoningEnabled(!enabled);
      setDialog({
        title: "Couldn't save reasoning mode",
        message:
          "We couldn't save your preference. Please try again.",
      });
    }
  }, []);

  useFocusEffect(
    useCallback(
      () => () => {
        void applyAgentUrl();
        void applyCoursePassword();
      },
      [applyAgentUrl, applyCoursePassword],
    ),
  );

  return (
    <Host
      style={{ flex: 1 }}
      colorScheme={colorScheme === "dark" ? "dark" : "light"}
      seedColor={colors.action}
    >
      <Alert
        title={dialog?.title ?? ""}
        isPresented={dialog !== null}
        onIsPresentedChange={(isPresented) => {
          if (!isPresented) setDialog(null);
        }}
      >
        <Alert.Trigger>
          {loading ? (
            <VStack
              alignment="center"
              spacing={12}
              modifiers={[
                frame({ maxWidth: Infinity, maxHeight: Infinity }),
                background(colors.background),
              ]}
            >
              <ProgressView />
              <Text
                modifiers={[
                  font({ textStyle: "subheadline", weight: "medium" }),
                  foregroundStyle(colors.text),
                ]}
              >
                Loading saved access…
              </Text>
            </VStack>
          ) : (
            <ScrollView
              modifiers={[
                frame({ maxWidth: Infinity, maxHeight: Infinity }),
                background(colors.background),
              ]}
              showsIndicators={false}
            >
              <VStack
                alignment="leading"
                spacing={14}
                modifiers={[
                  padding({ all: 22 }),
                  frame({ maxWidth: 560, alignment: "leading" }),
                  frame({ maxWidth: Infinity, alignment: "leading" }),
                ]}
              >
                <Text
                  modifiers={[
                    font({ textStyle: "title2", weight: "bold" }),
                    foregroundStyle(colors.heading),
                  ]}
                >
                  Get started with estimates
                </Text>
                <Text
                  modifiers={[
                    font({ textStyle: "body" }),
                    foregroundStyle(colors.text),
                  ]}
                >
                  Enter the website address and access password you received.
                  We’ll use them to estimate the home you’re interested in,
                  and keep your password private on this iPhone.
                </Text>

                <VStack alignment="leading" spacing={7}>
                  <Text
                    modifiers={[
                      font({ textStyle: "subheadline", weight: "semibold" }),
                      foregroundStyle(colors.heading),
                    ]}
                  >
                    Service website address
                  </Text>
                  <TextField
                    text={agentUrl}
                    placeholder="https://your-service.example.org"
                    onFocusChange={(focused) => {
                      if (!focused) void applyAgentUrl();
                    }}
                    modifiers={[
                      accessibilityLabel("Service website address"),
                      textFieldStyle("roundedBorder"),
                      keyboardType("url"),
                      textInputAutocapitalization("never"),
                      autocorrectionDisabled(),
                      font({ textStyle: "body" }),
                      foregroundStyle(colors.heading),
                      frame({ maxWidth: Infinity }),
                    ]}
                  />
                  {urlStatus ? (
                    <Text
                      modifiers={[
                        font({ textStyle: "caption", weight: "medium" }),
                        foregroundStyle(
                          urlStatus.isError
                            ? colors.error
                            : colors.status,
                        ),
                        accessibilityLabel(
                          urlStatus.isError
                            ? "Service address save error"
                            : "Service address save status",
                        ),
                      ]}
                    >
                      {urlStatus.message}
                    </Text>
                  ) : null}
                </VStack>

                <VStack alignment="leading" spacing={7}>
                  <Text
                    modifiers={[
                      font({ textStyle: "subheadline", weight: "semibold" }),
                      foregroundStyle(colors.heading),
                    ]}
                  >
                    Course access password
                  </Text>
                  <SecureField
                    text={coursePassword}
                    placeholder="Enter your course password"
                    onFocusChange={(focused) => {
                      if (!focused) void applyCoursePassword();
                    }}
                    modifiers={[
                      accessibilityLabel("Course access password"),
                      textFieldStyle("roundedBorder"),
                      textInputAutocapitalization("never"),
                      autocorrectionDisabled(),
                      font({ textStyle: "body" }),
                      foregroundStyle(colors.heading),
                      frame({ maxWidth: Infinity }),
                    ]}
                  />
                  {passwordStatus ? (
                    <Text
                      modifiers={[
                        font({ textStyle: "caption", weight: "medium" }),
                        foregroundStyle(
                          passwordStatus.isError
                            ? colors.error
                            : colors.status,
                        ),
                        accessibilityLabel(
                          passwordStatus.isError
                            ? "Password save error"
                            : "Password save status",
                        ),
                      ]}
                    >
                      {passwordStatus.message}
                    </Text>
                  ) : null}
                </VStack>

                <VStack alignment="leading" spacing={7}>
                  <Checkbox
                    value={reasoningEnabled}
                    onValueChange={(enabled) => {
                      void applyReasoningMode(enabled);
                    }}
                    label="Reasoning mode"
                    disabled={loading}
                    modifiers={[
                      accessibilityLabel("Reasoning mode"),
                    ]}
                  />
                  <Text
                    modifiers={[
                      font({ textStyle: "footnote" }),
                      foregroundStyle(colors.muted),
                    ]}
                  >
                    Ask the local iPhone model to reason before responding.
                    This setting applies only to this mobile app.
                  </Text>
                </VStack>

                <Text
                  modifiers={[
                    font({ textStyle: "footnote" }),
                    foregroundStyle(colors.muted),
                  ]}
                >
                  Your password is saved securely on this iPhone and used only
                  when you request an estimate.
                </Text>
                <Text
                  modifiers={[
                    font({ textStyle: "caption" }),
                    foregroundStyle(colors.muted),
                    accessibilityLabel("Automatic save information"),
                  ]}
                >
                  Changes are saved automatically when you leave a field.
                </Text>
              </VStack>
            </ScrollView>
          )}
        </Alert.Trigger>
        {dialog ? <Alert.Message>{dialog.message}</Alert.Message> : null}
        <Alert.Actions>
          <Button label="OK" />
        </Alert.Actions>
      </Alert>
    </Host>
  );
}
