import type { LlamaContext } from "llama.rn";
import { agentTurn, ChatMessage, instructions, predictionTool, unguardedInstructions } from "./HousingAgent";
import { streamFollowup } from "./FollowupStreamer";
import { releaseContext, stopCompletion } from "../model/LlamaLifecycle";
import type { getModelPath } from "../model/ModelStore";
import { predict } from "../prediction";
import type { Settings } from "../settings/SettingsStore";

type Context = Pick<LlamaContext, "completion" | "release" | "stopCompletion">;

export default class ChatWorkflow {
  private context: Context | null = null;

  constructor(
    private readonly findModel: typeof getModelPath,
    private readonly initialize: (path: string) => Promise<Context>,
  ) {}

  async run(
    messages: ChatMessage[],
    settings: Settings,
    guardrails: boolean,
    signal: AbortSignal,
    isActive: () => boolean,
    onText: (text: string) => void,
    onReasoning: (text: string) => void,
  ) {
    const path = await this.findModel();
    if (!path) throw new Error("Download the selected model in Settings before using local chat.");
    if (signal.aborted) throw new Error("Chat cancelled.");
    if (!this.context) {
      const instance = await this.initialize(path);
      if (signal.aborted || !isActive()) {
        await instance.release();
        throw new Error("Chat cancelled.");
      }
      this.context = instance;
    }
    const instance = this.context;
    return agentTurn(messages, (history, onContent, onReasoningUpdate) => instance.completion({
      messages: [{ role: "system", content: guardrails ? instructions : unguardedInstructions }, ...history.map(({ role, content }) => ({ role, content }))],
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
      if (reasoning_content !== undefined) onReasoningUpdate?.(reasoning_content);
    }), (input) => predict({ url: settings.apiUrl, courseKey: settings.courseKey }, input, signal), signal,
    (history, choices, update, followupSignal) => streamFollowup(history, choices,
      (prompt, grammar, onToken) => instance.completion({
        prompt,
        grammar,
        n_predict: 512,
        temperature: 0.1,
      }, ({ token }) => onToken(token)),
      update, followupSignal),
    onText, guardrails, onReasoning);
  }

  async stop() {
    if (this.context) await stopCompletion(this.context);
  }

  async release() {
    const context = this.context;
    this.context = null;
    if (context) await releaseContext(context);
  }
}
