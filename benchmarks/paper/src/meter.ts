import { appendFileSync, existsSync, mkdirSync, readFileSync } from 'node:fs';
import { dirname } from 'node:path';

/**
 * The spending meter. Every paid model call made by these experiments goes through `meteredFetch`,
 * which reads the token counts the provider returns, prices them, appends a line to the ledger and
 * refuses the next call once a provider's cap would be crossed. The ledger is read on start, so the
 * caps hold across runs and sessions, and the report's cost figures come from it.
 */

export type Provider = 'openai' | 'anthropic';

/** US dollars per million tokens. Cached input is what a prompt-cache read costs. */
export interface Price {
  readonly input: number;
  readonly cachedInput: number;
  readonly output: number;
}

/**
 * Published list prices on 2026-12-14 (OpenAI pricing page; Anthropic's model table). A model not
 * listed here cannot be called through the meter: an unknown price is a refusal, not a guess.
 */
export const PRICES: Readonly<Record<string, Price>> = {
  'openai:gpt-5.4-mini': { input: 0.75, cachedInput: 0.075, output: 4.5 },
  'openai:gpt-5.4': { input: 2.5, cachedInput: 0.25, output: 15 },
  'anthropic:claude-haiku-5-5': { input: 0.1, cachedInput: 0.01, output: 0.5 },
  'anthropic:claude-sonnet-5-5': { input: 2, cachedInput: 0.1, output: 10 },
  // Added 2026-12-15 for deviation 11 (Anthropic's model table: $4 in, $0.20 cached, $20 out).
  'anthropic:claude-opus-5-5': { input: 4, cachedInput: 0.2, output: 20 },
};

/** The owner's caps for the whole study, in US dollars. */
// OpenAI raised from 20 to 30 by the owner on 2026-12-15 (deviation 12).
export const CAPS: Readonly<Record<Provider, number>> = { openai: 30, anthropic: 12.5 };

/**
 * Kept free under each cap for calls already in flight when the cap is reached: a run sends at most
 * a few requests at once, and one request costs cents.
 */
export const RESERVE_USD = 0.5;

export interface Usage {
  readonly inputTokens: number;
  readonly cachedInputTokens: number;
  readonly cacheWriteTokens: number;
  readonly outputTokens: number;
}

export interface LedgerEntry extends Usage {
  readonly at: string;
  readonly provider: Provider;
  readonly model: string;
  readonly experiment: string;
  readonly batch: boolean;
  readonly ms: number;
  readonly usd: number;
}

export class SpendCapReached extends Error {
  override readonly name = 'SpendCapReached';

  constructor(
    readonly provider: Provider,
    readonly spent: number,
  ) {
    super(
      `The ${provider} cap of $${CAPS[provider]} is reached ($${spent.toFixed(2)} spent, ` +
        `$${RESERVE_USD} kept back for calls in flight). Nothing more is sent.`,
    );
  }
}

/** Dollars for one call. Batch calls are billed at half price by both providers. */
export function costOf(price: Price, usage: Usage, batch = false): number {
  const uncached = Math.max(0, usage.inputTokens - usage.cachedInputTokens);
  const dollars =
    (uncached * price.input +
      usage.cachedInputTokens * price.cachedInput +
      // Anthropic bills a five-minute cache write at 1.25 times the input price.
      usage.cacheWriteTokens * price.input * 1.25 +
      usage.outputTokens * price.output) /
    1_000_000;
  return batch ? dollars / 2 : dollars;
}

/**
 * Token counts from a provider's JSON reply, or `undefined` when it carries none. OpenAI's
 * `completion_tokens` already includes reasoning tokens, which are billed as output. Anthropic
 * reports cache reads and writes beside `input_tokens`, which excludes both.
 */
export function usageFrom(provider: Provider, body: unknown): Usage | undefined {
  const usage = (body as { usage?: Record<string, unknown> } | null)?.usage;
  if (!usage || typeof usage !== 'object') {
    return undefined;
  }
  const n = (value: unknown) => (typeof value === 'number' && value > 0 ? value : 0);
  if (provider === 'openai') {
    const details = usage.prompt_tokens_details as Record<string, unknown> | undefined;
    return {
      inputTokens: n(usage.prompt_tokens ?? usage.input_tokens),
      cachedInputTokens: n(details?.cached_tokens),
      cacheWriteTokens: 0,
      outputTokens: n(usage.completion_tokens ?? usage.output_tokens),
    };
  }
  const read = n(usage.cache_read_input_tokens);
  return {
    inputTokens: n(usage.input_tokens) + read,
    cachedInputTokens: read,
    cacheWriteTokens: n(usage.cache_creation_input_tokens),
    outputTokens: n(usage.output_tokens),
  };
}

export class Meter {
  private readonly spent: Record<Provider, number> = { openai: 0, anthropic: 0 };
  private readonly experiments = new Set<string>();

  constructor(
    readonly ledgerFile: string,
    private readonly caps: Readonly<Record<Provider, number>> = CAPS,
  ) {
    if (existsSync(ledgerFile)) {
      for (const line of readFileSync(ledgerFile, 'utf8').split('\n')) {
        if (line.trim() === '') {
          continue;
        }
        const entry = JSON.parse(line) as LedgerEntry;
        this.spent[entry.provider] += entry.usd;
        this.experiments.add(entry.experiment);
      }
    }
  }

  spentOn(provider: Provider): number {
    return this.spent[provider];
  }

  /** Dollars that may still be spent on `provider`, the reserve kept back. */
  remaining(provider: Provider): number {
    return Math.max(0, this.caps[provider] - RESERVE_USD - this.spent[provider]);
  }

  /** Whether a call was already recorded under this experiment tag. */
  hasExperiment(experiment: string): boolean {
    return this.experiments.has(experiment);
  }

  /** Throws when the next call to `provider` could cross its cap. */
  check(provider: Provider): void {
    if (this.spent[provider] + RESERVE_USD >= this.caps[provider]) {
      throw new SpendCapReached(provider, this.spent[provider]);
    }
  }

  record(entry: Omit<LedgerEntry, 'at' | 'usd'>, price: Price): LedgerEntry {
    const full: LedgerEntry = {
      at: new Date().toISOString(),
      ...entry,
      usd: costOf(price, entry, entry.batch),
    };
    this.spent[entry.provider] += full.usd;
    this.experiments.add(entry.experiment);
    mkdirSync(dirname(this.ledgerFile), { recursive: true });
    appendFileSync(this.ledgerFile, `${JSON.stringify(full)}\n`);
    return full;
  }

  /**
   * A `fetch` for the provider's SDK client. Every request is checked against the cap first and
   * every reply with token counts is recorded. A reply without them (an error, a list request) costs
   * nothing and is not recorded.
   */
  fetchFor(provider: Provider, model: string, experiment: string): typeof fetch {
    const price = PRICES[`${provider}:${model}`];
    if (!price) {
      throw new Error(`No price is known for ${provider}:${model}, so the meter will not call it.`);
    }
    return async (input, init) => {
      this.check(provider);
      const started = performance.now();
      const response = await fetch(input, init);
      const ms = Math.round(performance.now() - started);
      if (response.ok && response.headers.get('content-type')?.includes('application/json')) {
        const usage = usageFrom(provider, await response.clone().json());
        if (usage) {
          this.record({ provider, model, experiment, batch: false, ms, ...usage }, price);
        }
      }
      return response;
    };
  }
}
