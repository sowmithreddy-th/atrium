import type Anthropic from '@anthropic-ai/sdk';
import type OpenAI from 'openai';
import { describe, expect, it } from 'vitest';
import { ModelRefusalError } from '../model.js';
import { anthropicModel } from './anthropic.js';
import { openAIModel } from './openai.js';

const request = { system: 'Judge these.', user: '[1] Likes jazz' };

describe('anthropicModel', () => {
  function fakeClient(response: object) {
    const sent: unknown[] = [];
    const client = {
      messages: {
        create: async (body: unknown, options: unknown) => {
          sent.push(body, options);
          return response;
        },
      },
    } as unknown as Anthropic;
    return { client, sent };
  }

  it('sends the prompt and joins the text blocks of the reply', async () => {
    const { client, sent } = fakeClient({
      stop_reason: 'end_turn',
      content: [
        { type: 'thinking', thinking: '' },
        { type: 'text', text: '{"verdicts":' },
        { type: 'text', text: '[]}' },
      ],
    });
    const model = anthropicModel({ client, model: 'claude-opus-5-5', effort: 'low' });

    await expect(model.complete(request)).resolves.toBe('{"verdicts":[]}');
    expect(model.name).toBe('anthropic:claude-opus-5-5');
    expect(sent[0]).toEqual({
      model: 'claude-opus-5-5',
      max_tokens: 16_000,
      system: 'Judge these.',
      messages: [{ role: 'user', content: '[1] Likes jazz' }],
      output_config: { effort: 'low' },
    });
  });

  it('throws when the model declines', async () => {
    const { client } = fakeClient({ stop_reason: 'refusal', content: [] });

    await expect(
      anthropicModel({ client, model: 'claude-opus-5-5' }).complete(request),
    ).rejects.toBeInstanceOf(ModelRefusalError);
  });
});

describe('openAIModel', () => {
  function fakeClient(message: object) {
    const sent: unknown[] = [];
    const client = {
      chat: {
        completions: {
          create: async (body: unknown) => {
            sent.push(body);
            return { choices: [{ message }] };
          },
        },
      },
    } as unknown as OpenAI;
    return { client, sent };
  }

  it('asks for a JSON object and returns the reply', async () => {
    const { client, sent } = fakeClient({ content: '{"verdicts":[]}', refusal: null });

    await expect(openAIModel({ client, model: 'gpt-5.4-mini' }).complete(request)).resolves.toBe(
      '{"verdicts":[]}',
    );
    expect(sent[0]).toEqual({
      model: 'gpt-5.4-mini',
      messages: [
        { role: 'system', content: 'Judge these.' },
        { role: 'user', content: '[1] Likes jazz' },
      ],
      response_format: { type: 'json_object' },
    });
  });

  it('throws when the model declines', async () => {
    const { client } = fakeClient({ content: null, refusal: 'I cannot help with that.' });

    await expect(
      openAIModel({ client, model: 'gpt-5.4-mini' }).complete(request),
    ).rejects.toBeInstanceOf(ModelRefusalError);
  });
});
