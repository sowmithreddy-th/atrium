import type { ClassifierModel } from '@clonaar/filter';
import { describe, expect, it } from 'vitest';
import { checkModel } from './model.js';
import { readModelForm } from './settings.js';

const OWN = { provider: 'openai', id: '', baseURL: 'http://localhost:11434/v1' } as const;

/** A model that answers after `ms`, or fails with an HTTP status. */
function answering(ms = 0, status?: number) {
  const used: string[] = [];
  const create = (model: { id: string }): ClassifierModel => ({
    name: 'test',
    async complete() {
      used.push(model.id);
      await new Promise((resolve) => setTimeout(resolve, ms));
      if (status) {
        throw Object.assign(new Error('no'), { status });
      }
      return '{"ok": true}';
    },
  });
  return { used, create };
}

describe('checking a model of your own', () => {
  it('uses the one model the server has when none is named', async () => {
    const { used, create } = answering();
    const checked = await checkModel(OWN, { create, listModels: async () => ['qwen3:4b'] });
    expect(checked).toEqual({ model: { ...OWN, id: 'qwen3:4b' } });
    expect(used).toEqual(['qwen3:4b']);
  });

  it('lists the models to choose from, or says there are none', async () => {
    const { create } = answering();
    const several = await checkModel(OWN, {
      create,
      listModels: async () => ['qwen3:4b', 'gemma4:e4b'],
    });
    expect(several).toEqual({
      problem: 'Your model server has several models. Choose one under Model.',
      choices: ['qwen3:4b', 'gemma4:e4b'],
    });
    const none = await checkModel(OWN, { create, listModels: async () => [] });
    expect('problem' in none && none.problem).toContain('ollama pull');
  });

  it('names the models it has when the one typed is not among them', async () => {
    const { create } = answering(0, 404);
    const checked = await checkModel(
      { ...OWN, id: 'llama9' },
      { create, listModels: async () => ['qwen3:4b'] },
    );
    expect(checked).toEqual({
      problem:
        'Your model server has no model called llama9. Choose one of the models it has under Model.',
      choices: ['qwen3:4b'],
    });
  });

  it('says when it answered too slowly for the wait it has', async () => {
    const { create } = answering(30);
    const named = { ...OWN, id: 'qwen3:4b' };
    expect(await checkModel(named, { create, slowMs: 10 })).toEqual({ model: named, slow: true });
    // With a long wait set, a slow model has time enough.
    expect(await checkModel(named, { create, slowMs: 10, timeoutMs: 900_000 })).toEqual({
      model: named,
    });
  });

  it('lets the model name be left empty: recommended for OpenAI and Anthropic, listed for the rest', () => {
    expect(readModelForm({ provider: 'own', baseUrl: OWN.baseURL })).toMatchObject({
      model: { id: '', baseURL: OWN.baseURL },
    });
    expect(readModelForm({ provider: 'anthropic', apiKey: 'k' })).toEqual({
      model: { provider: 'anthropic', id: 'claude-haiku-5-5', apiKey: 'k' },
    });
  });

  it('takes a listed provider from the list, with no address typed', () => {
    expect(readModelForm({ provider: 'groq', apiKey: 'g', baseUrl: 'ignored' })).toEqual({
      model: { provider: 'openai', id: '', baseURL: 'https://api.groq.com/openai/v1', apiKey: 'g' },
    });
    expect(readModelForm({ provider: 'gemini', model: 'm' })).toEqual({
      problem: 'Paste your Google Gemini API key. Clonaar Memory uses it only to sort facts.',
    });
    expect(readModelForm({ provider: 'nobody', apiKey: 'k' })).toHaveProperty('problem');
  });

  it('takes another provider by its address, with a name and a key', () => {
    const gemini = 'https://generativelanguage.googleapis.com/v1beta/openai/';
    expect(
      readModelForm({ provider: 'other', baseUrl: gemini, model: 'gemini-model', apiKey: 'g' }),
    ).toEqual({
      model: { provider: 'openai', id: 'gemini-model', baseURL: gemini, apiKey: 'g' },
    });
    expect(readModelForm({ provider: 'other', baseUrl: gemini, apiKey: 'g' })).toMatchObject({
      model: { id: '', baseURL: gemini },
    });
    expect(readModelForm({ provider: 'other', baseUrl: gemini, model: 'm' })).toEqual({
      problem: 'Paste the provider’s API key. Clonaar Memory uses it only to sort facts.',
    });
    expect(readModelForm({ provider: 'other', model: 'm', apiKey: 'g' })).toHaveProperty('problem');
  });
});

describe('the model fields', () => {
  it('show a saved provider by its name, another address as another API, a home server as your own', async () => {
    const { modelFields } = await import('./admin/pages.js');
    const listed = modelFields({
      model: { provider: 'openai', id: 'm', baseURL: 'https://openrouter.ai/api/v1/', apiKey: 'k' },
    });
    expect(listed).toContain('<option value="openrouter" selected>OpenRouter</option>');
    expect(listed).toContain('name="baseUrl" value=""');
    const other = modelFields({
      model: { provider: 'openai', id: 'm', baseURL: 'https://api.example.com/v1', apiKey: 'k' },
    });
    expect(other).toContain('value="other" selected');
    expect(other).toContain('value="https://api.example.com/v1"');
    const own = modelFields({ model: { provider: 'openai', id: 'm', baseURL: OWN.baseURL } });
    expect(own).toContain('value="own" selected');
  });

  it('offer the server’s models as a list, the tested one picked first', async () => {
    const { modelFields } = await import('./admin/pages.js');
    const html = modelFields({
      values: { provider: 'own' },
      choices: ['gemma3:4b', 'qwen3:4b-instruct-2507-q4_K_M'],
      focus: true,
    });
    expect(html).toContain('<select id="model" name="model" required autofocus>');
    expect(html).toContain(
      '<option value="qwen3:4b-instruct-2507-q4_K_M" selected>qwen3:4b-instruct-2507-q4_K_M — tested</option>',
    );
    expect(html).toContain('value="own" selected');
  });
});

describe('where the model is, as the pages say it', () => {
  it('calls only this computer or the home network your own server', async () => {
    const { describeModel, isLocalModel } = await import('./settings.js');
    for (const local of [
      'http://localhost:11434/v1',
      'http://127.0.0.1:11434/v1',
      'http://192.168.1.20:11434/v1',
      'http://10.0.0.5/v1',
      'http://172.20.0.3:11434/v1',
      'http://ollama:11434/v1',
      'http://host.docker.internal:11434/v1',
      'http://nas.local:8080/v1',
      'http://[::1]:11434/v1',
    ]) {
      expect(isLocalModel(local), local).toBe(true);
    }
    for (const away of [
      'https://api.openai.com/v1',
      'https://openrouter.ai/api/v1',
      'http://172.32.0.1/v1',
      'https://8.8.8.8/v1',
    ]) {
      expect(isLocalModel(away), away).toBe(false);
    }
    expect(
      describeModel({
        provider: 'openai',
        id: 'gpt-5.4-mini',
        baseURL: 'https://api.openai.com/v1',
      }),
    ).toBe('gpt-5.4-mini at api.openai.com');
    expect(
      describeModel({ provider: 'openai', id: 'llama3', baseURL: 'http://localhost:11434/v1' }),
    ).toBe('llama3 on your own server at http://localhost:11434/v1');
    expect(
      describeModel({
        provider: 'openai',
        id: 'llama-3.3-70b',
        baseURL: 'https://api.groq.com/openai/v1',
      }),
    ).toBe('llama-3.3-70b from Groq');
  });
});
