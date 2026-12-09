import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { DEFAULT_CLIENT_POLICY } from './app.js';
import { loadConfig } from './config.js';

const valid = {
  ATRIUM_SERVER_NAME: 'family.example',
  ATRIUM_ADMIN_TOKEN: 'x'.repeat(32),
  ATRIUM_MODEL_PROVIDER: 'openai',
  ATRIUM_MODEL: 'gpt-5.4-mini',
  OPENAI_API_KEY: 'sk-test',
};

describe('loadConfig', () => {
  it('needs nothing: a server with no settings asks for them on its setup page', () => {
    expect(loadConfig({})).toEqual({
      database: 'atrium.db',
      keyFile: 'atrium.key',
      host: '127.0.0.1',
      port: 8080,
      modelTimeoutMs: 60_000,
      updateCheck: true,
      clientPolicy: DEFAULT_CLIENT_POLICY,
      environment: {},
    });
    expect(loadConfig({ ATRIUM_SERVER_NAME: '', ATRIUM_ADMIN_TOKEN: '' }).environment).toEqual({});
  });

  it('reads every setting the environment gives', () => {
    expect(loadConfig(valid)).toEqual({
      adminToken: 'x'.repeat(32),
      database: 'atrium.db',
      keyFile: 'atrium.key',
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
    expect(loadConfig({ ATRIUM_DATABASE: '/data/atrium.db' }).keyFile).toBe(
      join('/data', 'atrium.key'),
    );
    expect(loadConfig({ ATRIUM_KEY_FILE: '/secrets/atrium.key' }).keyFile).toBe(
      '/secrets/atrium.key',
    );
    expect(loadConfig({ ATRIUM_DATABASE: ':memory:' }).keyFile).toBeUndefined();
    expect(loadConfig({ ATRIUM_ENCRYPTION_KEY: key }).encryptionKey).toBe(key);
    expect(() => loadConfig({ ATRIUM_ENCRYPTION_KEY: 'short' })).toThrow(/ATRIUM_ENCRYPTION_KEY/);
  });

  it('reads how long the model may take, in seconds', () => {
    expect(loadConfig({ ATRIUM_MODEL_TIMEOUT: '900' }).modelTimeoutMs).toBe(900_000);
    expect(loadConfig({ ATRIUM_MODEL_TIMEOUT: '' }).modelTimeoutMs).toBe(60_000);
    for (const wrong of ['0', '2', '4000', '1.5', 'slow']) {
      expect(() => loadConfig({ ATRIUM_MODEL_TIMEOUT: wrong })).toThrow(/ATRIUM_MODEL_TIMEOUT/);
    }
  });

  it('reads the port a browser uses, for the setup link', () => {
    expect(loadConfig({ ATRIUM_HOST_PORT: '8081' }).browserPort).toBe(8081);
    expect(loadConfig({}).browserPort).toBeUndefined();
    expect(() => loadConfig({ ATRIUM_HOST_PORT: 'eighty' })).toThrow(/ATRIUM_HOST_PORT/);
  });

  it('reads an OpenAI-compatible server address', () => {
    const config = loadConfig({
      ...valid,
      OPENAI_API_KEY: undefined,
      ATRIUM_MODEL_BASE_URL: 'http://localhost:11434/v1',
    });

    expect(config.environment.model).toEqual({
      provider: 'openai',
      id: 'gpt-5.4-mini',
      baseURL: 'http://localhost:11434/v1',
    });
  });

  it('takes the model whole or not at all', () => {
    expect(() => loadConfig({ ...valid, OPENAI_API_KEY: undefined })).toThrow(/OPENAI_API_KEY/);
    expect(() => loadConfig({ ...valid, ATRIUM_MODEL_PROVIDER: 'anthropic' })).toThrow(
      /ANTHROPIC_API_KEY is required/,
    );
    expect(() => loadConfig({ ATRIUM_MODEL_PROVIDER: 'openai', OPENAI_API_KEY: 'k' })).toThrow(
      /ATRIUM_MODEL is required/,
    );
    expect(() => loadConfig({ ATRIUM_MODEL: 'gpt-5.4-mini' })).toThrow(
      /ATRIUM_MODEL_PROVIDER is required/,
    );
    expect(
      loadConfig({ ...valid, ATRIUM_MODEL_PROVIDER: 'anthropic', ANTHROPIC_API_KEY: 'k' })
        .environment.model,
    ).toEqual({ provider: 'anthropic', id: 'gpt-5.4-mini', apiKey: 'k' });
  });

  it('lists every problem at once', () => {
    expect(() =>
      loadConfig({
        ATRIUM_SERVER_NAME: 'not a name',
        ATRIUM_ADMIN_TOKEN: 'short',
        ATRIUM_MODEL_PROVIDER: 'other',
      }),
    ).toThrow(/ATRIUM_SERVER_NAME[\s\S]*ATRIUM_ADMIN_TOKEN[\s\S]*ATRIUM_MODEL_PROVIDER/);
  });

  it('reads the public URL as an origin and refuses unsafe ones', () => {
    const url = (value: string) =>
      loadConfig({ ...valid, ATRIUM_PUBLIC_URL: value }).environment.publicUrl;
    expect(url('https://atrium.example/')).toBe('https://atrium.example');
    expect(url('http://localhost:8080')).toBe('http://localhost:8080');
    for (const unsafe of ['http://atrium.example', 'https://atrium.example/app', 'not a url']) {
      expect(() => loadConfig({ ...valid, ATRIUM_PUBLIC_URL: unsafe })).toThrow(
        /ATRIUM_PUBLIC_URL/,
      );
    }
  });

  it('reads and checks the assistant lists', () => {
    const config = loadConfig({ ...valid, ATRIUM_OAUTH_CLIENT_HOSTS: 'agent.example=Agent' });

    expect([...config.clientPolicy.clientHosts]).toEqual([['agent.example', 'Agent']]);
    expect(() => loadConfig({ ...valid, ATRIUM_OAUTH_REDIRECT_DOMAINS: 'no name' })).toThrow(
      /ATRIUM_OAUTH_REDIRECT_DOMAINS/,
    );
  });
});
