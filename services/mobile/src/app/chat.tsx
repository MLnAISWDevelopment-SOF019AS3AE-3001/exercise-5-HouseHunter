import { initLlama, LlamaContext } from "llama.rn";
import { useEffect, useRef, useState } from "react";
import { ActivityIndicator, KeyboardAvoidingView, Platform, ScrollView, Text, View } from "react-native";
import { agentTurn, ChatMessage, instructions, predictionTool } from "../agent";
import { getModelPath } from "../model";
import { predict } from "../prediction";
import { loadSettings } from "../settings";
import { Action, ErrorText, Field, messageOf, Screen, styles } from "../ui";

export default function Chat() {
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const context = useRef<LlamaContext | null>(null);
  const current = useRef<AbortController | null>(null);
  const active = useRef(true);
  const lock = useRef(false);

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
    setText("");
    const next: ChatMessage[] = [...messages, { role: "user", content: question }];
    setMessages(next);
    const controller = new AbortController();
    current.current = controller;
    try {
      const settings = await loadSettings();
      const path = await getModelPath(settings.modelUrl);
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
      const answer = await agentTurn(next, (history) => instance.completion({
        messages: [{ role: "system", content: instructions }, ...history],
        tools: [predictionTool],
        tool_choice: "auto",
        jinja: true,
        n_predict: 512,
        temperature: 0.1,
      }), (input) => predict({ url: settings.apiUrl, courseKey: settings.courseKey }, input, controller.signal), controller.signal);
      if (active.current) setMessages([...next, { role: "assistant", content: answer }]);
    } catch (e) {
      if (active.current) setError(messageOf(e));
    } finally {
      current.current = null;
      lock.current = false;
      if (active.current) setBusy(false);
    }
  }

  function cancel() {
    current.current?.abort();
    if (context.current) void context.current.stopCompletion().catch((e: unknown) => setError(messageOf(e)));
  }

  return <Screen><KeyboardAvoidingView behavior={Platform.OS === "ios" ? "padding" : undefined} style={{ flex: 1 }}>
    <ScrollView contentContainerStyle={styles.page} keyboardShouldPersistTaps="handled">
      <Text style={styles.subtitle}>Chat runs locally. Price estimates require the configured online prediction service. The model was trained on 2015–2025 data and may not recognize every postal code.</Text>
      {messages.map((message, index) => <View key={index} style={[styles.card, message.role === "user" && { backgroundColor: "#d4eee5", marginLeft: 30 }]}>
        <Text style={styles.label}>{message.role === "user" ? "You" : "Housing agent"}</Text>
        <Text style={styles.subtitle} selectable>{message.content}</Text>
      </View>)}
      {busy && <><ActivityIndicator /><Text style={styles.subtitle}>Working on your request...</Text><Action title="Cancel" secondary onPress={cancel} /></>}
      <ErrorText message={error} />
    </ScrollView>
    <View style={styles.page}>
      <Field label="Message" value={text} onChangeText={setText} placeholder="Ask about a Helsinki price estimate" multiline maxLength={4000} editable={!busy} />
      <Action title="Send" onPress={send} disabled={busy || !text.trim()} />
    </View>
  </KeyboardAvoidingView></Screen>;
}
