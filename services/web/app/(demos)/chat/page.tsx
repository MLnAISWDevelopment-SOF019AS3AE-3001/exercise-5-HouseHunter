"use client";

import { MessageResponse } from "@/components/ai-elements/message";
import { Reasoning } from "@/components/ai-elements/reasoning";
import { FormEvent, useState } from "react";

type TraceStep = {
  tool: string;
  arguments: Record<string, unknown>;
  result: string;
};

type Turn = {
  id: string;
  mode: string;
  question: string;
  answer: string;
  reasoning: string;
  thinkingMode: boolean;
  streaming: boolean;
  trace: TraceStep[];
  error?: string;
};

type SsePayload = {
  text?: unknown;
  message?: unknown;
  detail?: unknown;
  trace?: unknown;
};

const MODES = [
  { id: "estimate", label: "Housing estimate / mortgage" },
  { id: "model-alone", label: "Model alone" },
] as const;

function parseSseFrame(
  frame: string,
): { event: string; data: SsePayload } | null {
  let event = "message";
  const data: string[] = [];

  for (const line of frame.split(/\r?\n/)) {
    if (!line || line.startsWith(":")) continue;
    const separator = line.indexOf(":");
    const field = separator < 0 ? line : line.slice(0, separator);
    const value =
      separator < 0 ? "" : line.slice(separator + 1).replace(/^ /, "");
    if (field === "event") event = value;
    if (field === "data") data.push(value);
  }

  if (data.length === 0) return null;
  return { event, data: JSON.parse(data.join("\n")) as SsePayload };
}

export default function ChatPage() {
  const [mode, setMode] = useState<(typeof MODES)[number]["id"]>("estimate");
  const [thinkingMode, setThinkingMode] = useState(false);
  const [question, setQuestion] = useState("");
  const [pending, setPending] = useState(false);
  const [turns, setTurns] = useState<Turn[]>([]);

  async function onSubmit(event: FormEvent) {
    event.preventDefault();
    const text = question.trim();
    if (!text || pending) return;

    const turnId = crypto.randomUUID();
    const selectedMode = mode;
    const useThinkingMode = thinkingMode;
    setTurns((current) => [
      ...current,
      {
        id: turnId,
        mode: selectedMode,
        question: text,
        answer: "",
        reasoning: "",
        thinkingMode: useThinkingMode,
        streaming: true,
        trace: [],
      },
    ]);
    setPending(true);

    const updateTurn = (changes: Partial<Turn>) => {
      setTurns((current) =>
        current.map((turn) =>
          turn.id === turnId ? { ...turn, ...changes } : turn,
        ),
      );
    };

    try {
      const response = await fetch("/api/chat/query", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          question: text,
          mode: selectedMode,
          thinking_mode: useThinkingMode,
        }),
      });

      if (!response.ok) {
        const payload = (await response.json()) as SsePayload;
        const detail =
          typeof payload.message === "string"
            ? payload.message
            : typeof payload.detail === "string"
              ? payload.detail
              : "The agent could not answer.";
        throw new Error(detail);
      }
      if (!response.body) {
        throw new Error("The agent returned an empty response stream.");
      }

      const reader = response.body.getReader();
      const decoder = new TextDecoder();
      let buffer = "";
      let answer = "";
      let reasoning = "";
      let complete = false;

      const handleFrame = (frame: string) => {
        const parsed = parseSseFrame(frame);
        if (!parsed) return;
        if (parsed.event === "delta" && typeof parsed.data.text === "string") {
          answer += parsed.data.text;
          updateTurn({ answer });
        } else if (
          parsed.event === "reasoning" &&
          typeof parsed.data.text === "string"
        ) {
          reasoning += parsed.data.text;
          updateTurn({ reasoning });
        } else if (parsed.event === "done") {
          complete = true;
          updateTurn({
            streaming: false,
            trace: Array.isArray(parsed.data.trace)
              ? (parsed.data.trace as TraceStep[])
              : [],
          });
        } else if (parsed.event === "error") {
          throw new Error(
            typeof parsed.data.message === "string"
              ? parsed.data.message
              : "The agent could not answer.",
          );
        }
      };

      while (true) {
        const { done, value } = await reader.read();
        buffer += decoder.decode(value, { stream: !done });
        let separator = /\r?\n\r?\n/.exec(buffer);
        while (separator) {
          handleFrame(buffer.slice(0, separator.index));
          buffer = buffer.slice(separator.index + separator[0].length);
          separator = /\r?\n\r?\n/.exec(buffer);
        }
        if (done) break;
      }
      if (buffer.trim()) handleFrame(buffer);
      if (!complete) throw new Error("The response stream ended unexpectedly.");
    } catch (error) {
      updateTurn({
        streaming: false,
        error: error instanceof Error ? error.message : "Request failed",
      });
    } finally {
      setPending(false);
    }
  }

  return (
    <section className="space-y-6">
      <div className="space-y-2">
        <h1 className="font-serif text-3xl font-semibold tracking-tight">
          Chat
        </h1>
        <p className="text-muted-foreground">
          Ask for a Helsinki housing-price estimate by providing a year, postal
          code, and housing type (Kerrostalo yksiöt, Kerrostalo kaksiot,
          Kerrostalo kolmiot+, or Rivitalot yhteensä). Estimates are returned in
          EUR/m2. Model alone does not use the prediction service.
        </p>
      </div>
      <form onSubmit={onSubmit} className="space-y-4">
        <fieldset className="space-y-2">
          <legend className="text-sm font-medium">Mode</legend>
          <div className="flex flex-wrap gap-2">
            {MODES.map((item) => (
              <label
                key={item.id}
                className="border-input bg-card flex items-center gap-2 rounded-md border px-3 py-2 text-sm"
              >
                <input
                  type="radio"
                  name="mode"
                  value={item.id}
                  checked={mode === item.id}
                  onChange={() => setMode(item.id)}
                />
                {item.label}
              </label>
            ))}
          </div>
        </fieldset>
        <label className="border-input bg-card flex w-fit items-center gap-2 rounded-md border px-3 py-2 text-sm">
          <input
            type="checkbox"
            checked={thinkingMode}
            onChange={(event) => setThinkingMode(event.target.checked)}
            disabled={pending}
          />
          Thinking mode
        </label>
        <p className="text-muted-foreground -mt-2 text-xs">
          Requests higher reasoning effort; availability depends on the model.
        </p>
        <label className="block text-sm font-medium" htmlFor="question">
          Question
        </label>
        <textarea
          id="question"
          value={question}
          onChange={(event) => setQuestion(event.target.value)}
          rows={5}
          className="border-input bg-card w-full rounded-md border px-3 py-2"
        />
        <button
          type="submit"
          disabled={pending}
          className="bg-primary text-primary-foreground h-10 rounded-md px-4 text-sm font-medium disabled:opacity-60"
        >
          {pending ? "Generating…" : "Ask"}
        </button>
      </form>
      <ol className="space-y-4">
        {turns.map((turn) => (
          <li
            key={turn.id}
            className="bg-card space-y-3 rounded-2xl border p-5"
          >
            <p className="text-muted-foreground text-sm">            {MODES.find((item) => item.id === turn.mode)?.label ?? turn.mode}</p>
            <p className="font-medium">{turn.question}</p>
            {turn.thinkingMode && (
              <Reasoning isStreaming={turn.streaming} className="text-xs">
                {turn.reasoning}
              </Reasoning>
            )}
            {turn.streaming && (
              <p className="text-muted-foreground text-sm" role="status">
                {turn.answer
                  ? "Streaming answer…"
                  : turn.thinkingMode
                    ? "Thinking…"
                    : "Generating answer…"}
              </p>
            )}
            {turn.answer && <MessageResponse>{turn.answer}</MessageResponse>}
            {turn.error && <p className="text-destructive">{turn.error}</p>}
            {!turn.streaming && !turn.error && (
              <pre className="bg-muted overflow-x-auto rounded-md p-3 text-xs">
                {JSON.stringify(turn.trace, null, 2)}
              </pre>
            )}
          </li>
        ))}
      </ol>
    </section>
  );
}
