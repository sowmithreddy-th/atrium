/**
 * A request to a language model for one JSON object.
 */
export interface ModelRequest {
  /** Instructions, identical for every request of the same kind so providers can cache them. */
  readonly system: string;
  /** The statements to judge. */
  readonly user: string;
  /** Aborts the request, for example when the filter's time limit passes. */
  readonly signal?: AbortSignal;
}

/**
 * The only thing the filter needs from a language model: send instructions and statements, get back
 * text that holds a JSON object.
 *
 * Adapters for Anthropic, OpenAI and Ollama are exported from `@atrium-memory/filter/anthropic`,
 * `@atrium-memory/filter/openai` and `@atrium-memory/filter/ollama`. Any other provider can be used by
 * implementing this interface.
 */
export interface ClassifierModel {
  /** A short label used in errors and benchmark reports, such as `anthropic:claude-opus-5-5`. */
  readonly name: string;
  /**
   * Returns the model's reply. Implementations throw when the provider fails or declines; the
   * filter treats any thrown error as "could not decide" and keeps the fact private.
   */
  complete(request: ModelRequest): Promise<string>;
}

/** Thrown by an adapter when the provider declined to answer. */
export class ModelRefusalError extends Error {
  override readonly name = 'ModelRefusalError';

  constructor(readonly model: string) {
    super(`${model} declined to answer.`);
  }
}
