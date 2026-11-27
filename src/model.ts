import { AnthropicClient } from "@anvia/anthropic";
import type { AnthropicCompletionModelHandle, AnthropicControlsFor } from "@anvia/anthropic";

import { env } from "./config";

const anthropic = new AnthropicClient({
  apiKey: env.ANTHROPIC_API_KEY,
  baseUrl: env.ANTHROPIC_BASE_URL,
});

export type AllowedModelId = "claude-sonnet-5" | "claude-sonnet-5-5" | "claude-haiku-5-5";
export const ALLOWED_MODELS: ReadonlySet<string> = new Set<AllowedModelId>([
  "claude-sonnet-5",
  "claude-sonnet-5-5",
  "claude-haiku-5-5",
]);
export type SafeModel = AnthropicCompletionModelHandle<AnthropicControlsFor<AllowedModelId>>;

function isAllowed(modelId: string): modelId is AllowedModelId {
  return ALLOWED_MODELS.has(modelId);
}

export async function listModels() {
  const { data } = await anthropic.listModels();
  return data.map((model) => ({ id: model.id, allowed: isAllowed(model.id) }));
}

/**
 * Returns a completion model only when the ID is both allow-listed and actually
 * exposed by the provider. `promptCache: true` adds Anthropic cache breakpoints (5m TTL).
 */
export async function getSafeModel(modelId: string): Promise<SafeModel> {
  if (!isAllowed(modelId)) {
    throw new Error(`Model not allowed: ${modelId} (allowed: ${[...ALLOWED_MODELS].join(", ")})`);
  }
  const listed = await listModels();
  if (!listed.some((model) => model.id === modelId)) {
    throw new Error(`Model ${modelId} is allow-listed but not exposed by the provider`);
  }
  return anthropic.completionModel({ modelId, promptCache: true });
}
