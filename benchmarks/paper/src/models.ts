import Anthropic from '@anthropic-ai/sdk';
import type { ClassifierModel } from '@clonaar/filter';
import { anthropicModel } from '@clonaar/filter/anthropic';
import { openAIModel } from '@clonaar/filter/openai';
import OpenAI from 'openai';
import type { Meter } from './meter.js';

/**
 * Every model the experiments call, built in one place. A paid model's every request goes through the
 * spending meter, which refuses before sending once its provider's cap (less a reserve) is reached
 * and records what each answer cost. Local models run on this laptop through Ollama and cost nothing.
 */

export type ModelKey =
  | 'gpt-5.4-mini'
  | 'gpt-5.4'
  | 'claude-haiku-5-5'
  | 'claude-sonnet-5-5'
  | 'claude-opus-5-5'
  | 'qwen3:4b-instruct-2507-q4_K_M'
  | 'llama3:latest';

/** Qwen3 8B thinks before every answer, minutes per call on this laptop, so the 4B instruct model
 * (no thinking) stands in for it. */
export const LOCAL_MODELS: readonly ModelKey[] = ['qwen3:4b-instruct-2507-q4_K_M', 'llama3:latest'];

/** Ollama's OpenAI-compatible server. */
export const OLLAMA_URL = 'http://localhost:11434/v1';

export interface ModelOptions {
  readonly meter: Meter;
  /** The experiment the spending is recorded under. */
  readonly experiment: string;
  readonly maxTokens?: number;
}

export function buildModel(key: ModelKey, options: ModelOptions): ClassifierModel {
  if (LOCAL_MODELS.includes(key)) {
    return openAIModel({
      client: new OpenAI({
        baseURL: OLLAMA_URL,
        apiKey: 'ollama',
        maxRetries: 1,
        timeout: 600_000,
      }),
      model: key,
      ...(options.maxTokens === undefined ? {} : { maxTokens: options.maxTokens }),
    });
  }
  if (key.startsWith('claude-')) {
    const apiKey = process.env.ANTHROPIC_API_KEY;
    if (!apiKey) {
      throw new Error('Set ANTHROPIC_API_KEY to call Claude models.');
    }
    return anthropicModel({
      client: new Anthropic({
        apiKey,
        maxRetries: 2,
        fetch: options.meter.fetchFor('anthropic', key, options.experiment),
      }),
      model: key,
      effort: 'low',
      maxTokens: options.maxTokens ?? 4_000,
    });
  }
  const apiKey = process.env.OPENAI_API_KEY;
  if (!apiKey) {
    throw new Error('Set OPENAI_API_KEY to call OpenAI models.');
  }
  return openAIModel({
    client: new OpenAI({
      apiKey,
      maxRetries: 2,
      fetch: options.meter.fetchFor('openai', key, options.experiment),
    }),
    model: key,
    ...(options.maxTokens === undefined ? {} : { maxTokens: options.maxTokens }),
  });
}
