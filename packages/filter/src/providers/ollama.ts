import type { ClassifierModel } from '../model.js';

export interface OllamaModelOptions {
  /** The model to use, as Ollama names it, for example `llama3.1` or `qwen3:8b`. */
  readonly model: string;
  /** Where Ollama listens. Defaults to `http://localhost:11434`. */
  readonly baseUrl?: string;
  /**
   * Extra model settings passed to Ollama as `options`, for example `{ temperature: 0 }` or
   * `{ num_ctx: 16384 }`.
   */
  readonly options?: Readonly<Record<string, unknown>>;
  /** How long Ollama keeps the model loaded after a request, such as `"10m"`. */
  readonly keepAlive?: string;
  /** The `fetch` to use. Defaults to the global one. */
  readonly fetch?: typeof fetch;
}

/**
 * A `ClassifierModel` that runs on a local Ollama server, so no API key and no extra package are
 * needed. It uses Ollama's own chat API with JSON output.
 *
 * ```ts
 * import { createFilter } from '@clonaar/filter';
 * import { ollamaModel } from '@clonaar/filter/ollama';
 *
 * const filter = createFilter({ model: ollamaModel({ model: 'llama3.1' }) });
 * ```
 *
 * It works in a browser too, once Ollama allows the page's origin (`OLLAMA_ORIGINS`).
 */
export function ollamaModel(options: OllamaModelOptions): ClassifierModel {
  const name = `ollama:${options.model}`;
  const url = `${(options.baseUrl ?? 'http://localhost:11434').replace(/\/+$/, '')}/api/chat`;
  const send = options.fetch ?? globalThis.fetch;
  return {
    name,
    async complete(request) {
      const response = await send(url, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
          model: options.model,
          messages: [
            { role: 'system', content: request.system },
            { role: 'user', content: request.user },
          ],
          format: 'json',
          stream: false,
          ...(options.options === undefined ? {} : { options: options.options }),
          ...(options.keepAlive === undefined ? {} : { keep_alive: options.keepAlive }),
        }),
        ...(request.signal ? { signal: request.signal } : {}),
      });
      if (!response.ok) {
        const detail = await response.text().catch(() => '');
        throw new Error(`${name} answered ${response.status}${detail ? `: ${detail}` : ''}`);
      }
      const body = (await response.json()) as { message?: { content?: unknown } };
      const content = body.message?.content;
      if (typeof content !== 'string') {
        throw new Error(`${name} sent a reply with no message.`);
      }
      return content;
    },
  };
}
