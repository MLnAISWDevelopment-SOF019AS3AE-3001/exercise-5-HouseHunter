import { formatPrediction, housingTypes, PredictionInput, validateInput } from "../prediction";
import type { PostalMatch } from "./PostalLookupClient";

export type ChatMessage = { role: "user" | "assistant"; content: string };
export type ToolCall = { function: { name: string; arguments: string } };
export type AgentCompletion = { tool_calls: ToolCall[]; interrupted: boolean; truncated: boolean; content?: string; reasoning_content?: string };
export type CompletionOptions = { systemPrompt?: string; allowTools?: boolean };
export type Complete = (messages: ChatMessage[], onContent?: (content: string) => void, onReasoning?: (reasoning: string) => void, options?: CompletionOptions) => Promise<AgentCompletion>;
export type StreamFollowup = (messages: ChatMessage[], choices: string[], onText: (text: string) => void, signal: AbortSignal) => Promise<string>;

export const predictionTool = {
  type: "function",
  function: {
    name: "predict_housing_price",
    description: "Get a Helsinki housing price estimate in EUR per square metre. Call only when the user has supplied all three inputs.",
    parameters: {
      type: "object",
      properties: {
        Vuosi: { type: "integer", description: "Year explicitly provided by the user." },
        Postinumero: { type: "string", description: "Five-digit Helsinki postal code explicitly provided by the user." },
        Talotyyppi: { type: "string", enum: housingTypes, description: "Housing type explicitly provided by the user." },
      },
      required: ["Vuosi", "Postinumero", "Talotyyppi"],
      additionalProperties: false,
    },
  },
};

export const postalLookupTool = {
  type: "function",
  function: {
    name: "lookup_postal_codes",
    description: "Find Helsinki postal codes for an area explicitly named by the user.",
    parameters: {
      type: "object",
      properties: { area: { type: "string", description: "Area name explicitly supplied by the user." } },
      required: ["area"],
      additionalProperties: false,
    },
  },
};

export const instructions = `You are a Helsinki housing estimation assistant.
Collect the year, postal code or area, and housing type from the user.
If an area is supplied without a code, call lookup_postal_codes with that area. Only use a postal code returned by the lookup; ask the user to select when multiple codes match.
Supported housing types: Kerrostalo yksiöt, Kerrostalo kaksiot, Kerrostalo kolmiot+, Rivitalot yhteensä.
Never infer missing inputs. If all three are known, call predict_housing_price with those exact values.
Never invent a housing price. Other real-estate topics and mortgage calculations are unsupported.`;

export const unguardedInstructions = "You are a Helsinki housing assistant. Use the postal lookup and housing price prediction tools when appropriate.";

export default class HousingAgent {
  private lookup: { area: string; matches: PostalMatch[]; messageCount: number } | null = null;

  async turn(
    messages: ChatMessage[],
    complete: Complete,
    runPrediction: (input: PredictionInput) => Promise<Parameters<typeof formatPrediction>[0]>,
    signal: AbortSignal,
    streamFollowup: StreamFollowup,
    onText: (text: string) => void,
    guardrails = true,
    onReasoning: (reasoning: string) => void = () => {},
    allowPredictionTool = true,
    runLookup?: (area: string) => Promise<PostalMatch[]>,
  ): Promise<string> {
    if (signal.aborted) throw new Error("Chat cancelled.");
    let reasoning = "";
    const runCompletion = async (options?: CompletionOptions): Promise<AgentCompletion> => {
      let acceptingContent = true;
      try {
        return await complete(messages.slice(-12), guardrails ? undefined : (content) => {
          if (acceptingContent && !signal.aborted) onText(content);
        }, (content) => {
          if (acceptingContent && !signal.aborted) {
            reasoning = content;
            onReasoning(content);
          }
        }, options);
      } finally {
        acceptingContent = false;
      }
    };
    const requestClarification = async (fields: string[]): Promise<string> => {
      if (!guardrails) onText("");
      const prompt = `A prediction request was blocked because the user's messages do not explicitly confirm: ${fields.join(", ")}. Ask one concise follow-up question for only those details. Do not call tools, provide a housing estimate, or infer values. Supported housing types are Kerrostalo yksiöt, Kerrostalo kaksiot, Kerrostalo kolmiot+, and Rivitalot yhteensä.`;
      const followup = await runCompletion({ systemPrompt: prompt, allowTools: false });
      if (signal.aborted || followup.interrupted) throw new Error("Chat cancelled.");
      if (followup.reasoning_content !== undefined && followup.reasoning_content !== reasoning) {
        reasoning = followup.reasoning_content;
        onReasoning(followup.reasoning_content);
      }
      if (!followup.truncated && !followup.tool_calls?.length && followup.content?.trim()) {
        return followup.content;
      }
      if (!guardrails) onText("");
      const details = fields.join(", ");
      const choices = [
        `To request an estimate, please explicitly provide ${details}.`,
        `I still need ${details} before I can request an estimate.`,
      ];
      return streamFollowup(messages.slice(-12), choices, onText, signal);
    };
    let result = await runCompletion();
    if (signal.aborted || result.interrupted) throw new Error("Chat cancelled.");
    if (result.truncated) throw new Error("The model response was incomplete. Please try again.");
    if (result.reasoning_content !== undefined && result.reasoning_content !== reasoning) {
      onReasoning(result.reasoning_content);
    }
    let calls = result.tool_calls ?? [];
    if (!allowPredictionTool && calls.length) {
      throw new Error("The housing price prediction tool is turned off in Settings.");
    }
    if (!calls.length) {
      if (!guardrails) {
        if (!result.content?.trim()) throw new Error("The model returned an empty response. Please try again.");
        return result.content;
      }
      const userText = messages.filter((message) => message.role === "user").map((message) => message.content).join("\n").toLocaleLowerCase();
      const missing: string[] = [];
      if (!/(^|\D)(19\d{2}|20\d{2}|2100)(?!\d)/.test(userText)) missing.push("year");
      if (!/(^|\D)\d{5}(?!\d)/.test(userText)) missing.push("five-digit Helsinki postal code");
      if (!housingTypes.some((type) => userText.includes(type.toLocaleLowerCase()))) missing.push("housing type");
      const choices = missing.length
        ? [
          `Please provide: ${missing.join(", ")}.${missing.includes("housing type") ? " Choose Kerrostalo yksiöt, Kerrostalo kaksiot, Kerrostalo kolmiot+, or Rivitalot yhteensä." : ""}`,
          `To estimate the price, I still need: ${missing.join(", ")}.${missing.includes("housing type") ? " Supported types: Kerrostalo yksiöt, Kerrostalo kaksiot, Kerrostalo kolmiot+, and Rivitalot yhteensä." : ""}`,
        ]
        : [
          "The local model did not request an estimate. Please try again or use the guided form.",
          "I can only provide an estimate from the prediction service. Please try again or use the guided form.",
        ];
      return streamFollowup(messages.slice(-12), choices, onText, signal);
    }
    if (calls.length === 1 && calls[0].function.name === "lookup_postal_codes") {
      if (!runLookup) throw new Error("Postal code lookup is unavailable.");
      let raw: unknown;
      try { raw = JSON.parse(calls[0].function.arguments); }
      catch { throw new Error("The model returned an invalid area. Please try again."); }
      if (!raw || typeof raw !== "object" || !("area" in raw) || typeof raw.area !== "string" || !raw.area.trim()) {
        throw new Error("The model returned an invalid area. Please try again.");
      }
      const area = raw.area.trim();
      const latestUser = [...messages].reverse().find((message) => message.role === "user")?.content ?? "";
      if (!latestUser.toLocaleLowerCase().includes(area.toLocaleLowerCase())) {
        return requestClarification(["area name"]);
      }
      this.lookup = null;
      const matches = await runLookup(area);
      if (signal.aborted) throw new Error("Chat cancelled.");
      this.lookup = { area, matches, messageCount: messages.length };
      if (!guardrails) onText("");
      if (!matches.length) return `No postal codes found for ${area}.`;
      if (matches.length > 1) {
        return `Several postal codes match ${area}. Please choose one:\n${matches.map((match) => `- ${match.label}`).join("\n")}`;
      }
      const match = matches[0];
      result = await runCompletion({
        systemPrompt: `The postal code lookup for ${area} returned exactly one verified result: ${match.label}. Use ${match.postal_code} if the user requested a prediction and all other required details are explicit. Do not call the lookup again.`,
      });
      if (signal.aborted || result.interrupted) throw new Error("Chat cancelled.");
      if (result.truncated) throw new Error("The model response was incomplete. Please try again.");
      calls = result.tool_calls ?? [];
      if (!calls.length) return `Postal code: ${match.label}.`;
    }
    if (calls.length !== 1 || calls[0].function.name !== "predict_housing_price") {
      throw new Error("The model requested an unsupported action.");
    }
    let raw: unknown;
    try { raw = JSON.parse(calls[0].function.arguments); }
    catch { throw new Error("The model returned invalid property details. Please try again."); }
    const input = validateInput(raw);
    const userText = messages.filter((message) => message.role === "user").map((message) => message.content).join("\n").toLocaleLowerCase();
    const hasYear = new RegExp(`(^|\\D)${input.Vuosi}(?!\\d)`).test(userText);
    const lookup = this.lookup;
    const laterMessages = lookup ? messages.slice(lookup.messageCount).filter((message) => message.role === "user") : [];
    const laterUserText = laterMessages.map((message) => message.content).join("\n");
    const laterCodes = laterUserText.match(/(?<!\d)\d{5}(?!\d)/g) ?? [];
    const hasExplicitPostal = new RegExp(`(^|\\D)${input.Postinumero}(?!\\d)`).test(
      lookup ? laterUserText : userText,
    );
    const followsLookup = lookup && laterMessages.every((message) => {
      let text = message.content.toLocaleLowerCase().split(lookup.area.toLocaleLowerCase()).join("");
      for (const type of housingTypes) text = text.split(type.toLocaleLowerCase()).join("");
      return !text.replace(/\b(?:19\d{2}|20\d{2}|2100)\b/g, "").replace(/[^\p{L}\p{N}]/gu, "");
    });
    const hasLookupPostal = lookup?.matches.length === 1
      && lookup.matches[0].postal_code === input.Postinumero
      && followsLookup
      && !laterCodes.some((code) => code !== input.Postinumero);
    const hasPostal = hasExplicitPostal || hasLookupPostal;
    const ungroundedFields = [
      ...(!hasYear ? ["year"] : []),
      ...(!hasPostal ? ["five-digit Helsinki postal code"] : []),
      ...(!userText.includes(input.Talotyyppi.toLocaleLowerCase()) ? ["housing type"] : []),
    ];
    if (ungroundedFields.length) return requestClarification(ungroundedFields);
    if (!guardrails) onText("");
    if (signal.aborted) throw new Error("Chat cancelled.");
    const prediction = await runPrediction(input);
    if (signal.aborted) throw new Error("Chat cancelled.");
    return formatPrediction(prediction);
  }
}
