import { existsSync, mkdtempSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { keyIn, openDatabase } from './encryption.js';

const folders: string[] = [];

function paths() {
  const folder = mkdtempSync(join(tmpdir(), 'clonaar-memory-key-'));
  folders.push(folder);
  return {
    database: join(folder, 'clonaar-memory.db'),
    keyFile: join(folder, 'clonaar-memory.key'),
  };
}

afterEach(() => {
  for (const folder of folders.splice(0)) {
    rmSync(folder, { recursive: true, force: true });
  }
});

describe('openDatabase', () => {
  it('makes a key file on the first start and uses it after', async () => {
    const config = paths();

    const first = await openDatabase(config);
    await first.store.putSettings({ server_name: 'family.example' });
    first.store.close();
    expect(first.created).toBe(true);
    expect(first.encryption).toMatchObject({ source: 'file', path: config.keyFile });
    const key = readFileSync(config.keyFile, 'utf8').trim();
    expect(first.encryption?.key).toBe(key);
    if (process.platform !== 'win32') {
      expect(statSync(config.keyFile).mode & 0o777).toBe(0o600);
    }

    const second = await openDatabase(config);
    expect(second.created).toBe(false);
    await expect(second.store.getSettings()).resolves.toEqual({ server_name: 'family.example' });
    second.store.close();
  });

  it('opens with a copy downloaded from the administration page put back as the key file', async () => {
    const config = paths();
    const first = await openDatabase(config);
    await first.store.putSettings({ server_name: 'family.example' });
    first.store.close();
    const key = readFileSync(config.keyFile, 'utf8').trim();
    writeFileSync(
      config.keyFile,
      `# The encryption key of the server "family".\r\n# It opens every memory.\r\n${key}\r\n`,
    );

    const again = await openDatabase(config);
    await expect(again.store.getSettings()).resolves.toEqual({ server_name: 'family.example' });
    again.store.close();
    expect(keyIn('\n  abc  \n\n')).toBe('abc');
  });

  it('never makes a new key for a locked database whose key file went missing', async () => {
    const config = paths();
    (await openDatabase(config)).store.close();
    rmSync(config.keyFile);

    await expect(openDatabase(config)).rejects.toThrow(/key file .* is missing/);
    expect(existsSync(config.keyFile)).toBe(false);
  });

  it('takes the key from the environment, and writes no file', async () => {
    const config = { ...paths(), encryptionKey: Buffer.alloc(32, 3).toString('base64') };

    const { store, encryption, created } = await openDatabase(config);
    store.close();

    expect(encryption).toEqual({ source: 'environment', key: config.encryptionKey });
    expect(created).toBe(false);
    expect(existsSync(config.keyFile)).toBe(false);
  });

  it('locks nothing for a database kept only in memory', async () => {
    const { store, encryption } = await openDatabase({ database: ':memory:' });
    store.close();
    expect(encryption).toBeUndefined();
  });
});
