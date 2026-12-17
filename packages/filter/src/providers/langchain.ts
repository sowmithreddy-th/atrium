import type { BaseChatModel } from '@langchain/core/language_models/chat_models';
import type { ClassifierModel } from '../model.js';

export interface LangChainModelOptions {
  /**
   * Any LangChain chat model: `ChatOpenAI`, `ChatAnthropic`, `ChatGoogleGenerativeAI`,
   * `ChatOllama`, `ChatBedrockConverse` and so on.
   */
  readonly model: BaseChatModel;
  /** A label for errors and reports. Defaults to the model's own LangChain type name. */
  readonly name?: string;
}

/**
 * A `ClassifierModel` that uses a LangChain chat model, so the filter runs on any provider
 * LangChain supports and fits into an existing LangChain app.
 *
 * ```ts
 * import { ChatOpenAI } from '@langchain/openai';
 * import { createFilter } from '@clonaar/filter';
 * import { langChainModel } from '@clonaar/filter/langchain';
 *
 * const filter = createFilter({
 *   model: langChainModel({ model: new ChatOpenAI({ model: 'gpt-5.4-mini' }) }),
 * });
 * ```
 */
export function langChainModel(options: LangChainModelOptions): ClassifierModel {
  const name = options.name ?? `langchain:${options.model._llmType()}`;
  return {
    name,
    async complete(request) {
      const reply = await options.model.invoke(
        [
          ['system', request.system],
          ['human', request.user],
        ],
        request.signal ? { signal: request.signal } : undefined,
      );
      return reply.text;
    },
  };
}
