import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { CAPS, costOf, Meter, PRICES, RESERVE_USD, SpendCapReached, usageFrom } from './meter.js';

const ledger = () => join(mkdtempSync(join(tmpdir(), 'meter-')), 'ledger.jsonl');
const MINI = PRICES['openai:gpt-5.4-mini'];

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('costOf', () => {
  it('prices uncached input, cached input and output separately', () => {
    if (!MINI) throw new Error('missing price');
    const usd = costOf(MINI, {
      inputTokens: 1_000_000,
      cachedInputTokens: 400_000,
      cacheWriteTokens: 0,
      outputTokens: 100_000,
    });
    expect(usd).toBeCloseTo(0.6 * 0.75 + 0.4 * 0.075 + 0.1 * 4.5, 6);
  });

  it('halves a batch call', () => {
    if (!MINI) throw new Error('missing price');
    const usage = { inputTokens: 1000, cachedInputTokens: 0, cacheWriteTokens: 0, outputTokens: 0 };
    expect(costOf(MINI, usage, true)).toBeCloseTo(costOf(MINI, usage) / 2, 9);
  });
});

describe('usageFrom', () => {
  it('reads OpenAI chat usage, reasoning included in completion tokens', () => {
    expect(
      usageFrom('openai', {
        usage: {
          prompt_tokens: 120,
          completion_tokens: 80,
          prompt_tokens_details: { cached_tokens: 100 },
        },
      }),
    ).toEqual({ inputTokens: 120, cachedInputTokens: 100, cacheWriteTokens: 0, outputTokens: 80 });
  });

  it('adds Anthropic cache reads to input, since input_tokens leaves them out', () => {
    expect(
      usageFrom('anthropic', {
        usage: {
          input_tokens: 20,
          cache_read_input_tokens: 500,
          cache_creation_input_tokens: 0,
          output_tokens: 9,
        },
      }),
    ).toEqual({ inputTokens: 520, cachedInputTokens: 500, cacheWriteTokens: 0, outputTokens: 9 });
  });

  it('returns nothing for a body without usage', () => {
    expect(usageFrom('openai', { data: [] })).toBeUndefined();
    expect(usageFrom('anthropic', null)).toBeUndefined();
  });
});

describe('Meter', () => {
  it('records each priced reply and carries the total across restarts', async () => {
    const file = ledger();
    vi.stubGlobal(
      'fetch',
      vi.fn(
        async () =>
          new Response(
            JSON.stringify({ usage: { prompt_tokens: 1_000_000, completion_tokens: 0 } }),
            { headers: { 'content-type': 'application/json' } },
          ),
      ),
    );
    const meter = new Meter(file);
    await meter.fetchFor('openai', 'gpt-5.4-mini', 'test')('https://example.invalid');
    expect(meter.spentOn('openai')).toBeCloseTo(0.75, 6);
    expect(new Meter(file).spentOn('openai')).toBeCloseTo(0.75, 6);
    const entry = JSON.parse(readFileSync(file, 'utf8').trim());
    expect(entry).toMatchObject({ provider: 'openai', model: 'gpt-5.4-mini', experiment: 'test' });
  });

  it('refuses before sending once the cap less the reserve is reached', async () => {
    const file = ledger();
    writeFileSync(
      file,
      `${JSON.stringify({ provider: 'anthropic', usd: CAPS.anthropic - RESERVE_USD })}\n`,
    );
    const network = vi.fn();
    vi.stubGlobal('fetch', network);
    const call = new Meter(file).fetchFor('anthropic', 'claude-haiku-5-5', 'test');
    await expect(call('https://example.invalid')).rejects.toBeInstanceOf(SpendCapReached);
    expect(network).not.toHaveBeenCalled();
  });

  it('will not call a model it has no price for', () => {
    expect(() => new Meter(ledger()).fetchFor('openai', 'gpt-9', 'test')).toThrow(/No price/);
  });

  it('keeps the providers apart', () => {
    const file = ledger();
    writeFileSync(file, `${JSON.stringify({ provider: 'openai', usd: CAPS.openai - 0.1 })}\n`);
    const meter = new Meter(file);
    expect(() => meter.check('openai')).toThrow(SpendCapReached);
    expect(() => meter.check('anthropic')).not.toThrow();
  });
});
