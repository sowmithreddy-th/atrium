import type OpenAI from 'openai';
import { type ClassifierModel, ModelRefusalError } from '../model.js';

export interface OpenAIModelOptions {
  /**
   * A client from `openai`. Point its `baseURL` at any OpenAI-compatible server to use a local
   * model, for example Ollama at `http://localhost:11434/v1`.
   */
  readonly client: OpenAI;
  /** The model to use. */
  readonly model: string;
  /** Output token limit for one request. Leave unset to use the server's default. */
  readonly maxTokens?: number;
}

/**
 * A `ClassifierModel` that uses the Chat Completions API of OpenAI or a compatible server.
 *
 * ```ts
 * import OpenAI from 'openai';
 * import { createFilter } from '@atrium-memory/filter';
 * import { openAIModel } from '@atrium-memory/filter/openai';
 *
 * const filter = createFilter({
 *   model: openAIModel({ client: new OpenAI(), model: 'gpt-5.4-mini' }),
 * });
 * ```
 */
export function openAIModel(options: OpenAIModelOptions): ClassifierModel {
  const name = `openai:${options.model}`;
  return {
    name,
    async complete(request) {
      const completion = await options.client.chat.completions.create(
        {
          model: options.model,
          messages: [
            { role: 'system', content: request.system },
            { role: 'user', content: request.user },
          ],
          response_format: { type: 'json_object' },
          ...(options.maxTokens === undefined ? {} : { max_completion_tokens: options.maxTokens }),
        },
        request.signal ? { signal: request.signal } : undefined,
      );
      const message = completion.choices[0]?.message;
      if (message?.refusal) {
        throw new ModelRefusalError(name);
      }
      return message?.content ?? '';
    },
  };
}
