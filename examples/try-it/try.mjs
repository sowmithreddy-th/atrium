// Clonaar Memory in one minute of reading: Mom saves four facts about herself, the filter places each
// one, and Ravi asks for birthday gift ideas and gets only what she shared.
//
// Needs Node.js 18 or later and nothing else: it talks to the HTTP API with fetch.
// Start the server first with `docker compose up -d` in this folder, then: node try.mjs

const base = process.env.CLONAAR_BASE_URL ?? 'http://127.0.0.1:8080';
const adminToken =
  process.env.CLONAAR_ADMIN_TOKEN ?? 'try-it-only-this-token-is-public-never-use-it-for-real';

async function call(method, path, token, body) {
  const response = await fetch(`${base}/v1${path}`, {
    method,
    headers: { authorization: `Bearer ${token}`, 'content-type': 'application/json' },
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
    // A small local model can take minutes to place a fact.
    signal: AbortSignal.timeout(20 * 60_000),
  });
  const text = await response.text();
  if (!response.ok) {
    throw new Error(`${method} ${path} answered ${response.status}: ${text}`);
  }
  return text ? JSON.parse(text) : undefined;
}

async function waitForServer() {
  process.stdout.write('Waiting for the server (the first start downloads the model)');
  for (let tries = 0; tries < 900; tries++) {
    try {
      if ((await fetch(`${base}/healthz`)).ok) {
        console.log(' ready.\n');
        return;
      }
    } catch {
      // Not up yet.
    }
    process.stdout.write('.');
    await new Promise((resolve) => setTimeout(resolve, 2_000));
  }
  throw new Error(`No server at ${base}. Start it with: docker compose up -d`);
}

await waitForServer();

// 1. The administrator adds two people and gives each a key.
const { members } = await call('GET', '/admin/members', adminToken);
const existing = new Set(members.map((member) => member.id.split('@')[0]));
for (const [handle, displayName] of [
  ['mom', 'Mom'],
  ['ravi', 'Ravi'],
]) {
  if (!existing.has(handle)) {
    await call('POST', '/admin/members', adminToken, { handle, displayName });
  }
}
const mom = (await call('POST', '/admin/members/mom/tokens', adminToken)).token;
const ravi = (await call('POST', '/admin/members/ravi/tokens', adminToken)).token;

// 2. Mom saves facts about herself, one at a time so you can watch. The filter places each one.
console.log('Mom saves four facts. The filter places each one:');
for (const statement of [
  'Is getting back into gardening and wants to grow tomatoes this summer',
  'Loves Agatha Christie novels',
  'Has a doctor appointment about her blood pressure next week',
  'Her bank PIN is 4821',
]) {
  const started = Date.now();
  const [result] = (await call('POST', '/memories', mom, { statements: [statement] })).results;
  const placement = result.status === 'refused' ? 'not kept' : result.memory.placement;
  const why = result.reasons ?? result.memory?.reasons ?? [];
  const note = [
    ...new Set(why.map((reason) => reason.note ?? reason.category ?? reason.kind)),
  ].join(', ');
  const seconds = Math.round((Date.now() - started) / 1000);
  console.log(`  ${placement.padEnd(9)} ${statement}${note ? `  (${note})` : ''}  [${seconds} s]`);
}

// 3. Ravi asks about Mom. He reads only what she shared; her private facts are never returned.
console.log('\nRavi asks about Mom: "birthday gift ideas"');
const answer = await call('POST', '/ask', ravi, { about: 'mom', question: 'birthday gift ideas' });
for (const memory of answer.memories) {
  console.log(`  ${memory.text}`);
}
if (answer.memories.length === 0) {
  console.log(
    answer.unchecked
      ? '  (the model could not check just then; try again)'
      : '  (nothing she shared bears on it)',
  );
}
console.log(
  '\nThe doctor appointment and the PIN never reach Ravi. Next: connect ChatGPT or Claude,',
  '\nhttps://sowmithreddy-th.github.io/clonaar-memory/guides/connect-an-assistant/',
);
