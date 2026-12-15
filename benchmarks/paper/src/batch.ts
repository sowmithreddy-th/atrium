import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname } from 'node:path';
import type Anthropic from '@anthropic-ai/sdk';
import type OpenAI from 'openai';
import { toFile } from 'openai/core/uploads';
import { type Meter, PRICES, type Provider, usageFrom } from './meter.js';

/**
 * Half-price batch requests for work nobody waits on (labelling, judging). A submitted batch is
 * written to a state file before anything else happens, so a crash or a second run collects the
 * batch already paid for instead of submitting it again.
 */

export interface BatchRequest {
  readonly id: string;
  readonly system: string;
  readonly user: string;
}

export interface BatchOptions {
  readonly provider: Provider;
  readonly model: string;
  readonly experiment: string;
  readonly stateFile: string;
  readonly meter: Meter;
  /** Most output tokens one request may use, thinking included. Also bounds the cost estimate. */
  readonly maxOutputTokens: number;
  /** Anthropic `effort` / OpenAI `reasoning_effort`. */
  readonly effort: 'low' | 'medium' | 'high';
}

interface State {
  readonly batchId: string;
  readonly provider: Provider;
  readonly model: string;
  readonly count: number;
}

/**
 * The most a batch can cost: every input character as a token (real text averages about four
 * characters a token, so this is about four times too high) and every request using its full output
 * allowance, at half price.
 */
export function worstCaseUsd(options: BatchOptions, requests: readonly BatchRequest[]): number {
  const price = PRICES[`${options.provider}:${options.model}`];
  if (!price) {
    throw new Error(`No price is known for ${options.provider}:${options.model}.`);
  }
  const inputTokens = requests.reduce((sum, r) => sum + r.system.length + r.user.length, 0);
  const outputTokens = requests.length * options.maxOutputTokens;
  return (inputTokens * price.input + outputTokens * price.output) / 1_000_000 / 2;
}

function readState(file: string): State | undefined {
  return existsSync(file) ? (JSON.parse(readFileSync(file, 'utf8')) as State) : undefined;
}

function saveState(file: string, state: State): void {
  mkdirSync(dirname(file), { recursive: true });
  writeFileSync(file, `${JSON.stringify(state, null, 2)}\n`);
}

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

/** Replies by request id. A request that failed or was refused has no entry. */
export type BatchReplies = Map<string, string>;

export async function runOpenAIBatch(
  client: OpenAI,
  options: BatchOptions,
  requests: readonly BatchRequest[],
  pollMs = 60_000,
): Promise<BatchReplies> {
  let state = readState(options.stateFile);
  if (!state) {
    guard(options, requests);
    const lines = requests.map((request) =>
      JSON.stringify({
        custom_id: request.id,
        method: 'POST',
        url: '/v1/chat/completions',
        body: {
          model: options.model,
          messages: [
            { role: 'system', content: request.system },
            { role: 'user', content: request.user },
          ],
          response_format: { type: 'json_object' },
          reasoning_effort: options.effort,
          max_completion_tokens: options.maxOutputTokens,
        },
      }),
    );
    const file = await client.files.create({
      file: await toFile(Buffer.from(`${lines.join('\n')}\n`), `${options.experiment}.jsonl`),
      purpose: 'batch',
    });
    const batch = await client.batches.create({
      input_file_id: file.id,
      endpoint: '/v1/chat/completions',
      completion_window: '24h',
    });
    state = { batchId: batch.id, provider: 'openai', model: options.model, count: requests.length };
    saveState(options.stateFile, state);
  }

  let batch = await client.batches.retrieve(state.batchId);
  while (!['completed', 'failed', 'expired', 'cancelled'].includes(batch.status)) {
    await sleep(pollMs);
    batch = await client.batches.retrieve(state.batchId);
  }
  const replies: BatchReplies = new Map();
  if (!batch.output_file_id) {
    return replies;
  }
  const text = await (await client.files.content(batch.output_file_id)).text();
  const price = PRICES[`openai:${options.model}`];
  for (const line of text.split('\n')) {
    if (line.trim() === '') continue;
    const row = JSON.parse(line) as {
      custom_id: string;
      response?: { status_code: number; body: Record<string, unknown> };
    };
    const body = row.response?.body;
    if (!body || row.response?.status_code !== 200) continue;
    const usage = usageFrom('openai', body);
    if (usage && price && !recorded(options, state.batchId, row.custom_id)) {
      options.meter.record(
        {
          provider: 'openai',
          model: options.model,
          experiment: tag(options, state.batchId, row.custom_id),
          batch: true,
          ms: 0,
          ...usage,
        },
        price,
      );
    }
    const choice = (body.choices as { message?: { content?: string; refusal?: string } }[])?.[0];
    if (choice?.message?.content && !choice.message.refusal) {
      replies.set(row.custom_id, choice.message.content);
    }
  }
  return replies;
}

export async function runAnthropicBatch(
  client: Anthropic,
  options: BatchOptions,
  requests: readonly BatchRequest[],
  pollMs = 60_000,
): Promise<BatchReplies> {
  let state = readState(options.stateFile);
  if (!state) {
    guard(options, requests);
    const batch = await client.messages.batches.create({
      requests: requests.map((request) => ({
        custom_id: request.id,
        params: {
          model: options.model,
          max_tokens: options.maxOutputTokens,
          system: request.system,
          messages: [{ role: 'user', content: request.user }],
          output_config: { effort: options.effort },
        },
      })),
    });
    state = {
      batchId: batch.id,
      provider: 'anthropic',
      model: options.model,
      count: requests.length,
    };
    saveState(options.stateFile, state);
  }

  let batch = await client.messages.batches.retrieve(state.batchId);
  while (batch.processing_status !== 'ended') {
    await sleep(pollMs);
    batch = await client.messages.batches.retrieve(state.batchId);
  }
  const replies: BatchReplies = new Map();
  const price = PRICES[`anthropic:${options.model}`];
  for await (const result of await client.messages.batches.results(state.batchId)) {
    if (result.result.type !== 'succeeded') continue;
    const message = result.result.message;
    const usage = usageFrom('anthropic', message);
    if (usage && price && !recorded(options, state.batchId, result.custom_id)) {
      options.meter.record(
        {
          provider: 'anthropic',
          model: options.model,
          experiment: tag(options, state.batchId, result.custom_id),
          batch: true,
          ms: 0,
          ...usage,
        },
        price,
      );
    }
    if (message.stop_reason === 'refusal') continue;
    const text = message.content
      .flatMap((block) => (block.type === 'text' ? [block.text] : []))
      .join('');
    if (text) replies.set(result.custom_id, text);
  }
  return replies;
}

/** Refuses a batch whose worst case could cross the provider's cap. */
function guard(options: BatchOptions, requests: readonly BatchRequest[]): void {
  options.meter.check(options.provider);
  const worst = worstCaseUsd(options, requests);
  const left = capLeft(options);
  if (worst > left) {
    throw new Error(
      `This batch could cost up to $${worst.toFixed(2)} (a deliberate over-estimate), more than the $${left.toFixed(2)} left under the ${options.provider} cap. Send it in smaller parts. Nothing was sent.`,
    );
  }
}

function capLeft(options: BatchOptions): number {
  return options.meter.remaining(options.provider);
}

/** Ledger tag for one batch result: the experiment and the request, so collecting twice can be
 * detected. */
/**
 * A result's ledger tag names its batch, so a later batch with the same experiment name (a rerun
 * under a new rubric or prompt) is never mistaken for one already paid for and left off the meter.
 */
function tag(options: BatchOptions, batchId: string, id: string): string {
  return `${options.experiment}#${batchId}#${id}`;
}

function recorded(options: BatchOptions, batchId: string, id: string): boolean {
  return options.meter.hasExperiment(tag(options, batchId, id));
}
