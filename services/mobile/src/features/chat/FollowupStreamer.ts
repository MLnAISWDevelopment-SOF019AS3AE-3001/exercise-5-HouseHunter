import type { ChatMessage } from "./HousingAgent";

type Completion = { text: string; interrupted: boolean; truncated: boolean };
type Generate = (prompt: string, grammar: string, onToken: (token: string) => void) => Promise<Completion>;

export default class FollowupStreamer {
  async stream(
    messages: ChatMessage[],
    choices: string[],
    generate: Generate,
    onText: (text: string) => void,
    signal: AbortSignal,
  ): Promise<string> {
    if (signal.aborted) throw new Error("Chat cancelled.");
    const grammar = `root ::= ${choices.map((choice) => JSON.stringify(choice)).join(" | ")}`;
    const prompt = `Choose the most appropriate allowed response for the conversation.\n${messages.map((message) => `${message.role}: ${message.content}`).join("\n")}\nassistant:`;
    let text = "";
    let invalid = false;
    let finished = false;
    const result = await generate(prompt, grammar, (token) => {
      if (finished || signal.aborted || invalid) return;
      const next = text + token;
      if (!choices.some((choice) => choice.startsWith(next))) {
        invalid = true;
        return;
      }
      text = next;
      onText(text);
    });
    finished = true;
    if (signal.aborted || result.interrupted) throw new Error("Chat cancelled.");
    if (invalid || result.truncated || !choices.includes(result.text) || !result.text.startsWith(text)) {
      throw new Error("The model response was incomplete or invalid. Please try again.");
    }
    if (text !== result.text) onText(result.text);
    return result.text;
  }
}

const followup = new FollowupStreamer();
export const streamFollowup = followup.stream.bind(followup);
