import { generateText, type LanguageModel } from 'ai';
import { type ClassifierModel, ModelRefusalError } from '../model.js';

export interface AiSdkModelOptions {
  /**
   * A model from the Vercel AI SDK: any provider package (`@ai-sdk/openai`, `@ai-sdk/google`,
   * `@ai-sdk/mistral`, `ollama-ai-provider` and so on), or a gateway model id string.
   */
  readonly model: LanguageModel;
  /** Output token limit for one request. Leave unset to use the provider's default. */
  readonly maxOutputTokens?: number;
  /** Settings passed to the provider, for example reasoning effort. */
  readonly providerOptions?: Parameters<typeof generateText>[0]['providerOptions'];
}

/**
 * A `ClassifierModel` that uses the Vercel AI SDK (`ai`), so the filter runs on any provider the
 * SDK supports.
 *
 * ```ts
 * import { google } from '@ai-sdk/google';
 * import { createFilter } from '@clonaar/filter';
 * import { aiSdkModel } from '@clonaar/filter/ai-sdk';
 *
 * const filter = createFilter({ model: aiSdkModel({ model: google('gemini-2.5-flash') }) });
 * ```
 */
export function aiSdkModel(options: AiSdkModelOptions): ClassifierModel {
  const name =
    typeof options.model === 'string'
      ? `ai-sdk:${options.model}`
      : `ai-sdk:${options.model.provider}:${options.model.modelId}`;
  return {
    name,
    async complete(request) {
      const result = await generateText({
        model: options.model,
        instructions: request.system,
        prompt: request.user,
        ...(request.signal ? { abortSignal: request.signal } : {}),
        ...(options.maxOutputTokens === undefined
          ? {}
          : { maxOutputTokens: options.maxOutputTokens }),
        ...(options.providerOptions === undefined
          ? {}
          : { providerOptions: options.providerOptions }),
      });
      if (result.finishReason === 'content-filter') {
        throw new ModelRefusalError(name);
      }
      return result.text;
    },
  };
}
