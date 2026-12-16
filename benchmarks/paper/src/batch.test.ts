import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type Anthropic from '@anthropic-ai/sdk';
import { describe, expect, it, vi } from 'vitest';
import { type BatchOptions, runAnthropicBatch, worstCaseUsd } from './batch.js';
import { CAPS, Meter, RESERVE_USD } from './meter.js';

const dir = () => mkdtempSync(join(tmpdir(), 'batch-'));

function options(folder: string, meter = new Meter(join(folder, 'ledger.jsonl'))): BatchOptions {
  return {
    provider: 'anthropic',
    model: 'claude-sonnet-5-5',
    experiment: 'panel-test',
    stateFile: join(folder, 'state.json'),
    meter,
    maxOutputTokens: 1000,
    effort: 'low',
  };
}

function fakeClient(batchId = 'batch_1') {
  const message = (text: string, stop = 'end_turn') => ({
    stop_reason: stop,
    content: [{ type: 'text', text }],
    usage: { input_tokens: 1000, output_tokens: 100 },
  });
  const create = vi.fn(async () => ({ id: batchId }));
  const client = {
    messages: {
      batches: {
        create,
        retrieve: vi.fn(async () => ({ processing_status: 'ended' })),
        results: vi.fn(async () =>
          (async function* () {
            yield { custom_id: 'a', result: { type: 'succeeded', message: message('{"x":1}') } };
            yield {
              custom_id: 'b',
              result: { type: 'succeeded', message: message('', 'refusal') },
            };
            yield { custom_id: 'c', result: { type: 'errored' } };
          })(),
        ),
      },
    },
  };
  return { client: client as unknown as Anthropic, create };
}

const requests = [
  { id: 'a', system: 's', user: 'u' },
  { id: 'b', system: 's', user: 'u' },
  { id: 'c', system: 's', user: 'u' },
];

describe('runAnthropicBatch', () => {
  it('keeps replies, drops refusals and errors, and records cost once at half price', async () => {
    const folder = dir();
    const opts = options(folder);
    const { client } = fakeClient();
    const replies = await runAnthropicBatch(client, opts, requests, 0);
    expect([...replies.entries()]).toEqual([['a', '{"x":1}']]);
    // Two billed results, each 1000 in + 100 out at $2/$10 per million, halved.
    expect(opts.meter.spentOn('anthropic')).toBeCloseTo((2 * (0.002 + 0.001)) / 2, 9);

    const again = await runAnthropicBatch(client, opts, requests, 0);
    expect(again.size).toBe(1);
    expect(opts.meter.spentOn('anthropic')).toBeCloseTo(0.003, 9);
  });

  it('records a second batch under the same experiment name: it was paid for too', async () => {
    const folder = dir();
    const opts = options(folder);
    await runAnthropicBatch(fakeClient('batch_1').client, opts, requests, 0);
    const rerun = { ...opts, stateFile: join(folder, 'state-2.json') };
    await runAnthropicBatch(fakeClient('batch_2').client, rerun, requests, 0);
    expect(opts.meter.spentOn('anthropic')).toBeCloseTo(0.006, 9);
  });

  it('collects a batch already submitted instead of submitting again', async () => {
    const folder = dir();
    writeFileSync(
      join(folder, 'state.json'),
      JSON.stringify({ batchId: 'batch_1', provider: 'anthropic', model: 'x', count: 3 }),
    );
    const { client, create } = fakeClient();
    await runAnthropicBatch(client, options(folder), requests, 0);
    expect(create).not.toHaveBeenCalled();
  });

  it('refuses before submitting when the worst case could cross the cap', async () => {
    const folder = dir();
    writeFileSync(
      join(folder, 'ledger.jsonl'),
      `${JSON.stringify({ provider: 'anthropic', experiment: 'old', usd: CAPS.anthropic - RESERVE_USD - 0.01 })}\n`,
    );
    const { client, create } = fakeClient();
    const big = { ...options(folder), maxOutputTokens: 100_000 };
    await expect(runAnthropicBatch(client, big, requests, 0)).rejects.toThrow(
      /could cost up to .* more than the \$0\.01 left/,
    );
    expect(create).not.toHaveBeenCalled();
  });
});

describe('worstCaseUsd', () => {
  it('counts every character as a token and the full output allowance, halved', () => {
    const usd = worstCaseUsd(options(dir()), [{ id: 'a', system: 'x'.repeat(1000), user: '' }]);
    expect(usd).toBeCloseTo((1000 * 2 + 1000 * 10) / 1_000_000 / 2, 9);
  });
});
