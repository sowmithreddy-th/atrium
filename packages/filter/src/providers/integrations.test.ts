import { FakeListChatModel } from '@langchain/core/utils/testing';
import { MockLanguageModelV4 } from 'ai/test';
import { describe, expect, it } from 'vitest';
import { createFilter } from '../filter.js';
import { ModelRefusalError } from '../model.js';
import { aiSdkModel } from './ai-sdk.js';
import { langChainModel } from './langchain.js';
import { ollamaModel } from './ollama.js';

const request = { system: 'Judge these.', user: '[1] Likes jazz' };

describe('ollamaModel', () => {
  function fakeFetch(status: number, body: unknown) {
    const sent: Array<{ url: string; init: RequestInit }> = [];
    const send = (async (url: string, init: RequestInit) => {
      sent.push({ url, init });
      return new Response(typeof body === 'string' ? body : JSON.stringify(body), { status });
    }) as unknown as typeof fetch;
    return { send, sent };
  }

  it("sends the prompt to Ollama's chat API with JSON output and returns the reply", async () => {
    const { send, sent } = fakeFetch(200, { message: { role: 'assistant', content: '{"v":1}' } });
    const model = ollamaModel({
      model: 'llama3.1',
      baseUrl: 'http://gpu-box:11434/',
      options: { temperature: 0 },
      fetch: send,
    });

    await expect(model.complete(request)).resolves.toBe('{"v":1}');
    expect(model.name).toBe('ollama:llama3.1');
    expect(sent[0]?.url).toBe('http://gpu-box:11434/api/chat');
    expect(JSON.parse(String(sent[0]?.init.body))).toEqual({
      model: 'llama3.1',
      messages: [
        { role: 'system', content: 'Judge these.' },
        { role: 'user', content: '[1] Likes jazz' },
      ],
      format: 'json',
      stream: false,
      options: { temperature: 0 },
    });
  });

  it('throws on an error status, so the filter keeps the fact private', async () => {
    const { send } = fakeFetch(404, '{"error":"model not found"}');

    await expect(ollamaModel({ model: 'nope', fetch: send }).complete(request)).rejects.toThrow(
      /404.*model not found/,
    );
  });

  it('places facts end to end, failing closed when Ollama is down', async () => {
    const down = (async () => {
      throw new TypeError('fetch failed');
    }) as unknown as typeof fetch;
    const filter = createFilter({ model: ollamaModel({ model: 'llama3.1', fetch: down }) });

    expect((await filter.place('Loves thriller movies')).placement).toBe('private');
    expect((await filter.place('Bank PIN is 4821')).placement).toBe('never_store');
  });
});

describe('aiSdkModel', () => {
  function mock(text: string, finish: 'stop' | 'content-filter' = 'stop') {
    return new MockLanguageModelV4({
      provider: 'mock-provider',
      modelId: 'mock-model',
      doGenerate: {
        content: [{ type: 'text', text }],
        finishReason: { unified: finish, raw: undefined },
        usage: {
          inputTokens: { total: 1, noCache: 1, cacheRead: 0, cacheWrite: 0 },
          outputTokens: { total: 1, text: 1, reasoning: 0 },
        },
        warnings: [],
      } as never,
    });
  }

  it('sends the instructions and statements and returns the text', async () => {
    const language = mock('{"verdicts":[]}');
    const model = aiSdkModel({ model: language });

    await expect(model.complete(request)).resolves.toBe('{"verdicts":[]}');
    expect(model.name).toBe('ai-sdk:mock-provider:mock-model');
    const prompt = language.doGenerateCalls[0]?.prompt;
    expect(prompt?.[0]).toMatchObject({ role: 'system', content: 'Judge these.' });
    expect(JSON.stringify(prompt?.[1])).toContain('[1] Likes jazz');
  });

  it('throws when the provider filtered the reply', async () => {
    await expect(
      aiSdkModel({ model: mock('', 'content-filter') }).complete(request),
    ).rejects.toBeInstanceOf(ModelRefusalError);
  });

  it('drives the filter', async () => {
    const reply = (verdict: object) => JSON.stringify({ verdicts: [{ i: 1, ...verdict }] });
    const language = new MockLanguageModelV4({
      doGenerate: async (options) => {
        const system = JSON.stringify(options.prompt[0]);
        const text = system.includes('fixed list')
          ? reply({ categories: [], confidence: 'high', never_store: false })
          : reply({ other: false, share: true });
        return {
          content: [{ type: 'text', text }],
          finishReason: { unified: 'stop', raw: undefined },
          usage: {
            inputTokens: { total: 1, noCache: 1, cacheRead: 0, cacheWrite: 0 },
            outputTokens: { total: 1, text: 1, reasoning: 0 },
          },
          warnings: [],
        } as never;
      },
    });

    const filter = createFilter({ model: aiSdkModel({ model: language }) });
    expect((await filter.place('Loves thriller movies')).placement).toBe('shared');
  });
});

describe('langChainModel', () => {
  it('sends a system and a human message and returns the text', async () => {
    const chat = new FakeListChatModel({ responses: ['{"verdicts":[]}'] });
    const model = langChainModel({ model: chat });

    await expect(model.complete(request)).resolves.toBe('{"verdicts":[]}');
    expect(model.name).toBe('langchain:fake-list');
  });

  it('drives the filter', async () => {
    const chat = new FakeListChatModel({
      responses: [
        '{"verdicts":[{"i":1,"categories":[],"confidence":"high","never_store":false}]}',
        '{"verdicts":[{"i":1,"other":false,"share":false,"reason":"job search"}]}',
      ],
    });
    const filter = createFilter({ model: langChainModel({ model: chat }) });

    const decision = await filter.place('Is interviewing at other companies');
    expect(decision.placement).toBe('private');
  });
});
