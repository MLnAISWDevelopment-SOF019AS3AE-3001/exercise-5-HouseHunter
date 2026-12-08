import { formatPrediction, housingTypes, PredictionInput, validateInput } from "../prediction";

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

export const instructions = `You are a Helsinki housing estimation assistant.
Collect the year, five-digit postal code and housing type explicitly from the user.
Supported housing types: Kerrostalo yksiöt, Kerrostalo kaksiot, Kerrostalo kolmiot+, Rivitalot yhteensä.
Never infer missing inputs. If all three are known, call predict_housing_price with those exact values.
Never invent a housing price. Other real-estate topics and mortgage calculations are unsupported.`;

export const unguardedInstructions = "You are a Helsinki housing assistant. Use the housing price prediction tool when appropriate.";

export default class HousingAgent {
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
    const result = await runCompletion();
    if (signal.aborted || result.interrupted) throw new Error("Chat cancelled.");
    if (result.truncated) throw new Error("The model response was incomplete. Please try again.");
    if (result.reasoning_content !== undefined && result.reasoning_content !== reasoning) {
      onReasoning(result.reasoning_content);
    }
    const calls = result.tool_calls ?? [];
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
    if (calls.length !== 1 || calls[0].function.name !== "predict_housing_price") {
      throw new Error("The model requested an unsupported action.");
    }
    let raw: unknown;
    try { raw = JSON.parse(calls[0].function.arguments); }
    catch { throw new Error("The model returned invalid property details. Please try again."); }
    const input = validateInput(raw);
    const userText = messages.filter((message) => message.role === "user").map((message) => message.content).join("\n").toLocaleLowerCase();
    const hasYear = new RegExp(`(^|\\D)${input.Vuosi}(?!\\d)`).test(userText);
    const hasPostal = new RegExp(`(^|\\D)${input.Postinumero}(?!\\d)`).test(userText);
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

const agent = new HousingAgent();
export const agentTurn = agent.turn.bind(agent);
