import { initLlama, LlamaContext } from "llama.rn";
import { useFocusEffect } from "expo-router";
import { useCallback, useEffect, useRef, useState } from "react";
import { ActivityIndicator, Alert, KeyboardAvoidingView, Linking, Platform, Pressable, ScrollView, ScrollViewInstance, StyleSheet, Text, TextInput, TurboModuleRegistry, View } from "react-native";
import { EnrichedMarkdownText, MarkdownStyle } from "react-native-enriched-markdown";
import { agentTurn, ChatMessage, instructions, predictionTool, unguardedInstructions } from "../agent";
import { streamFollowup } from "../followup";
import { releaseContext, stopCompletion } from "../llama-lifecycle";
import { validateMarkdownLink } from "../markdown-link";
import { getModelPath } from "../model";
import { predict } from "../prediction";
import { loadGuardrailsWarnings, loadResponseGuardrails, loadSettings, saveGuardrailsWarnings } from "../settings";
import { colors, ErrorText, GuardrailsWarning, messageOf, Screen, styles } from "../ui";

type DisplayMessage = ChatMessage & { guardrailsOff?: boolean; reasoning?: string };

const markdownAvailable = Platform.OS === "web" || TurboModuleRegistry.get("EnrichedMarkdownParser") !== null;

const markdownStyle: MarkdownStyle = {
  paragraph: { color: colors.muted, fontSize: 15, lineHeight: 22 },
  list: { color: colors.muted, fontSize: 15, lineHeight: 22 },
  blockquote: { color: colors.muted, fontSize: 15, lineHeight: 22, borderColor: colors.border },
  h1: { color: colors.ink }, h2: { color: colors.ink }, h3: { color: colors.ink },
  h4: { color: colors.ink }, h5: { color: colors.ink }, h6: { color: colors.ink },
  link: { color: colors.accent, underline: true },
  code: { color: colors.ink, backgroundColor: colors.background },
  codeBlock: { color: colors.ink, backgroundColor: colors.background },
  table: { color: colors.muted, borderColor: colors.border },
};

function openMarkdownLink(value: string) {
  let url: string;
  try {
    url = validateMarkdownLink(value);
  } catch (error) {
    Alert.alert("Cannot open link", messageOf(error));
    return;
  }
  Alert.alert("Open external link?", url, [
    { text: "Cancel", style: "cancel" },
    { text: "Open", onPress: () => { void Linking.openURL(url).catch((error: unknown) => Alert.alert("Cannot open link", messageOf(error))); } },
  ]);
}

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
    onLinkPress={({ url }) => openMarkdownLink(url)}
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

function Reasoning({ text, streaming = false }: { text: string; streaming?: boolean }) {
  const [expanded, setExpanded] = useState(true);
  return <View style={chatStyles.reasoning}>
    <View style={chatStyles.heading}>
      <Pressable accessibilityRole="button" accessibilityLabel="Model reasoning, unverified" accessibilityState={{ expanded }} onPress={() => setExpanded(!expanded)} style={chatStyles.reasoningToggle}>
        <Text style={styles.label}>Model reasoning {expanded ? "▾" : "▸"}</Text>
      </Pressable>
      <WarningIcon title="Unverified model reasoning" message="Model reasoning can invent prices or facts, even when response guardrails are on. It is not an API prediction." />
    </View>
    {expanded && <MarkdownMessage text={text} streaming={streaming} />}
  </View>;
}

export default function Chat() {
  const [messages, setMessages] = useState<DisplayMessage[]>([]);
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [draft, setDraft] = useState("");
  const [draftReasoning, setDraftReasoning] = useState("");
  const [guardrails, setGuardrails] = useState<boolean | null>(null);
  const [showWarnings, setShowWarnings] = useState<boolean | null>(null);
  const [savingWarning, setSavingWarning] = useState(false);
  const [warningError, setWarningError] = useState("");
  const [draftGuardrails, setDraftGuardrails] = useState(true);
  const context = useRef<LlamaContext | null>(null);
  const current = useRef<AbortController | null>(null);
  const scroll = useRef<ScrollViewInstance>(null);
  const active = useRef(true);
  const lock = useRef(false);
  const guardrailRead = useRef(0);
  const warningRead = useRef(0);
  const warningSaveLock = useRef(false);

  useFocusEffect(useCallback(() => {
    const request = ++guardrailRead.current;
    loadResponseGuardrails().then((value) => {
      if (request === guardrailRead.current) setGuardrails(value);
    }).catch((e: unknown) => {
      if (request === guardrailRead.current) { setGuardrails(null); setError(messageOf(e)); }
    });
    return () => { if (request === guardrailRead.current) guardrailRead.current++; };
  }, []));

  useFocusEffect(useCallback(() => {
    const request = ++warningRead.current;
    loadGuardrailsWarnings().then((value) => {
      if (request === warningRead.current) { setShowWarnings(value); setWarningError(""); }
    }).catch((e: unknown) => {
      if (request === warningRead.current) { setShowWarnings(null); setWarningError(messageOf(e)); }
    });
    return () => { if (request === warningRead.current) warningRead.current++; };
  }, []));

  useEffect(() => {
    active.current = true;
    return () => {
      active.current = false;
      current.current?.abort();
      const instance = context.current;
      context.current = null;
      if (instance) void releaseContext(instance).catch(console.error);
    };
  }, []);

  async function send() {
    const question = text.trim();
    if (!question || lock.current) return;
    lock.current = true;
    setBusy(true);
    setError("");
    setDraft("");
    setDraftReasoning("");
    setText("");
    const next: DisplayMessage[] = [...messages, { role: "user", content: question }];
    setMessages(next);
    const controller = new AbortController();
    current.current = controller;
    try {
      const request = ++guardrailRead.current;
      const [settings, turnGuardrails] = await Promise.all([loadSettings(), loadResponseGuardrails()]);
      if (active.current) {
        setDraftGuardrails(turnGuardrails);
        if (request === guardrailRead.current) setGuardrails(turnGuardrails);
      }
      const path = await getModelPath();
      if (!path) throw new Error("Download the selected model in Settings before using local chat.");
      if (controller.signal.aborted) throw new Error("Chat cancelled.");
      if (!context.current) {
        const instance = await initLlama({ model: path, n_ctx: 4096, n_gpu_layers: 99 });
        if (controller.signal.aborted || !active.current) {
          await instance.release();
          throw new Error("Chat cancelled.");
        }
        context.current = instance;
      }
      const instance = context.current;
      let reasoning = "";
      const answer = await agentTurn(next, (history, onContent, onReasoning) => instance.completion({
        messages: [{ role: "system", content: turnGuardrails ? instructions : unguardedInstructions }, ...history.map(({ role, content }) => ({ role, content }))],
        tools: [predictionTool],
        tool_choice: "auto",
        jinja: true,
        enable_thinking: true,
        reasoning_format: "auto",
        thinking_budget_tokens: 512,
        n_predict: 1024,
        temperature: 0.1,
      }, ({ content, reasoning_content }) => {
        if (content !== undefined) onContent?.(content);
        if (reasoning_content !== undefined) onReasoning?.(reasoning_content);
      }), (input) => predict({ url: settings.apiUrl, courseKey: settings.courseKey }, input, controller.signal), controller.signal,
      (history, choices, onText, signal) => streamFollowup(history, choices,
        (prompt, grammar, onToken) => instance.completion({
          prompt,
          grammar,
          n_predict: 512,
          temperature: 0.1,
        }, ({ token }) => onToken(token)),
        onText, signal),
      (partial) => { if (active.current && !controller.signal.aborted) setDraft(partial); }, turnGuardrails,
      (partial) => {
        reasoning = partial;
        if (active.current && !controller.signal.aborted) setDraftReasoning(partial);
      });
      if (active.current) setMessages([...next, { role: "assistant", content: answer, guardrailsOff: !turnGuardrails, reasoning }]);
    } catch (e) {
      if (active.current) setError(messageOf(e));
    } finally {
      current.current = null;
      lock.current = false;
      if (active.current) { setDraft(""); setDraftReasoning(""); setBusy(false); }
    }
  }

  function cancel() {
    current.current?.abort();
    if (context.current) void stopCompletion(context.current).catch((e: unknown) => setError(messageOf(e)));
  }

  async function dismissWarning() {
    if (warningSaveLock.current) return;
    warningSaveLock.current = true;
    setSavingWarning(true);
    setWarningError("");
    try {
      await saveGuardrailsWarnings(false);
      warningRead.current++;
      if (active.current) setShowWarnings(false);
    } catch (e) {
      if (active.current) setWarningError(messageOf(e));
    } finally {
      warningSaveLock.current = false;
      if (active.current) setSavingWarning(false);
    }
  }

  return <Screen><KeyboardAvoidingView behavior={Platform.OS === "ios" ? "padding" : undefined} style={{ flex: 1 }}>
    <ScrollView ref={scroll} style={chatStyles.messages} onContentSizeChange={() => { if (busy) scroll.current?.scrollToEnd({ animated: false }); }} contentContainerStyle={chatStyles.messageList} keyboardShouldPersistTaps="handled">
      <Text style={styles.subtitle}>Chat is local; estimates need the online service. Training data covers 2015–2025 and may not include every postal code.</Text>
      {!markdownAvailable && <ErrorText message="Markdown is unavailable in this development build. Rebuild and install the app to enable it." />}
      {messages.map((message, index) => <View key={index} style={[chatStyles.message, message.role === "user" && chatStyles.userMessage]}>
        {message.role === "user" ? <Text style={styles.label}>You</Text> : <AgentLabel guardrailsOff={message.guardrailsOff} />}
        {!!message.reasoning && <Reasoning text={message.reasoning} />}
        {message.role === "user" ? <Text style={styles.subtitle} selectable>{message.content}</Text> : <MarkdownMessage text={message.content} />}
      </View>)}
      {!!(draft || draftReasoning) && <View style={chatStyles.message}>
        <AgentLabel guardrailsOff={!draftGuardrails} />
        {!!draftReasoning && <Reasoning text={draftReasoning} streaming />}
        {!!draft && <MarkdownMessage text={draft} streaming />}
      </View>}
      {busy && <View style={chatStyles.progress}>
        <ActivityIndicator />
        <Text style={[styles.subtitle, { flex: 1 }]}>Working on your request...</Text>
        <Pressable accessibilityRole="button" onPress={cancel} style={chatStyles.cancel}><Text style={styles.label}>Cancel</Text></Pressable>
      </View>}
      <ErrorText message={error} />
    </ScrollView>
    <View style={chatStyles.composer}>
      {guardrails === false && showWarnings && <GuardrailsWarning onDismiss={dismissWarning} disabled={savingWarning} />}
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
