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
  it('applies defaults', () => {
    expect(loadConfig(valid)).toEqual({
      serverName: 'family.example',
      adminToken: 'x'.repeat(32),
      database: 'atrium.db',
      host: '127.0.0.1',
      port: 8080,
      clientPolicy: DEFAULT_CLIENT_POLICY,
      model: { provider: 'openai', id: 'gpt-5.4-mini', apiKey: 'sk-test' },
    });
  });

  it('reads an OpenAI-compatible server address', () => {
    const config = loadConfig({
      ...valid,
      OPENAI_API_KEY: undefined,
      ATRIUM_MODEL_BASE_URL: 'http://localhost:11434/v1',
    });

    expect(config.model).toEqual({
      provider: 'openai',
      id: 'gpt-5.4-mini',
      baseURL: 'http://localhost:11434/v1',
    });
  });

  it("requires the chosen provider's key", () => {
    expect(() => loadConfig({ ...valid, OPENAI_API_KEY: undefined })).toThrow(/OPENAI_API_KEY/);
    expect(() => loadConfig({ ...valid, ATRIUM_MODEL_PROVIDER: 'anthropic' })).toThrow(
      /ANTHROPIC_API_KEY is required/,
    );
    expect(
      loadConfig({ ...valid, ATRIUM_MODEL_PROVIDER: 'anthropic', ANTHROPIC_API_KEY: 'k' }).model,
    ).toEqual({ provider: 'anthropic', id: 'gpt-5.4-mini', apiKey: 'k' });
  });

  it('lists every problem at once', () => {
    expect(() =>
      loadConfig({ ATRIUM_ADMIN_TOKEN: 'short', ATRIUM_MODEL_PROVIDER: 'other' }),
    ).toThrow(
      /ATRIUM_SERVER_NAME[\s\S]*ATRIUM_ADMIN_TOKEN[\s\S]*ATRIUM_MODEL_PROVIDER[\s\S]*ATRIUM_MODEL /,
    );
  });

  it('reads the public URL as an origin and refuses unsafe ones', () => {
    expect(loadConfig({ ...valid, ATRIUM_PUBLIC_URL: 'https://atrium.example/' }).publicUrl).toBe(
      'https://atrium.example',
    );
    expect(loadConfig({ ...valid, ATRIUM_PUBLIC_URL: 'http://localhost:8080' }).publicUrl).toBe(
      'http://localhost:8080',
    );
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
