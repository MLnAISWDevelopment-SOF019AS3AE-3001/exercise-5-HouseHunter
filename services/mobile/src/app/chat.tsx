import { useFocusEffect } from "expo-router";
import { initLlama } from "llama.rn";
import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from "react";
import { ActivityIndicator, Alert, KeyboardAvoidingView, Linking, Platform, Pressable, ScrollView, ScrollViewInstance, StyleSheet, Text, TextInput, TurboModuleRegistry, useWindowDimensions, View } from "react-native";
import { EnrichedMarkdownText, MarkdownStyle } from "react-native-enriched-markdown";
import ChatSession from "../features/chat/ChatSession";
import { lookupPostalCodes } from "../features/chat/PostalLookupClient";
import MarkdownLinkOpener from "../shared/MarkdownLinkOpener";
import { getModelPath } from "../features/model/ModelStore";
import { useSettingsState } from "../features/settings/useSettingsState";
import { predict } from "../features/prediction";
import { colors, ErrorText, GuardrailsWarning, messageOf, Screen, styles } from "../components/ui";

const markdownAvailable = Platform.OS === "web" || TurboModuleRegistry.get("EnrichedMarkdownParser") !== null;

const BODY_FONT_SIZE = 15;
const BODY_LINE_HEIGHT = 22;

const markdownStyle: MarkdownStyle = {
  paragraph: { color: colors.muted, fontSize: BODY_FONT_SIZE, lineHeight: BODY_LINE_HEIGHT },
  list: { color: colors.muted, fontSize: BODY_FONT_SIZE, lineHeight: BODY_LINE_HEIGHT },
  blockquote: { color: colors.muted, fontSize: BODY_FONT_SIZE, lineHeight: BODY_LINE_HEIGHT, borderColor: colors.border },
  h1: { color: colors.ink }, h2: { color: colors.ink }, h3: { color: colors.ink },
  h4: { color: colors.ink }, h5: { color: colors.ink }, h6: { color: colors.ink },
  link: { color: colors.accent, underline: true },
  code: { color: colors.ink, fontSize: BODY_FONT_SIZE, backgroundColor: colors.background },
  codeBlock: { color: colors.ink, fontSize: BODY_FONT_SIZE, backgroundColor: colors.background },
  table: { color: colors.muted, borderColor: colors.border },
};

const linkOpener = new MarkdownLinkOpener(
  (url, open) => Alert.alert("Open external link?", url, [
    { text: "Cancel", style: "cancel" },
    { text: "Open", onPress: open },
  ]),
  (url) => Linking.openURL(url),
  (message) => Alert.alert("Cannot open link", message),
);

function MarkdownMessage({ text, streaming = false }: { text: string; streaming?: boolean }) {
  if (!markdownAvailable) return <Text style={styles.subtitle} selectable>{text}</Text>;
  return <EnrichedMarkdownText
    markdown={text}
    flavor="github"
    markdownStyle={markdownStyle}
    md4cFlags={{ hardSoftBreaks: true, latexMath: false }}
    streamingAnimation={streaming}
    selectable
    enableLinkPreview={false}
    enableTaskListItemToggle={false}
    onLinkPress={({ url }) => linkOpener.open(url)}
    resolveImageSource={() => ({ uri: "" })}
  />;
}

function WarningIcon({ title, message }: { title: string; message: string }) {
  return <Pressable accessibilityRole="button" accessibilityLabel={`${title}. Show details`} onPress={() => Alert.alert(title, message)} style={chatStyles.warningButton}>
    <View style={chatStyles.warningIcon}><Text accessible={false} style={chatStyles.warningMark}>!</Text></View>
  </Pressable>;
}

function AgentLabel({ guardrailsOff }: { guardrailsOff?: boolean }) {
  return <View style={chatStyles.heading}>
    <Text style={styles.label}>Housing agent</Text>
    {guardrailsOff && <WarningIcon title="Response guardrails off" message="Response guardrails were off for this message. Model text may invent prices or facts; tool input validation remains enabled." />}
  </View>;
}

function Reasoning({ text, maxLines, streaming = false }: { text: string; maxLines: number; streaming?: boolean }) {
  const [expanded, setExpanded] = useState(true);
  const scroll = useRef<ScrollViewInstance>(null);
  const { fontScale } = useWindowDimensions();
  return <View style={chatStyles.reasoning}>
    <View style={chatStyles.heading}>
      <Pressable accessibilityRole="button" accessibilityLabel="Model reasoning, unverified" accessibilityState={{ expanded }} onPress={() => setExpanded(!expanded)} style={chatStyles.reasoningToggle}>
        <Text style={styles.label}>Model reasoning {expanded ? "▾" : "▸"}</Text>
      </Pressable>
      <WarningIcon title="Unverified model reasoning" message="Model reasoning can invent prices or facts, even when response guardrails are on. It is not an API prediction." />
    </View>
    {expanded && <ScrollView ref={scroll} accessibilityLabel="Model reasoning content" nestedScrollEnabled style={{ maxHeight: maxLines * BODY_LINE_HEIGHT * fontScale }} onContentSizeChange={() => { if (streaming) scroll.current?.scrollToEnd({ animated: false }); }}>
      <MarkdownMessage text={text} streaming={streaming} />
    </ScrollView>}
  </View>;
}

export default function Chat() {
  const [text, setText] = useState("");
  const [session] = useState(() => new ChatSession({
    findModel: getModelPath,
    initialize: (path) => initLlama({ model: path, n_ctx: 4096, n_gpu_layers: 99 }),
    loadAgentTools: () => useSettingsState.getState().loadAgentTools(),
    loadSettings: () => useSettingsState.getState().loadSettings(),
    loadGuardrails: () => useSettingsState.getState().loadGuardrails(),
    predict,
    lookupPostalCodes,
  }));
  const { messages, busy, error, draft, draftReasoning, draftGuardrails } = useSyncExternalStore(session.subscribe, session.getSnapshot);
  const guardrails = useSettingsState((state) => state.guardrails);
  const showWarnings = useSettingsState((state) => state.showWarnings);
  const reasoningMaxLines = useSettingsState((state) => state.settings?.reasoningMaxLines ?? 5);
  const [reasoningError, setReasoningError] = useState("");
  const [guardrailError, setGuardrailError] = useState("");
  const [warningError, setWarningError] = useState("");
  const [savingWarning, setSavingWarning] = useState(false);
  const warningSaveLock = useRef(false);
  const mounted = useRef(false);
  const scroll = useRef<ScrollViewInstance>(null);

  useFocusEffect(useCallback(() => {
    let active = true;
    const state = useSettingsState.getState();
    void state.loadSettings().then(() => {
      if (active) setReasoningError("");
    }).catch((error: unknown) => { if (active) setReasoningError(messageOf(error)); });
    void state.loadGuardrails().then(() => {
      if (active) setGuardrailError("");
    }).catch((error: unknown) => { if (active) setGuardrailError(messageOf(error)); });
    void state.loadWarnings().then(() => {
      if (active) setWarningError("");
    }).catch((error: unknown) => { if (active) setWarningError(messageOf(error)); });
    return () => { active = false; };
  }, []));

  useEffect(() => {
    mounted.current = true;
    session.activate();
    return () => {
      mounted.current = false;
      void session.release().catch(console.error);
    };
  }, [session]);

  async function dismissWarning() {
    if (warningSaveLock.current) return;
    warningSaveLock.current = true;
    setSavingWarning(true);
    setWarningError("");
    try {
      await useSettingsState.getState().saveWarnings(false);
      if (mounted.current) setWarningError("");
    } catch (error) {
      if (mounted.current) setWarningError(messageOf(error));
    } finally {
      warningSaveLock.current = false;
      if (mounted.current) setSavingWarning(false);
    }
  }

  function send() {
    const question = text.trim();
    if (!question || session.getSnapshot().busy) return;
    setText("");
    void session.send(question);
  }

  return <Screen><KeyboardAvoidingView behavior={Platform.OS === "ios" ? "padding" : undefined} style={{ flex: 1 }}>
    <ScrollView ref={scroll} style={chatStyles.messages} onContentSizeChange={() => { if (busy) scroll.current?.scrollToEnd({ animated: false }); }} contentContainerStyle={chatStyles.messageList} keyboardShouldPersistTaps="handled">
      <Text style={styles.subtitle}>Chat is local; estimates need the online service. Training data covers 2015–2025 and may not include every postal code.</Text>
      {!markdownAvailable && <ErrorText message="Markdown is unavailable in this development build. Rebuild and install the app to enable it." />}
      {messages.map((message, index) => <View key={index} style={[chatStyles.message, message.role === "user" && chatStyles.userMessage]}>
        {message.role === "user" ? <Text style={styles.label}>You</Text> : <AgentLabel guardrailsOff={message.guardrailsOff} />}
        {!!message.reasoning && <Reasoning text={message.reasoning} maxLines={reasoningMaxLines} />}
        {message.role === "user" ? <Text style={styles.subtitle} selectable>{message.content}</Text> : <MarkdownMessage text={message.content} />}
      </View>)}
      {!!(draft || draftReasoning) && <View style={chatStyles.message}>
        <AgentLabel guardrailsOff={!draftGuardrails} />
        {!!draftReasoning && <Reasoning text={draftReasoning} maxLines={reasoningMaxLines} streaming />}
        {!!draft && <MarkdownMessage text={draft} streaming />}
      </View>}
      {busy && <View style={chatStyles.progress}>
        <ActivityIndicator />
        <Text style={[styles.subtitle, { flex: 1 }]}>Working on your request...</Text>
        <Pressable accessibilityRole="button" onPress={() => { void session.cancel(); }} style={chatStyles.cancel}><Text style={styles.label}>Cancel</Text></Pressable>
      </View>}
      <ErrorText message={error} />
      <ErrorText message={reasoningError} />
      <ErrorText message={guardrailError} />
    </ScrollView>
    <View style={chatStyles.composer}>
      {guardrails === false && showWarnings && <GuardrailsWarning onDismiss={() => { void dismissWarning(); }} disabled={savingWarning} />}
      <ErrorText message={warningError} />
      <View style={chatStyles.inputRow}>
        <TextInput accessibilityLabel="Message" value={text} onChangeText={setText} placeholder="Ask about a Helsinki price estimate" placeholderTextColor={colors.muted} multiline maxLength={4000} editable={!busy} style={chatStyles.input} />
        <Pressable accessibilityRole="button" accessibilityLabel="Send message" accessibilityState={{ disabled: busy || !text.trim() }} disabled={busy || !text.trim()} onPress={send} style={[chatStyles.send, (busy || !text.trim()) && { opacity: 0.5 }]}>
          <View style={chatStyles.sendIcon}><Text accessible={false} style={chatStyles.sendArrow}>↑</Text></View>
        </Pressable>
      </View>
    </View>
  </KeyboardAvoidingView></Screen>;
}

const chatStyles = StyleSheet.create({
  messages: { flex: 1 },
  messageList: { paddingHorizontal: 12, paddingVertical: 8, gap: 8 },
  message: { backgroundColor: colors.white, borderRadius: 14, padding: 12, gap: 4 },
  heading: { flexDirection: "row", alignItems: "center" },
  warningButton: { width: 44, height: 44, justifyContent: "center", alignItems: "center" },
  warningIcon: { width: 18, height: 18, borderRadius: 9, backgroundColor: colors.danger, justifyContent: "center", alignItems: "center" },
  warningMark: { color: colors.white, fontSize: 13, fontWeight: "700" },
  reasoning: { backgroundColor: "#ecf2f4", borderRadius: 10, paddingHorizontal: 10, paddingVertical: 4 },
  reasoningToggle: { minHeight: 44, justifyContent: "center", flexShrink: 1 },
  userMessage: { backgroundColor: "#d4eee5", marginLeft: 30 },
  progress: { flexDirection: "row", alignItems: "center", gap: 8 },
  cancel: { minHeight: 44, justifyContent: "center", paddingHorizontal: 10 },
  composer: { paddingHorizontal: 12, paddingVertical: 8, gap: 8 },
  inputRow: { flexDirection: "row", alignItems: "flex-end", borderWidth: 1, borderColor: colors.border, borderRadius: 12, backgroundColor: colors.white },
  input: { flex: 1, minHeight: 44, maxHeight: 112, paddingHorizontal: 10, paddingVertical: 8, fontSize: 16, color: colors.ink },
  send: { width: 44, height: 44, justifyContent: "center", alignItems: "center" },
  sendIcon: { width: 32, height: 32, borderRadius: 16, backgroundColor: colors.accent, alignItems: "center", justifyContent: "center" },
  sendArrow: { color: colors.white, fontSize: 23, fontWeight: "700" },
});
