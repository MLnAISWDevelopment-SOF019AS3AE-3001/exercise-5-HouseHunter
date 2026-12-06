import type { LlamaContext } from "llama.rn";
import { agentTurn, instructions, predictionTool, unguardedInstructions } from "./HousingAgent";
import type { ChatMessage, CompletionOptions } from "./HousingAgent";
import { streamFollowup } from "./FollowupStreamer";
import { releaseContext, stopCompletion } from "../model/LlamaLifecycle";
import type { getModelPath } from "../model/ModelStore";
import { predict } from "../prediction";
import type { loadGuardrailsWarnings, loadResponseGuardrails, loadSettings, saveGuardrailsWarnings } from "../settings/SettingsStore";
import { messageOf } from "../../shared/ErrorMessage";

type Context = Pick<LlamaContext, "completion" | "release" | "stopCompletion">;
type DisplayMessage = ChatMessage & { guardrailsOff?: boolean; reasoning?: string };
type Snapshot = Readonly<{
  messages: readonly Readonly<DisplayMessage>[];
  busy: boolean;
  error: string;
  draft: string;
  draftReasoning: string;
  draftGuardrails: boolean;
  guardrails: boolean | null;
  showWarnings: boolean | null;
  savingWarning: boolean;
  warningError: string;
}>;
type Dependencies = {
  findModel: typeof getModelPath;
  initialize: (path: string) => Promise<Context>;
  loadSettings: typeof loadSettings;
  loadGuardrails: typeof loadResponseGuardrails;
  loadWarnings: typeof loadGuardrailsWarnings;
  saveWarnings: typeof saveGuardrailsWarnings;
  predict: typeof predict;
};

export default class ChatSession {
  private context: Context | null = null;
  private cleanup: Promise<void> = Promise.resolve();
  private initializing: Promise<void> | null = null;
  private active = true;
  private current: AbortController | null = null;
  private guardrailRead = 0;
  private warningRead = 0;
  private warningSaveLock = false;
  private listeners = new Set<() => void>();
  private snapshot: Snapshot = {
    messages: [], busy: false, error: "", draft: "", draftReasoning: "",
    draftGuardrails: true, guardrails: null, showWarnings: null,
    savingWarning: false, warningError: "",
  };

  constructor(private readonly deps: Dependencies) {}

  getSnapshot = (): Snapshot => this.snapshot;

  subscribe = (listener: () => void): (() => void) => {
    this.listeners.add(listener);
    return () => { this.listeners.delete(listener); };
  };

  private update(patch: Partial<Snapshot>) {
    this.snapshot = { ...this.snapshot, ...patch };
    for (const listener of this.listeners) listener();
  }

  activate() {
    this.active = true;
  }

  focus(): () => void {
    const guardrailRequest = ++this.guardrailRead;
    const warningRequest = ++this.warningRead;
    void this.deps.loadGuardrails().then((value) => {
      if (this.active && guardrailRequest === this.guardrailRead) this.update({ guardrails: value });
    }).catch((error: unknown) => {
      if (this.active && guardrailRequest === this.guardrailRead) this.update({ guardrails: null, error: messageOf(error) });
    });
    void this.deps.loadWarnings().then((value) => {
      if (this.active && warningRequest === this.warningRead) this.update({ showWarnings: value, warningError: "" });
    }).catch((error: unknown) => {
      if (this.active && warningRequest === this.warningRead) this.update({ showWarnings: null, warningError: messageOf(error) });
    });
    return () => {
      if (guardrailRequest === this.guardrailRead) this.guardrailRead++;
      if (warningRequest === this.warningRead) this.warningRead++;
    };
  }

  async dismissWarning() {
    if (this.warningSaveLock) return;
    this.warningSaveLock = true;
    this.update({ savingWarning: true, warningError: "" });
    try {
      await this.deps.saveWarnings(false);
      this.warningRead++;
      if (this.active) this.update({ showWarnings: false });
    } catch (error) {
      if (this.active) this.update({ warningError: messageOf(error) });
    } finally {
      this.warningSaveLock = false;
      if (this.active) this.update({ savingWarning: false });
    }
  }

  async send(text: string) {
    const question = text.trim();
    if (!question || this.current || !this.active) return;
    const controller = new AbortController();
    this.current = controller;
    const messages: DisplayMessage[] = [...this.snapshot.messages, { role: "user", content: question }];
    this.update({ messages, busy: true, error: "", draft: "", draftReasoning: "" });
    const isCurrent = () => this.active && this.current === controller;
    try {
      const request = ++this.guardrailRead;
      const [settings, guardrails] = await Promise.all([this.deps.loadSettings(), this.deps.loadGuardrails()]);
      if (!isCurrent() || controller.signal.aborted) throw new Error("Chat cancelled.");
      this.update({
        draftGuardrails: guardrails,
        ...(request === this.guardrailRead ? { guardrails } : {}),
      });
      await this.cleanup;
      if (!isCurrent() || controller.signal.aborted) throw new Error("Chat cancelled.");
      const path = await this.deps.findModel();
      if (!path) throw new Error("Download the selected model in Settings before using local chat.");
      if (!isCurrent() || controller.signal.aborted) throw new Error("Chat cancelled.");
      if (!this.context) {
        const initializing = (async () => {
          const instance = await this.deps.initialize(path);
          if (!isCurrent() || controller.signal.aborted) {
            await instance.release();
          } else {
            this.context = instance;
          }
        })();
        this.initializing = initializing;
        try {
          await initializing;
        } finally {
          if (this.initializing === initializing) this.initializing = null;
        }
      }
      if (!isCurrent() || controller.signal.aborted) throw new Error("Chat cancelled.");
      const instance = this.context;
      if (!instance) throw new Error("The model context is unavailable.");
      let reasoning = "";
      const answer = await agentTurn(messages, (history, onContent, onReasoning, options?: CompletionOptions) => instance.completion({
        messages: [
          { role: "system", content: guardrails ? instructions : unguardedInstructions },
          ...(options?.systemPrompt ? [{ role: "system" as const, content: options.systemPrompt }] : []),
          ...history.map(({ role, content }) => ({ role, content })),
        ],
        ...(options?.allowTools === false ? {} : { tools: [predictionTool], tool_choice: "auto" }),
        jinja: true,
        enable_thinking: true,
        reasoning_format: "auto",
        thinking_budget_tokens: 512,
        n_predict: 1024,
        temperature: 0.1,
      }, ({ content, reasoning_content }) => {
        if (content !== undefined) onContent?.(content);
        if (reasoning_content !== undefined) onReasoning?.(reasoning_content);
      }), (input) => this.deps.predict({ url: settings.apiUrl, courseKey: settings.courseKey }, input, controller.signal), controller.signal,
      (history, choices, update, signal) => streamFollowup(history, choices,
        (prompt, grammar, onToken) => instance.completion({
          prompt, grammar, n_predict: 512, temperature: 0.1,
        }, ({ token }) => onToken(token)),
        update, signal),
      (draft) => { if (isCurrent() && !controller.signal.aborted) this.update({ draft }); }, guardrails,
      (draftReasoning) => {
        reasoning = draftReasoning;
        if (isCurrent() && !controller.signal.aborted) this.update({ draftReasoning });
      });
      if (isCurrent() && !controller.signal.aborted) {
        this.update({ messages: [...messages, { role: "assistant", content: answer, guardrailsOff: !guardrails, reasoning }] });
      }
    } catch (error) {
      if (isCurrent()) this.update({ error: messageOf(error) });
    } finally {
      if (this.current === controller) {
        this.current = null;
        if (this.active) this.update({ busy: false, draft: "", draftReasoning: "" });
      }
    }
  }

  async cancel() {
    this.current?.abort();
    try {
      if (this.context) await stopCompletion(this.context);
    } catch (error) {
      if (this.active) this.update({ error: messageOf(error) });
    }
  }

  release(): Promise<void> {
    this.active = false;
    this.guardrailRead++;
    this.warningRead++;
    this.current?.abort();
    this.current = null;
    this.snapshot = { ...this.snapshot, busy: false, draft: "", draftReasoning: "", savingWarning: false };
    const context = this.context;
    this.context = null;
    if (this.initializing) {
      this.cleanup = Promise.all([this.cleanup, this.initializing]).then(() => {});
    }
    if (context) this.cleanup = this.cleanup.then(() => releaseContext(context));
    return this.cleanup;
  }
}
