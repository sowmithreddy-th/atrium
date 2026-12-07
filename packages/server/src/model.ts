import Anthropic from '@anthropic-ai/sdk';
import { type ClassifierModel, createFilter, MemoryVerdictCache } from '@atrium-ai/filter';
import { anthropicModel } from '@atrium-ai/filter/anthropic';
import { openAIModel } from '@atrium-ai/filter/openai';
import OpenAI from 'openai';
import type { ModelSettings } from './settings.js';

/** How long the check before saving a model may take. */
const CHECK_TIMEOUT = 20_000;

export function createModel(
  model: ModelSettings,
  options: { maxRetries?: number } = {},
): ClassifierModel {
  if (model.provider === 'anthropic') {
    const client = new Anthropic({ apiKey: model.apiKey, ...options });
    return anthropicModel({ client, model: model.id });
  }
  // A server of your own, such as Ollama, may need no key; the client library insists on one.
  const client = new OpenAI({ apiKey: model.apiKey ?? 'none', baseURL: model.baseURL, ...options });
  return openAIModel({ client, model: model.id });
}

/** For the check: one try, so a wrong address is reported at once. */
const createOnce = (model: ModelSettings) => createModel(model, { maxRetries: 0 });

/** The filter for a model, as the server uses it. */
export function createPlacer(model: ModelSettings) {
  return createFilter({ model: createModel(model), cache: new MemoryVerdictCache() });
}

/**
 * Sends the model one tiny request, so a wrong key or model name is caught when it is entered
 * rather than by every fact staying private. Returns a sentence for the person, or undefined.
 */
export async function checkModel(
  model: ModelSettings,
  create: (model: ModelSettings) => ClassifierModel = createOnce,
): Promise<string | undefined> {
  try {
    await create(model).complete({
      system: 'Reply with the JSON object {"ok": true} and nothing else.',
      user: 'Check.',
      signal: AbortSignal.timeout(CHECK_TIMEOUT),
    });
    return undefined;
  } catch (error) {
    return describeModelError(error);
  }
}

/**
 * Why a model request failed, in words for the person setting it up. The provider's own message
 * is never shown: some repeat part of the key.
 */
export function describeModelError(error: unknown): string {
  const status =
    typeof error === 'object' && error !== null && 'status' in error
      ? (error as { status: unknown }).status
      : undefined;
  if (status === 401 || status === 403) {
    return 'The provider did not accept the API key. Check that it is copied whole and still active.';
  }
  if (status === 404) {
    return 'The provider does not know that model. Check its name.';
  }
  if (status === 429 || status === 402) {
    return 'The provider refused for now: the account may be out of credit, or busy. Check it, then try again.';
  }
  if (
    error instanceof OpenAI.APIConnectionTimeoutError ||
    error instanceof Anthropic.APIConnectionTimeoutError ||
    error instanceof OpenAI.APIUserAbortError ||
    error instanceof Anthropic.APIUserAbortError ||
    (error instanceof Error && (error.name === 'TimeoutError' || error.name === 'AbortError'))
  ) {
    return 'The model did not answer within 20 seconds. Try again, or check its address.';
  }
  if (
    error instanceof OpenAI.APIConnectionError ||
    error instanceof Anthropic.APIConnectionError ||
    (error instanceof TypeError && /fetch/i.test(error.message))
  ) {
    return 'Atrium could not reach the model’s server. Check the address and that it is running.';
  }
  if (typeof status === 'number') {
    return `The provider answered with an error (${status}). Check the model and key, then try again.`;
  }
  return 'The model could not be used. Check the provider, model and key, then try again.';
}
