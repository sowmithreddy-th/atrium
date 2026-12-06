import { describe, expect, it } from 'vitest';
import { loadConfig } from './config.js';

const valid = {
  ATRIUM_SERVER_NAME: 'family.example',
  ATRIUM_ADMIN_TOKEN: 'x'.repeat(32),
  ATRIUM_MODEL_PROVIDER: 'openai',
  ATRIUM_MODEL: 'gpt-5.4-mini',
};

describe('loadConfig', () => {
  it('applies defaults', () => {
    expect(loadConfig(valid)).toEqual({
      serverName: 'family.example',
      adminToken: 'x'.repeat(32),
      database: 'atrium.db',
      host: '127.0.0.1',
      port: 8080,
      model: { provider: 'openai', id: 'gpt-5.4-mini' },
    });
  });

  it('reads an OpenAI-compatible server address', () => {
    const config = loadConfig({ ...valid, ATRIUM_MODEL_BASE_URL: 'http://localhost:11434/v1' });

    expect(config.model.baseURL).toBe('http://localhost:11434/v1');
  });

  it('lists every problem at once', () => {
    expect(() =>
      loadConfig({ ATRIUM_ADMIN_TOKEN: 'short', ATRIUM_MODEL_PROVIDER: 'other' }),
    ).toThrow(
      /ATRIUM_SERVER_NAME[\s\S]*ATRIUM_ADMIN_TOKEN[\s\S]*ATRIUM_MODEL_PROVIDER[\s\S]*ATRIUM_MODEL /,
    );
  });
});
