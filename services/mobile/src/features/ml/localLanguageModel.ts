import type {
  LanguageModelV3,
  LanguageModelV3CallOptions,
  LanguageModelV3GenerateResult,
  LanguageModelV3StreamPart,
  LanguageModelV3ToolCall,
} from "@ai-sdk/provider";

import { localInference } from "./engine";

function textContent(value: unknown): string {
  if (typeof value === "string") return value;
  if (!Array.isArray(value)) return "";
  return value
    .map((part) => {
      if (!part || typeof part !== "object") return "";
      if ("text" in part && typeof part.text === "string") return part.text;
      if ("output" in part) {
        return typeof part.output === "string"
          ? part.output
          : JSON.stringify(part.output);
      }
      return "";
    })
    .join("\n");
}

function promptToText(options: LanguageModelV3CallOptions): string {
  const parts: string[] = [];
  for (const message of options.prompt) {
    if (message.role === "system") {
      parts.push(`<system>\n${message.content}\n</system>`);
      continue;
    }
    if (message.role === "user") {
      parts.push(`<user>\n${textContent(message.content)}\n</user>`);
      continue;
    }
    if (message.role === "assistant") {
      parts.push(
        `<assistant>\n${textContent(message.content)}\n</assistant>`,
      );
      continue;
    }
    parts.push(
      `<tool>\n${textContent(message.content)}\n</tool>`,
    );
  }

  if (options.tools?.length) {
    parts.push(
      `<tools>\n${JSON.stringify(
      options.tools
        .filter((tool) => tool.type === "function")
        .map((tool) => ({
          name: tool.name,
          description: tool.description,
          inputSchema: tool.inputSchema,
        })),
      )}\n</tools>\nWhen you need to use a tool, respond with exactly one JSON object: {"toolCall":{"toolName":"<name>","input":{...}}}. Do not add prose to a tool call.`,
    );
  }
  parts.push(
    "Respond directly as the Helsinki housing assistant. Ask only for the next missing required value.",
  );
  return parts.join("\n\n");
}

export function parseGeneratedText(
  raw: string,
  options: LanguageModelV3CallOptions,
): {
  text: string;
  toolCall: LanguageModelV3ToolCall | null;
} {
  const start = raw.indexOf("{");
  const end = raw.lastIndexOf("}");
  if (start >= 0 && end > start) {
    try {
      const value = JSON.parse(raw.slice(start, end + 1));
      const toolCall =
        value && typeof value === "object" && value.toolCall
          ? value.toolCall
          : null;
      if (
        toolCall &&
        typeof toolCall.toolName === "string" &&
        toolCall.input &&
        typeof toolCall.input === "object" &&
        options.tools?.some((tool) => tool.name === toolCall.toolName)
      ) {
        return {
          text: "",
          toolCall: {
            type: "tool-call",
            toolCallId: `local-${Date.now()}-${Math.random()
              .toString(36)
              .slice(2)}`,
            toolName: toolCall.toolName,
            input: JSON.stringify(toolCall.input),
          },
        };
      }
    } catch {
      // Fall through to normal text generation.
    }
  }

  const text = raw
    .replace(/^<think>[\s\S]*?<\/think>\s*/i, "")
    .replace(/^REASONING:[\s\S]*?\nJSON:\s*/i, "")
    .trim();
  return { text, toolCall: null };
}

export function createLocalLanguageModel(): LanguageModelV3 {
  return {
    specificationVersion: "v3",
    provider: "house-hunter-local",
    modelId: "gemma-4-e2b-it",
    supportedUrls: {},
    async doGenerate(options) {
      const raw = await localInference.generate(promptToText(options));
      const parsed = parseGeneratedText(raw, options);
      const finishReason = parsed.toolCall
        ? { unified: "tool-calls" as const, raw: "tool-calls" }
        : { unified: "stop" as const, raw: "stop" };
      const content: LanguageModelV3GenerateResult["content"] =
        parsed.toolCall
          ? [parsed.toolCall]
          : parsed.text
            ? [{ type: "text", text: parsed.text }]
            : [];
      return {
        content,
        finishReason,
        warnings: [],
        usage: {
          inputTokens: {
            total: undefined,
            noCache: undefined,
            cacheRead: undefined,
            cacheWrite: undefined,
          },
          outputTokens: {
            total: undefined,
            text: parsed.text ? undefined : 0,
            reasoning: undefined,
          },
        },
      };
    },
    async doStream(options) {
      let raw = "";
      let textStarted = false;
      let suppressVisibleText = false;
      let streamController:
        | ReadableStreamDefaultController<LanguageModelV3StreamPart>
        | null = null;
      const subscription = localInference.addListener(
        "onGenerationText",
        (event) => {
          raw += event.text;
          const visiblePrefix = raw.trimStart();
          if (
            visiblePrefix.startsWith("{") ||
            visiblePrefix.startsWith("<think>") ||
            visiblePrefix.startsWith("REASONING:")
          ) {
            suppressVisibleText = true;
            return;
          }
          if (!suppressVisibleText && streamController) {
            if (!textStarted) {
              streamController.enqueue({
                type: "text-start",
                id: "local-text",
              });
              textStarted = true;
            }
            streamController.enqueue({
              type: "text-delta",
              id: "local-text",
              delta: event.text,
            });
          }
        },
      );
      const stream = new ReadableStream<LanguageModelV3StreamPart>({
        async start(controller) {
          streamController = controller;
          controller.enqueue({
            type: "stream-start",
            warnings: [],
          });
          try {
            await localInference.stream(promptToText(options));
            const parsed = parseGeneratedText(raw, options);
            if (parsed.toolCall) {
              controller.enqueue(parsed.toolCall);
              controller.enqueue({
                type: "finish",
                finishReason: {
                  unified: "tool-calls",
                  raw: "tool-calls",
                },
                usage: {
                  inputTokens: {
                    total: undefined,
                    noCache: undefined,
                    cacheRead: undefined,
                    cacheWrite: undefined,
                  },
                  outputTokens: {
                    total: undefined,
                    text: 0,
                    reasoning: undefined,
                  },
                },
              });
            } else {
              if (textStarted) {
                controller.enqueue({ type: "text-end", id: "local-text" });
              } else if (parsed.text) {
                controller.enqueue({ type: "text-start", id: "local-text" });
                controller.enqueue({
                  type: "text-delta",
                  id: "local-text",
                  delta: parsed.text,
                });
                controller.enqueue({ type: "text-end", id: "local-text" });
              }
              controller.enqueue({
                type: "finish",
                finishReason: {
                  unified: "stop",
                  raw: "stop",
                },
                usage: {
                  inputTokens: {
                    total: undefined,
                    noCache: undefined,
                    cacheRead: undefined,
                    cacheWrite: undefined,
                  },
                  outputTokens: {
                    total: undefined,
                    text: parsed.text ? undefined : 0,
                    reasoning: undefined,
                  },
                },
              });
            }
          } catch (error) {
            controller.enqueue({
              type: "error",
              error,
            });
          } finally {
            subscription.remove();
            controller.close();
          }
        },
      });
      return { stream };
    },
  };
}
