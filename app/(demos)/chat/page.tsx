"use client";

import { FormEvent, useState } from "react";

type TraceStep = {
  tool: string;
  arguments: Record<string, unknown>;
  result: string;
};

type Turn = {
  mode: string;
  question: string;
  answer: string;
  trace: TraceStep[];
  error?: string;
};

const MODES = [
  { id: "price", label: "Price" },
  { id: "area", label: "Area" },
  { id: "both", label: "Both" },
  { id: "model-alone", label: "Model alone" },
] as const;

export default function ChatPage() {
  const [mode, setMode] = useState<(typeof MODES)[number]["id"]>("price");
  const [question, setQuestion] = useState("");
  const [pending, setPending] = useState(false);
  const [turns, setTurns] = useState<Turn[]>([]);

  async function onSubmit(event: FormEvent) {
    event.preventDefault();
    const text = question.trim();
    if (!text || pending) return;
    setPending(true);
    try {
      const response = await fetch("/api/chat/query", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ question: text, mode }),
      });
      const payload = await response.json();
      if (!response.ok) {
        const detail =
          typeof payload?.detail === "string"
            ? payload.detail
            : "The agent could not answer.";
        setTurns((current) => [
          ...current,
          { mode, question: text, answer: "", trace: [], error: detail },
        ]);
        return;
      }
      setTurns((current) => [
        ...current,
        {
          mode,
          question: text,
          answer: payload.answer ?? "",
          trace: payload.trace ?? [],
        },
      ]);
    } catch (error) {
      const message = error instanceof Error ? error.message : "Request failed";
      setTurns((current) => [
        ...current,
        { mode, question: text, answer: "", trace: [], error: message },
      ]);
    } finally {
      setPending(false);
    }
  }

  return (
    <section className="space-y-6">
      <div className="space-y-2">
        <h1 className="font-serif text-3xl font-semibold tracking-tight">Chat</h1>
        <p className="text-muted-foreground">
          Ask about apartment prices per m² in Helsinki postcode areas. The
          trace under the answer shows which tools HouseHunter used. The first
          answer can wait while the language model starts.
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
          {pending ? "Waiting for the answer…" : "Ask"}
        </button>
      </form>
      <ol className="space-y-4">
        {turns.map((turn, index) => (
          <li key={`${turn.mode}-${index}`} className="bg-card space-y-3 rounded-2xl border p-5">
            <p className="text-muted-foreground text-sm">{turn.mode}</p>
            <p className="font-medium">{turn.question}</p>
            {turn.error ? (
              <p className="text-destructive">{turn.error}</p>
            ) : (
              <p className="whitespace-pre-wrap">{turn.answer}</p>
            )}
            <pre className="bg-muted overflow-x-auto rounded-md p-3 text-xs">
              {JSON.stringify(turn.trace, null, 2)}
            </pre>
          </li>
        ))}
      </ol>
    </section>
  );
}
