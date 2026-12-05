import { formatPrediction, housingTypes, PredictionInput, validateInput } from "./prediction";

export type ChatMessage = { role: "user" | "assistant"; content: string };
export type ToolCall = { function: { name: string; arguments: string } };
export type AgentCompletion = { tool_calls: ToolCall[]; interrupted: boolean; truncated: boolean };
export type Complete = (messages: ChatMessage[]) => Promise<AgentCompletion>;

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

export async function agentTurn(
  messages: ChatMessage[],
  complete: Complete,
  runPrediction: (input: PredictionInput) => Promise<Parameters<typeof formatPrediction>[0]>,
  signal: AbortSignal,
): Promise<string> {
  const result = await complete(messages.slice(-12));
  if (signal.aborted || result.interrupted) throw new Error("Chat cancelled.");
  if (result.truncated) throw new Error("The model response was incomplete. Please try again.");
  const calls = result.tool_calls ?? [];
  if (!calls.length) {
    const userText = messages.filter((message) => message.role === "user").map((message) => message.content).join("\n").toLocaleLowerCase();
    const missing: string[] = [];
    if (!/(^|\D)(19\d{2}|20\d{2}|2100)(?!\d)/.test(userText)) missing.push("year");
    if (!/(^|\D)\d{5}(?!\d)/.test(userText)) missing.push("five-digit Helsinki postal code");
    if (!housingTypes.some((type) => userText.includes(type.toLocaleLowerCase()))) missing.push("housing type");
    if (!missing.length) {
      return "The local model did not request an estimate. Please try again or use the guided form.";
    }
    return `Please provide: ${missing.join(", ")}.${missing.includes("housing type") ? " Choose Kerrostalo yksiöt, Kerrostalo kaksiot, Kerrostalo kolmiot+, or Rivitalot yhteensä." : ""}`;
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
  if (!hasYear || !hasPostal || !userText.includes(input.Talotyyppi.toLocaleLowerCase())) {
    throw new Error("Please explicitly provide the year, postal code, and exact supported housing type before requesting an estimate.");
  }
  if (signal.aborted) throw new Error("Chat cancelled.");
  const prediction = await runPrediction(input);
  if (signal.aborted) throw new Error("Chat cancelled.");
  return formatPrediction(prediction);
}
