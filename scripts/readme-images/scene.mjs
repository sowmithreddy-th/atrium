// Builds the family from the website's weekend story in a real Atrium, in memory, and returns the
// pages and answers the README pictures are made from. Nothing is staged: the facts go through
// the real privacy filter, the member pages are the server's own HTML, and Ravi's lookup is a real
// MCP call.
//
// The filter runs on a local Ollama model, so it costs nothing. Its verdicts are kept in
// verdicts.json beside this file: a rebuild reads them back and asks the model only about a fact
// it has not seen. Delete the file to have every fact judged again.
//
// Needs `pnpm build` first, and Ollama with the model in ATRIUM_DEMO_MODEL (default gemma4:e4b,
// the smallest local model that placed every fact here as a person would).

import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { createAtrium } from '../../packages/core/dist/index.js';
import { createFilter } from '../../packages/filter/dist/index.js';
import { openAIModel } from '../../packages/filter/dist/providers/openai.js';
import { createApp } from '../../packages/server/dist/app.js';
import { SqliteStore } from '../../packages/store-sqlite/dist/index.js';

const MODEL = process.env.ATRIUM_DEMO_MODEL ?? 'gemma4:e4b';
const OLLAMA = process.env.OLLAMA_URL ?? 'http://localhost:11434/v1';
const VERDICTS = new URL('./verdicts.json', import.meta.url);
const ANSWER = new URL('./answer.json', import.meta.url);
/** A local model on a laptop's processor can take minutes over one fact. */
const PATIENCE = 30 * 60_000;

/** The filter's verdict cache, kept in a file. */
class FileVerdictCache {
  constructor() {
    this.entries = existsSync(VERDICTS) ? JSON.parse(readFileSync(VERDICTS, 'utf8')).verdicts : {};
  }
  async get(key) {
    return this.entries[key];
  }
  async set(key, value) {
    this.entries[key] = value;
    const sorted = Object.fromEntries(
      Object.entries(this.entries).sort(([a], [b]) => a.localeCompare(b)),
    );
    writeFileSync(
      VERDICTS,
      `${JSON.stringify({ model: `ollama:${MODEL}`, verdicts: sorted }, null, 2)}
`,
    );
  }
}

function realFilter() {
  const require = createRequire(new URL('../../packages/server/package.json', import.meta.url));
  const { default: OpenAI } = require('openai');
  const client = new OpenAI({ apiKey: 'none', baseURL: OLLAMA, timeout: PATIENCE });
  return createFilter({
    model: openAIModel({ client, model: MODEL }),
    cache: new FileVerdictCache(),
    timeoutMs: PATIENCE,
  });
}
const BASE = 'https://atrium.example.com';

/** What each person tells their own assistant. The placements are the filter's, not ours. */
export const FAMILY = {
  mom: {
    name: 'Mom',
    via: 'Claude',
    facts: [
      'Prefers short, flat walks',
      'Loves Agatha Christie novels',
      'Is recovering from knee surgery',
      'My bank PIN is 4821',
    ],
  },
  dad: {
    name: 'Dad',
    via: 'ChatGPT',
    facts: ['Loves hiking and wants to see a waterfall', 'Is up before six every day'],
  },
  priya: {
    name: 'Priya',
    via: 'Gemini',
    facts: ['Is vegetarian', 'Is saving up and worried about money'],
  },
  ravi: { name: 'Ravi', via: 'Claude', facts: ['Is planning a family weekend in March'] },
};

export const QUESTION = 'Plan a weekend away for the family in March.';

/** A browser that keeps its cookie and sends forms as one sent from the page. */
class Browser {
  cookie = '';
  constructor(app) {
    this.app = app;
  }
  async send(path, init = {}) {
    const headers = new Headers(init.headers);
    if (this.cookie) headers.set('cookie', this.cookie);
    const response = await this.app.request(`${BASE}${path}`, { ...init, headers });
    const set = response.headers.get('set-cookie');
    if (set) this.cookie = set.split(';')[0];
    return response;
  }
  post(path, fields) {
    return this.send(path, {
      method: 'POST',
      headers: {
        'content-type': 'application/x-www-form-urlencoded',
        'sec-fetch-site': 'same-origin',
      },
      body: new URLSearchParams(fields).toString(),
    });
  }
  async page(path = '/account') {
    return (await this.send(path)).text();
  }
  async submit(path, fields = {}) {
    const form = /name="form" value="([^"]+)"/.exec(await this.page())?.[1] ?? '';
    return this.post(path, { form, ...fields });
  }
}

async function mcp(app, key, name, args) {
  const call = (body) =>
    app.request(`${BASE}/mcp`, {
      method: 'POST',
      headers: {
        authorization: `Bearer ${key}`,
        'content-type': 'application/json',
        accept: 'application/json, text/event-stream',
        'mcp-protocol-version': '2025-06-18',
      },
      body: JSON.stringify(body),
    });
  const response = await call({
    jsonrpc: '2.0',
    id: 1,
    method: 'tools/call',
    params: { name, arguments: args },
  });
  const data = await response.json();
  if (data.error) throw new Error(JSON.stringify(data.error));
  return data.result.structuredContent;
}

/**
 * Ravi's assistant's reply, written by the same local model from exactly what Atrium returned and
 * the rules it came with. Kept in answer.json; written again when what Atrium returned changes.
 */
async function writeAnswer(question, lookups) {
  const input = JSON.stringify({ question, lookups });
  if (existsSync(ANSWER)) {
    const saved = JSON.parse(readFileSync(ANSWER, 'utf8'));
    if (saved.input === input) return saved.answer;
  }
  const require = createRequire(new URL('../../packages/server/package.json', import.meta.url));
  const { default: OpenAI } = require('openai');
  const client = new OpenAI({ apiKey: 'none', baseURL: OLLAMA, timeout: PATIENCE });
  const completion = await client.chat.completions.create({
    model: MODEL,
    messages: [
      {
        role: 'system',
        content:
          'You help the user with the people in their life. You looked up what each person shared, ' +
          'and the results are below with the rules for answering from them. Answer in at most three ' +
          'short sentences of plain prose, with no lists, headings or markdown, and name whose fact ' +
          'each suggestion comes from.',
      },
      {
        role: 'user',
        content: `${question}

What Atrium returned:
${JSON.stringify(lookups, null, 2)}`,
      },
    ],
  });
  const answer = (completion.choices[0]?.message?.content ?? '').replace(/\s+/g, ' ').trim();
  writeFileSync(
    ANSWER,
    `${JSON.stringify({ model: `ollama:${MODEL}`, input, answer }, null, 2)}
`,
  );
  return answer;
}

export async function buildScene() {
  const store = await SqliteStore.open(':memory:');
  const placer = realFilter();
  // A fixed clock, a minute on at each reading, so the pictures come out the same every time.
  let minute = 0;
  const now = () => new Date(Date.UTC(2026, 11, 1, 9, minute++));
  const atrium = createAtrium({ store, placer, serverName: 'family.example', now });
  const app = createApp({ atrium, publicUrl: BASE });

  const people = {};
  for (const [handle, person] of Object.entries(FAMILY)) {
    const member = await atrium.addMember({ handle, displayName: person.name });
    // A key made for the program each person uses, as their page would make it.
    const key = await atrium.issueToken(member.id, { label: person.via });
    const browser = new Browser(app);
    await browser.post('/account/sign-in', { key });
    people[handle] = { ...person, id: member.id, key, browser };
  }

  // Each person tells their own assistant, which saves through Atrium's connector.
  const placed = {};
  for (const [handle, person] of Object.entries(people)) {
    placed[handle] = (
      await mcp(app, person.key, 'save_memories', { statements: person.facts })
    ).results;
  }

  // Ravi asks; Mom, Dad and Priya approve him from their pages.
  for (const handle of ['mom', 'dad', 'priya']) {
    await people.ravi.browser.submit('/account/people/request', { person: handle });
    await people[handle].browser.submit(
      `/account/people/${encodeURIComponent(people.ravi.id)}/approve`,
    );
  }

  // Ravi's assistant looks all of them up for his question, in one call.
  const asked = await mcp(app, people.ravi.key, 'ask_about_people', {
    people: ['mom', 'dad', 'priya'],
    question: QUESTION,
  });
  const answers = {};
  for (const answer of asked.people)
    answers[answer.person] = { ...answer, shared: answer.shared ?? [] };

  const lookups = Object.values(answers);
  const answer = await writeAnswer(QUESTION, lookups);
  const memories = {};
  for (const handle of Object.keys(people))
    memories[handle] = await atrium.listMemories(people[handle].id);
  const family = ['mom', 'dad', 'priya'];

  return {
    question: QUESTION,
    answer,
    memories,
    read: family.flatMap((handle) =>
      answers[handle].shared.map((text) => ({ text, name: people[handle].name })),
    ),
    keptCount: family.reduce(
      (n, handle) => n + memories[handle].filter((m) => m.placement === 'private').length,
      0,
    ),
    placed,
    answers,
    pages: {
      mom: await people.mom.browser.page(),
      ravi: await people.ravi.browser.page(),
    },
    people,
    app,
    atrium,
    store,
    model: MODEL,
  };
}
