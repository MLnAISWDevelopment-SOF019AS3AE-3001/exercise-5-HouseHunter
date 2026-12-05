import { initLlama, LlamaContext } from "llama.rn";
import { useFocusEffect } from "expo-router";
import { useCallback, useEffect, useRef, useState } from "react";
import { ActivityIndicator, KeyboardAvoidingView, Platform, ScrollView, ScrollViewInstance, Text, View } from "react-native";
import { agentTurn, ChatMessage, instructions, predictionTool, unguardedInstructions } from "../agent";
import { streamFollowup } from "../followup";
import { getModelPath } from "../model";
import { predict } from "../prediction";
import { loadResponseGuardrails, loadSettings } from "../settings";
import { Action, ErrorText, Field, messageOf, Screen, styles } from "../ui";

type DisplayMessage = ChatMessage & { guardrailsOff?: boolean };

export default function Chat() {
  const [messages, setMessages] = useState<DisplayMessage[]>([]);
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [draft, setDraft] = useState("");
  const [guardrails, setGuardrails] = useState<boolean | null>(null);
  const [draftGuardrails, setDraftGuardrails] = useState(true);
  const context = useRef<LlamaContext | null>(null);
  const current = useRef<AbortController | null>(null);
  const scroll = useRef<ScrollViewInstance>(null);
  const active = useRef(true);
  const lock = useRef(false);
  const guardrailRead = useRef(0);

  useFocusEffect(useCallback(() => {
    const request = ++guardrailRead.current;
    loadResponseGuardrails().then((value) => {
      if (request === guardrailRead.current) setGuardrails(value);
    }).catch((e: unknown) => {
      if (request === guardrailRead.current) { setGuardrails(null); setError(messageOf(e)); }
    });
    return () => { if (request === guardrailRead.current) guardrailRead.current++; };
  }, []));

  useEffect(() => {
    active.current = true;
    return () => {
      active.current = false;
      current.current?.abort();
      const instance = context.current;
      context.current = null;
      if (instance) void instance.stopCompletion().then(() => instance.release()).catch(console.error);
    };
  }, []);

  async function send() {
    const question = text.trim();
    if (!question || lock.current) return;
    lock.current = true;
    setBusy(true);
    setError("");
    setDraft("");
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
      const answer = await agentTurn(next, (history, onContent) => instance.completion({
        messages: [{ role: "system", content: turnGuardrails ? instructions : unguardedInstructions }, ...history.map(({ role, content }) => ({ role, content }))],
        tools: [predictionTool],
        tool_choice: "auto",
        jinja: true,
        n_predict: 512,
        temperature: 0.1,
      }, onContent ? ({ content }) => { if (content !== undefined) onContent(content); } : undefined), (input) => predict({ url: settings.apiUrl, courseKey: settings.courseKey }, input, controller.signal), controller.signal,
      (history, choices, onText, signal) => streamFollowup(history, choices,
        (prompt, grammar, onToken) => instance.completion({
          prompt,
          grammar,
          n_predict: 512,
          temperature: 0.1,
        }, ({ token }) => onToken(token)),
        onText, signal),
      (partial) => { if (active.current && !controller.signal.aborted) setDraft(partial); }, turnGuardrails);
      if (active.current) setMessages([...next, { role: "assistant", content: answer, guardrailsOff: !turnGuardrails }]);
    } catch (e) {
      if (active.current) setError(messageOf(e));
    } finally {
      current.current = null;
      lock.current = false;
      if (active.current) { setDraft(""); setBusy(false); }
    }
  }

  function cancel() {
    current.current?.abort();
    if (context.current) void context.current.stopCompletion().catch((e: unknown) => setError(messageOf(e)));
  }

  return <Screen><KeyboardAvoidingView behavior={Platform.OS === "ios" ? "padding" : undefined} style={{ flex: 1 }}>
    <ScrollView ref={scroll} onContentSizeChange={() => { if (busy) scroll.current?.scrollToEnd({ animated: false }); }} contentContainerStyle={styles.page} keyboardShouldPersistTaps="handled">
      <Text style={styles.subtitle}>Chat runs locally. Price estimates require the configured online prediction service. The model was trained on 2015–2025 data and may not recognize every postal code.</Text>
      {messages.map((message, index) => <View key={index} style={[styles.card, message.role === "user" && { backgroundColor: "#d4eee5", marginLeft: 30 }]}>
        <Text style={styles.label}>{message.role === "user" ? "You" : message.guardrailsOff ? "Housing agent · Guardrails off" : "Housing agent"}</Text>
        <Text style={styles.subtitle} selectable>{message.content}</Text>
      </View>)}
      {!!draft && <View style={styles.card}>
        <Text style={styles.label}>{draftGuardrails ? "Housing agent" : "Housing agent · Guardrails off"}</Text>
        <Text style={styles.subtitle} selectable>{draft}</Text>
      </View>}
      {busy && <><ActivityIndicator /><Text style={styles.subtitle}>Working on your request...</Text><Action title="Cancel" secondary onPress={cancel} /></>}
      <ErrorText message={error} />
    </ScrollView>
    <View style={styles.page}>
      {guardrails === false && <Text style={styles.error}>Unverified model responses may invent prices or facts. Tool input validation remains enabled.</Text>}
      <Field label="Message" value={text} onChangeText={setText} placeholder="Ask about a Helsinki price estimate" multiline maxLength={4000} editable={!busy} />
      <Action title="Send" onPress={send} disabled={busy || !text.trim()} />
    </View>
  </KeyboardAvoidingView></Screen>;
}
