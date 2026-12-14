import type Anthropic from '@anthropic-ai/sdk';
import { type ClassifierModel, ModelRefusalError } from '../model.js';

export interface AnthropicModelOptions {
  /** A client from `@anthropic-ai/sdk`, configured with your credentials. */
  readonly client: Anthropic;
  /** The model to use, for example `claude-opus-5-5`. */
  readonly model: string;
  /** How much the model thinks before answering, on models that support it. */
  readonly effort?: 'low' | 'medium' | 'high' | 'xhigh' | 'max';
  /** Output token limit for one request. Defaults to 16 000. */
  readonly maxTokens?: number;
}

/**
 * A `ClassifierModel` that uses the Anthropic Messages API.
 *
 * ```ts
 * import Anthropic from '@anthropic-ai/sdk';
 * import { createFilter } from '@atrium-memory/filter';
 * import { anthropicModel } from '@atrium-memory/filter/anthropic';
 *
 * const filter = createFilter({
 *   model: anthropicModel({ client: new Anthropic(), model: 'claude-opus-5-5' }),
 * });
 * ```
 */
export function anthropicModel(options: AnthropicModelOptions): ClassifierModel {
  const name = `anthropic:${options.model}`;
  return {
    name,
    async complete(request) {
      const response = await options.client.messages.create(
        {
          model: options.model,
          max_tokens: options.maxTokens ?? 16_000,
          system: request.system,
          messages: [{ role: 'user', content: request.user }],
          ...(options.effort ? { output_config: { effort: options.effort } } : {}),
        },
        request.signal ? { signal: request.signal } : undefined,
      );
      if (response.stop_reason === 'refusal') {
        throw new ModelRefusalError(name);
      }
      return response.content
        .flatMap((block) => (block.type === 'text' ? [block.text] : []))
        .join('');
    },
  };
}
