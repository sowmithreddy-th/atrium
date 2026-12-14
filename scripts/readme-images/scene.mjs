// Builds Ravi's people (his dad and two friends) in a real Atrium, in memory, and returns the pages
// and answers the README pictures are made from. Nothing is staged: the facts go through the real
// privacy filter, the member pages are the server's own HTML, and Ravi's lookups are real MCP calls.
//
// With OPENAI_API_KEY set, the filter and the replies run on OpenAI's gpt-5.4-mini, the model a
// real Atrium uses (a few cents). Without it they run on a local Ollama model, which costs nothing
// (gemma4:e4b). ATRIUM_DEMO_MODEL picks another model. The replies stand in for each person's own
// assistant, so with a key they are written by gpt-5.4 (ATRIUM_DEMO_ANSWER_MODEL to change it). The verdicts are kept in verdicts.json and
// the replies in answer.json beside this file: a rebuild reads them back and asks the model only
// about what it has not seen. Delete them to have everything decided again.
//
// Needs `pnpm build` first.

import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { createAtrium } from '../../packages/core/dist/index.js';
import { createFilter } from '../../packages/filter/dist/index.js';
import { openAIModel } from '../../packages/filter/dist/providers/openai.js';
import { createApp } from '../../packages/server/dist/app.js';
import { SqliteStore } from '../../packages/store-sqlite/dist/index.js';

const OPENAI = Boolean(process.env.OPENAI_API_KEY);
const MODEL = process.env.ATRIUM_DEMO_MODEL ?? (OPENAI ? 'gpt-5.4-mini' : 'gemma4:e4b');
const OLLAMA = process.env.OLLAMA_URL ?? 'http://localhost:11434/v1';
const MODEL_NAME = `${OPENAI ? 'openai' : 'ollama'}:${MODEL}`;
/** The replies stand in for the person's own assistant, so with a key they use a full-size model. */
const ANSWER_MODEL = process.env.ATRIUM_DEMO_ANSWER_MODEL ?? (OPENAI ? 'gpt-5.4' : MODEL);

/** The client the filter and the replies use: OpenAI with a key, else the local Ollama. */
function modelClient() {
  const require = createRequire(new URL('../../packages/server/package.json', import.meta.url));
  const { default: OpenAI } = require('openai');
  return OPENAI
    ? new OpenAI({ apiKey: process.env.OPENAI_API_KEY, timeout: PATIENCE })
    : new OpenAI({ apiKey: 'none', baseURL: OLLAMA, timeout: PATIENCE });
}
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
      `${JSON.stringify({ model: MODEL_NAME, verdicts: sorted }, null, 2)}
`,
    );
  }
}

function realFilter() {
  const client = modelClient();
  return createFilter({
    model: openAIModel({ client, model: MODEL }),
    cache: new FileVerdictCache(),
    timeoutMs: PATIENCE,
  });
}
const BASE = 'https://atrium.example.com';

/**
 * Everyone on Atrium by their own name and username. Ravi calls Arun "Dad"; his assistant knows who
 * that is, as a real assistant remembers the people in its user's life.
 * What each person tells their own assistant. The placements are the filter's, not ours.
 */
export const PEOPLE = {
  arun: {
    name: 'Arun',
    via: 'Claude',
    facts: [
      'Prefers quiet restaurants where he can hear everyone',
      'Is recovering from knee surgery',
      'My bank PIN is 4821',
    ],
  },
  sam: {
    name: 'Sam',
    via: 'ChatGPT',
    facts: [
      "Can't handle spicy food",
      'Only stuck with running once I moved it to before work',
      'Is paying off a loan',
    ],
  },
  lena: {
    name: 'Lena',
    via: 'Muse',
    facts: [
      'Is vegan',
      'Goes to a yoga class every Thursday with a friend, the only exercise I have kept up',
    ],
  },
  ravi: { name: 'Ravi', via: 'Gemini', facts: [] },
};

/** The people whose facts the demo shows being sorted. */
export const SHARERS = ['arun', 'sam', 'lena'];

/** What Ravi asks his assistant, and whom it asks Atrium about. */
export const CHATS = [
  {
    label: 'An everyday choice',
    question:
      'Dinner on Saturday with Dad, Sam and Lena: the Thai place, the steakhouse or the Italian one?',
    people: ['arun', 'sam', 'lena'],
  },
  {
    label: 'Advice from people who have been there',
    question: 'I keep failing to fit exercise into my week. What worked for Sam and Lena?',
    people: ['sam', 'lena'],
  },
];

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
  const saved = existsSync(ANSWER) ? (JSON.parse(readFileSync(ANSWER, 'utf8')).answers ?? []) : [];
  const known = saved.find((entry) => entry.input === input);
  if (known) return { input, answer: known.answer };
  const client = modelClient();
  const completion = await client.chat.completions.create({
    model: ANSWER_MODEL,
    messages: [
      {
        role: 'system',
        content:
          'You help the user with the people in their life. What you remember about the user: ' +
          'their dad is Arun (@arun) and Sam and Lena are friends. You looked up what each person shared, ' +
          'and the results are below with the rules for answering from them. Answer in at most three ' +
          'short sentences of plain prose, with no lists, headings or markdown. When the user asks you ' +
          'to choose between options, choose one.',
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
  return { input, answer };
}

/** Keeps the answers this run used, in the order asked, so a rebuild asks no model. */
function saveAnswers(entries) {
  writeFileSync(
    ANSWER,
    `${JSON.stringify({ model: `${OPENAI ? 'openai' : 'ollama'}:${ANSWER_MODEL}`, answers: entries }, null, 2)}
`,
  );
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
  for (const [handle, person] of Object.entries(PEOPLE)) {
    const member = await atrium.addMember({ handle, displayName: person.name });
    // A key made for the program each person uses, as their page would make it.
    const key = await atrium.issueToken(member.id, { label: person.via });
    const browser = new Browser(app);
    await browser.post('/account/sign-in', { key });
    people[handle] = { ...person, id: member.id, key, browser };
  }

  // Each person tells their own assistant, which saves through Atrium's connector.
  const placed = {};
  for (const handle of SHARERS) {
    placed[handle] = (
      await mcp(app, people[handle].key, 'save_memories', { statements: people[handle].facts })
    ).results;
  }

  // Ravi asks to read each of them; they approve him from their pages.
  for (const handle of SHARERS) {
    await people.ravi.browser.submit('/account/people/request', { person: handle });
    await people[handle].browser.submit(
      `/account/people/${encodeURIComponent(people.ravi.id)}/approve`,
    );
  }

  const memories = {};
  for (const handle of Object.keys(people))
    memories[handle] = await atrium.listMemories(people[handle].id);

  // For each question, Ravi's assistant looks everyone in it up in one call, then answers.
  const chats = [];
  const answersUsed = [];
  for (const chat of CHATS) {
    const asked = await mcp(app, people.ravi.key, 'ask_about_people', {
      people: chat.people,
      question: chat.question,
    });
    const answers = {};
    for (const answer of asked.people)
      answers[answer.person] = { ...answer, shared: answer.shared ?? [] };
    const written = await writeAnswer(chat.question, Object.values(answers));
    answersUsed.push(written);
    chats.push({
      ...chat,
      answer: written.answer,
      names: chat.people.map((handle) => people[handle].name),
      read: chat.people.flatMap((handle) =>
        answers[handle].shared.map((text) => ({ text, name: people[handle].name })),
      ),
      keptCount: chat.people.reduce(
        (n, handle) => n + memories[handle].filter((m) => m.placement === 'private').length,
        0,
      ),
    });
  }
  saveAnswers(answersUsed);

  return {
    sharers: SHARERS,
    chats,
    memories,
    placed,
    pages: {
      arun: await people.arun.browser.page(),
    },
    people,
    app,
    atrium,
    store,
    model: MODEL,
  };
}
