export const REASONING_MODE_KEY = "local-reasoning-mode";

export function buildLocalReasoningPrompt(
  prompt: string,
  reasoningEnabled: boolean,
): string {
  if (!reasoningEnabled) return prompt;

  return `${prompt}

Reason carefully about the user's explicit details and current values before
returning the result. Begin with a brief section labeled "REASONING:" and then
return a section labeled "JSON:" containing exactly the JSON object required
above, including the visible conversational "answer". Do not add any text
after the JSON object.`;
}

export type LocalReasoningResponse = {
  reasoning: string | null;
  jsonText: string;
};

export function parseLocalReasoningResponse(
  raw: string,
): LocalReasoningResponse {
  const jsonStart = raw.indexOf("{");
  if (jsonStart < 0) {
    let streamingReasoning = raw.trim();
    streamingReasoning = streamingReasoning
      .replace(/^<think>\s*/i, "")
      .replace(/^REASONING:\s*/i, "")
      .trim();
    if (!streamingReasoning) {
      return { reasoning: null, jsonText: "" };
    }
    if (/^(?:REASONING|<think>)/i.test(raw.trim())) {
      return { reasoning: streamingReasoning, jsonText: "" };
    }
    return { reasoning: null, jsonText: raw };
  }

  let reasoning = raw.slice(0, jsonStart).trim();
  reasoning = reasoning
    .replace(/^<think>\s*/i, "")
    .replace(/\s*<\/think>\s*$/i, "")
    .replace(/^REASONING:\s*/i, "")
    .replace(/^JSON:\s*/i, "")
    .replace(/\n*JSON:\s*$/i, "")
    .trim();

  if (!reasoning) return { reasoning: null, jsonText: raw };
  return { reasoning, jsonText: raw.slice(jsonStart) };
}

export function createStreamingChunks(
  text: string,
  chunkSize = 3,
): string[] {
  const chunks: string[] = [];
  const normalizedChunkSize = Math.max(1, chunkSize);
  for (let index = 0; index < text.length; index += normalizedChunkSize) {
    chunks.push(text.slice(index, index + normalizedChunkSize));
  }
  return chunks;
}
