import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { DEFAULT_CLIENT_POLICY } from './app.js';
import { loadConfig } from './config.js';

const valid = {
  CLONAAR_SERVER_NAME: 'family.example',
  CLONAAR_ADMIN_TOKEN: 'x'.repeat(32),
  CLONAAR_MODEL_PROVIDER: 'openai',
  CLONAAR_MODEL: 'gpt-5.4-mini',
  OPENAI_API_KEY: 'sk-test',
};

describe('loadConfig', () => {
  it('needs nothing: a server with no settings asks for them on its setup page', () => {
    expect(loadConfig({})).toEqual({
      database: 'clonaar-memory.db',
      keyFile: 'clonaar-memory.key',
      host: '127.0.0.1',
      port: 8080,
      modelTimeoutMs: 60_000,
      updateCheck: true,
      clientPolicy: DEFAULT_CLIENT_POLICY,
      environment: {},
    });
    expect(loadConfig({ CLONAAR_SERVER_NAME: '', CLONAAR_ADMIN_TOKEN: '' }).environment).toEqual(
      {},
    );
  });

  it('reads every setting the environment gives', () => {
    expect(loadConfig(valid)).toEqual({
      adminToken: 'x'.repeat(32),
      database: 'clonaar-memory.db',
      keyFile: 'clonaar-memory.key',
      host: '127.0.0.1',
      port: 8080,
      modelTimeoutMs: 60_000,
      updateCheck: true,
      clientPolicy: DEFAULT_CLIENT_POLICY,
      environment: {
        serverName: 'family.example',
        model: { provider: 'openai', id: 'gpt-5.4-mini', apiKey: 'sk-test' },
      },
    });
  });

  it('keeps the encryption key beside the database, or takes it from the environment', () => {
    const key = Buffer.alloc(32, 7).toString('base64');
    expect(loadConfig({ CLONAAR_DATABASE: '/data/clonaar-memory.db' }).keyFile).toBe(
      join('/data', 'clonaar-memory.key'),
    );
    expect(loadConfig({ CLONAAR_KEY_FILE: '/secrets/clonaar-memory.key' }).keyFile).toBe(
      '/secrets/clonaar-memory.key',
    );
    expect(loadConfig({ CLONAAR_DATABASE: ':memory:' }).keyFile).toBeUndefined();
    expect(loadConfig({ CLONAAR_ENCRYPTION_KEY: key }).encryptionKey).toBe(key);
    expect(() => loadConfig({ CLONAAR_ENCRYPTION_KEY: 'short' })).toThrow(/CLONAAR_ENCRYPTION_KEY/);
  });

  it('reads how long the model may take, in seconds', () => {
    expect(loadConfig({ CLONAAR_MODEL_TIMEOUT: '900' }).modelTimeoutMs).toBe(900_000);
    expect(loadConfig({ CLONAAR_MODEL_TIMEOUT: '' }).modelTimeoutMs).toBe(60_000);
    for (const wrong of ['0', '2', '4000', '1.5', 'slow']) {
      expect(() => loadConfig({ CLONAAR_MODEL_TIMEOUT: wrong })).toThrow(/CLONAAR_MODEL_TIMEOUT/);
    }
  });

  it('reads the port a browser uses, for the setup link', () => {
    expect(loadConfig({ CLONAAR_HOST_PORT: '8081' }).browserPort).toBe(8081);
    expect(loadConfig({}).browserPort).toBeUndefined();
    expect(() => loadConfig({ CLONAAR_HOST_PORT: 'eighty' })).toThrow(/CLONAAR_HOST_PORT/);
  });

  it('reads an OpenAI-compatible server address', () => {
    const config = loadConfig({
      ...valid,
      OPENAI_API_KEY: undefined,
      CLONAAR_MODEL_BASE_URL: 'http://localhost:11434/v1',
    });

    expect(config.environment.model).toEqual({
      provider: 'openai',
      id: 'gpt-5.4-mini',
      baseURL: 'http://localhost:11434/v1',
    });
  });

  it('takes the model whole or not at all', () => {
    expect(() => loadConfig({ ...valid, OPENAI_API_KEY: undefined })).toThrow(/OPENAI_API_KEY/);
    expect(() => loadConfig({ ...valid, CLONAAR_MODEL_PROVIDER: 'anthropic' })).toThrow(
      /ANTHROPIC_API_KEY is required/,
    );
    expect(() => loadConfig({ CLONAAR_MODEL_PROVIDER: 'openai', OPENAI_API_KEY: 'k' })).toThrow(
      /CLONAAR_MODEL is required/,
    );
    expect(() => loadConfig({ CLONAAR_MODEL: 'gpt-5.4-mini' })).toThrow(
      /CLONAAR_MODEL_PROVIDER is required/,
    );
    expect(
      loadConfig({ ...valid, CLONAAR_MODEL_PROVIDER: 'anthropic', ANTHROPIC_API_KEY: 'k' })
        .environment.model,
    ).toEqual({ provider: 'anthropic', id: 'gpt-5.4-mini', apiKey: 'k' });
  });

  it('takes one key for any provider in CLONAAR_MODEL_API_KEY', () => {
    const gemini = {
      ...valid,
      OPENAI_API_KEY: undefined,
      CLONAAR_MODEL: 'gemini-model',
      CLONAAR_MODEL_BASE_URL: 'https://generativelanguage.googleapis.com/v1beta/openai/',
      CLONAAR_MODEL_API_KEY: 'g',
    };
    expect(loadConfig(gemini).environment.model).toEqual({
      provider: 'openai',
      id: 'gemini-model',
      baseURL: 'https://generativelanguage.googleapis.com/v1beta/openai/',
      apiKey: 'g',
    });
    expect(
      loadConfig({
        ...valid,
        OPENAI_API_KEY: undefined,
        CLONAAR_MODEL_PROVIDER: 'anthropic',
        CLONAAR_MODEL_API_KEY: 'a',
      }).environment.model,
    ).toMatchObject({ provider: 'anthropic', apiKey: 'a' });
    // It wins over the provider's own name when both are set.
    expect(
      loadConfig({ ...valid, CLONAAR_MODEL_API_KEY: 'chosen' }).environment.model?.apiKey,
    ).toBe('chosen');
  });

  it('lists every problem at once', () => {
    expect(() =>
      loadConfig({
        CLONAAR_SERVER_NAME: 'not a name',
        CLONAAR_ADMIN_TOKEN: 'short',
        CLONAAR_MODEL_PROVIDER: 'other',
      }),
    ).toThrow(/CLONAAR_SERVER_NAME[\s\S]*CLONAAR_ADMIN_TOKEN[\s\S]*CLONAAR_MODEL_PROVIDER/);
  });

  it('reads the public URL as an origin and refuses unsafe ones', () => {
    const url = (value: string) =>
      loadConfig({ ...valid, CLONAAR_PUBLIC_URL: value }).environment.publicUrl;
    expect(url('https://clonaar.example/')).toBe('https://clonaar.example');
    expect(url('http://localhost:8080')).toBe('http://localhost:8080');
    for (const unsafe of ['http://clonaar.example', 'https://clonaar.example/app', 'not a url']) {
      expect(() => loadConfig({ ...valid, CLONAAR_PUBLIC_URL: unsafe })).toThrow(
        /CLONAAR_PUBLIC_URL/,
      );
    }
  });

  it('reads and checks the assistant lists', () => {
    const config = loadConfig({ ...valid, CLONAAR_OAUTH_CLIENT_HOSTS: 'agent.example=Agent' });

    expect([...config.clientPolicy.clientHosts]).toEqual([['agent.example', 'Agent']]);
    expect(() => loadConfig({ ...valid, CLONAAR_OAUTH_REDIRECT_DOMAINS: 'no name' })).toThrow(
      /CLONAAR_OAUTH_REDIRECT_DOMAINS/,
    );
  });
});
