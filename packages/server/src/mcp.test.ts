import { readFileSync } from 'node:fs';
import { answeringRules, createClonaarMemory, type Placer } from '@clonaar/core';
import { SqliteStore } from '@clonaar/store-sqlite';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StreamableHTTPClientTransport } from '@modelcontextprotocol/sdk/client/streamableHttp.js';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { createApp } from './app.js';

const ADMIN = 'a'.repeat(40);

const placer: Placer = {
  async placeMany(statements) {
    return statements.map((text) => {
      if (text.includes('PIN')) {
        return { placement: 'never_store', reasons: [{ kind: 'never_store' }] };
      }
      if (text.includes('secret')) {
        return { placement: 'private', reasons: [{ kind: 'kept_private' }] };
      }
      return { placement: 'shared', reasons: [] };
    });
  },
};

let store: SqliteStore;
let app: ReturnType<typeof createApp>;
let clonaar: ReturnType<typeof createClonaarMemory>;

beforeEach(async () => {
  store = await SqliteStore.open(':memory:');
  clonaar = createClonaarMemory({ store, placer, serverName: 'home.example' });
  app = createApp({ clonaar, adminToken: ADMIN, version: '1.2.3' });
});

afterEach(() => {
  store.close();
  // Each test that judges relevance sets its own judge.
  delete placer.selectRelevant;
});

async function admin(method: string, path: string, body?: unknown) {
  const response = await app.request(path, {
    method,
    headers: { authorization: `Bearer ${ADMIN}`, 'content-type': 'application/json' },
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
  });
  return (await response.json()) as Record<string, string>;
}

async function member(handle: string): Promise<string> {
  await admin('POST', '/v1/admin/members', { handle, displayName: handle.toUpperCase() });
  return (await admin('POST', `/v1/admin/members/${handle}/tokens`)).token as string;
}

/** An MCP client that talks to the app in memory, as a real assistant would over HTTP. */
async function connect(token: string): Promise<Client> {
  const client = new Client({ name: 'test', version: '0.0.0' });
  const transport = new StreamableHTTPClientTransport(new URL('http://clonaar.test/mcp'), {
    fetch: (input, init) => app.request(String(input), init),
    requestInit: { headers: { authorization: `Bearer ${token}` } },
  });
  await client.connect(transport);
  return client;
}

async function call(client: Client, name: string, args: Record<string, unknown> = {}) {
  const result = await client.callTool({ name, arguments: args });
  return {
    isError: result.isError === true,
    data: result.structuredContent,
    content: result.content,
  };
}

describe('MCP connector', () => {
  it('refuses a missing or unknown token before MCP runs', async () => {
    const response = await app.request('/mcp', { method: 'POST' });

    expect(response.status).toBe(401);
    expect(response.headers.get('www-authenticate')).toContain('Bearer');
    await expect(connect('cmk_nope')).rejects.toThrow();
  });

  it('introduces itself and lists its tools', async () => {
    const client = await connect(await member('mom'));

    expect(client.getServerVersion()).toMatchObject({ name: 'clonaar-memory', version: '1.2.3' });
    expect(client.getInstructions()).toContain('ask_about_people');
    expect(client.getInstructions()).toContain('recall_my_memories');
    const { tools } = await client.listTools();
    expect(tools.map((tool) => tool.name).sort()).toEqual([
      'ask_about_people',
      'list_my_memories',
      'list_people',
      'recall_my_memories',
      'save_memories',
    ]);
    expect(tools.find((tool) => tool.name === 'ask_about_people')?.annotations).toMatchObject({
      readOnlyHint: true,
    });
  });

  it('saves memories and reports what was refused', async () => {
    const client = await connect(await member('mom'));

    const saved = await call(client, 'save_memories', {
      statements: ['Loves gardening', 'Has a secret plan', 'Bank PIN is 4821'],
    });

    expect(saved.isError).toBe(false);
    expect(saved.data).toEqual({
      results: [
        { statement: 'Loves gardening', saved: true, placement: 'shared' },
        { statement: 'Has a secret plan', saved: true, placement: 'private' },
        { statement: 'Bank PIN is 4821', saved: false, reason: 'must not be stored' },
      ],
    });
    const listed = await call(client, 'list_my_memories', { placement: 'private' });
    expect(listed.data).toMatchObject({ memories: [{ text: 'Has a secret plan' }] });
  });

  it('recalls only the caller memories, private ones included, for their request', async () => {
    const mom = await connect(await member('mom'));
    await call(mom, 'save_memories', { statements: ['Loves gardening', 'Has a secret plan'] });

    const recalled = await call(mom, 'recall_my_memories', { question: 'help me plan' });

    expect(recalled.isError).toBe(false);
    expect(recalled.data).toEqual({
      memories: [
        { text: 'Has a secret plan', placement: 'private' },
        { text: 'Loves gardening', placement: 'shared' },
      ],
    });
    const ravi = await connect(await member('ravi'));
    expect((await call(ravi, 'recall_my_memories', { question: 'secret plan' })).data).toEqual({
      memories: [],
    });
  });

  it('records which program saved each memory', async () => {
    const plainKey = await member('mom');
    const MOM = 'mom@home.example' as never;
    const claudeCode = await clonaar.issueToken(MOM, { label: 'Claude Code' });

    await call(await connect(claudeCode), 'save_memories', { statements: ['Loves jazz'] });
    await call(await connect(plainKey), 'save_memories', { statements: ['Plays chess'] });
    await app.request('/v1/memories', {
      method: 'POST',
      headers: { authorization: `Bearer ${plainKey}`, 'content-type': 'application/json' },
      body: JSON.stringify({ statements: ['Grows tomatoes'] }),
    });

    const byText = Object.fromEntries(
      (await store.listMemories(MOM)).map((memory) => [memory.text, memory.savedVia]),
    );
    expect(byText).toEqual({
      'Loves jazz': { kind: 'assistant', name: 'Claude Code' },
      'Plays chess': { kind: 'assistant', name: 'An access key' },
      'Grows tomatoes': { kind: 'api' },
    });
  });

  it('is quoted word for word in the README, so developers read what assistants read', async () => {
    const client = await connect(await member('mom'));
    const { tools } = await client.listTools();
    const words = (text: string) => text.replace(/^> ?/gm, '').replace(/\s+/g, ' ').trim();
    const readme = words(readFileSync(new URL('../../../README.md', import.meta.url), 'utf8'));
    for (const text of [
      client.getInstructions() ?? '',
      answeringRules('Arun'),
      ...tools.map((tool) => tool.description ?? ''),
    ]) {
      expect(readme).toContain(words(text));
    }
  });

  it('describes the tools without ordering the assistant to act unasked', async () => {
    const client = await connect(await member('mom'));
    const { tools } = await client.listTools();
    const save = tools.find((tool) => tool.name === 'save_memories');
    expect(save?.description).toMatch(/^Remember lasting facts about the user/);
    expect(save?.description).toContain('including while asking about something else');
    // ChatGPT flags a connector whose text pushes it to save and report on its own.
    for (const text of [save?.description ?? '', client.getInstructions() ?? '']) {
      expect(text).not.toMatch(/tell the user|without being asked|same turn/i);
    }
  });

  it('asks about a person and returns only what they shared, and nothing once they stop', async () => {
    const momToken = await member('mom');
    const raviToken = await member('ravi');
    const mom = await connect(momToken);
    await call(mom, 'save_memories', {
      statements: ['Is getting back into gardening', 'Has a secret plan to retire'],
    });
    const ravi = await connect(raviToken);

    await app.request('/v1/sharing/stopped/ravi', {
      method: 'PUT',
      headers: { authorization: `Bearer ${momToken}` },
    });
    const stopped = await call(ravi, 'ask_about_people', { people: ['mom'], question: 'gift' });
    expect(stopped.data).toEqual({ people: [{ person: 'mom', available: false }] });
    // Nothing says why: not that she stopped sharing, and no request to make.
    expect(JSON.stringify(stopped.content)).not.toMatch(/stopp|approve|request/i);
    await app.request('/v1/sharing/stopped/ravi', {
      method: 'DELETE',
      headers: { authorization: `Bearer ${momToken}` },
    });

    expect((await call(ravi, 'list_people')).data).toEqual({
      people: [{ id: 'mom@home.example', name: 'MOM' }],
    });
    const answer = await call(ravi, 'ask_about_people', { people: ['mom'], question: 'gift' });
    expect(answer.data).toEqual({
      people: [
        {
          person: 'mom',
          id: 'mom@home.example',
          name: 'MOM',
          shared: ['Is getting back into gardening'],
          how_to_answer: answeringRules('MOM'),
        },
      ],
    });
  });

  it('asks about several people in one call, each on their own', async () => {
    const momToken = await member('mom');
    const dadToken = await member('dad');
    const raviToken = await member('ravi');
    await clonaar.withhold('dad@home.example', 'ravi');
    await call(await connect(momToken), 'save_memories', { statements: ['Loves gardening'] });
    await call(await connect(dadToken), 'save_memories', { statements: ['Collects old maps'] });
    const ravi = await connect(raviToken);

    const answer = await call(ravi, 'ask_about_people', {
      people: ['mom', 'dad', 'ghost', 'MOM'],
      question: 'a present',
    });

    // Dad stopped sharing with Ravi, and ghost is no one: both read the same, and Mom once.
    expect(answer.data).toEqual({
      people: [
        {
          person: 'mom',
          id: 'mom@home.example',
          name: 'MOM',
          shared: ['Loves gardening'],
          how_to_answer: answeringRules('MOM'),
        },
        { person: 'dad', available: false },
        { person: 'ghost', available: false },
      ],
    });
    const tooMany = await call(ravi, 'ask_about_people', {
      people: ['a', 'b', 'c', 'd', 'e', 'f', 'g'],
      question: 'a present',
    });
    expect(tooMany.isError).toBe(true);
  });

  it('sends only the facts the model says bear on the question, and nothing if it cannot check', async () => {
    const momToken = await member('mom');
    const raviToken = await member('ravi');
    await call(await connect(momToken), 'save_memories', {
      statements: ['Loves gardening', 'Works as a nurse', 'Hates loud restaurants', 'Has a cat'],
    });
    const ravi = await connect(raviToken);
    const seen: { question: string; facts: readonly string[]; max: number }[] = [];
    placer.selectRelevant = async (question, facts, max) => {
      seen.push({ question, facts, max });
      return [facts.indexOf('Loves gardening'), facts.indexOf('Has a cat')];
    };

    const answer = await call(ravi, 'ask_about_people', {
      people: ['mom'],
      question: 'birthday present',
    });

    expect(seen).toEqual([
      { question: 'birthday present', facts: expect.arrayContaining(['Works as a nurse']), max: 5 },
    ]);
    expect((answer.data as { people: { shared: string[] }[] }).people[0]?.shared).toEqual([
      'Loves gardening',
      'Has a cat',
    ]);

    placer.selectRelevant = async () => undefined;
    const failed = await call(ravi, 'ask_about_people', {
      people: ['mom'],
      question: 'birthday present',
    });
    expect(failed.data).toEqual({
      people: [
        {
          person: 'mom',
          id: 'mom@home.example',
          name: 'MOM',
          could_not_check:
            'Clonaar Memory could not check what MOM shared just now. Say so; it does not mean they shared nothing.',
        },
      ],
    });
    expect(JSON.stringify(failed)).not.toContain('nurse');
  });

  it('rejects arguments outside the schema', async () => {
    const client = await connect(await member('mom'));

    const result = await call(client, 'save_memories', { statements: [] });

    expect(result.isError).toBe(true);
  });
});
