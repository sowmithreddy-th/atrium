/**
 * Atrium in a few lines. Two people join a family server; Mom saves a few facts about herself;
 * Ravi asks to read what she shares, she approves, and he asks for gift ideas.
 *
 * Start a server first (see README.md), then:
 *   ATRIUM_BASE_URL=http://127.0.0.1:8080 ATRIUM_ADMIN_TOKEN=... pnpm start
 */
import { AtriumAdmin, AtriumApiError, AtriumClient } from '@atrium-ai/client';

const baseUrl = process.env.ATRIUM_BASE_URL ?? 'http://127.0.0.1:8080';
const adminToken = process.env.ATRIUM_ADMIN_TOKEN ?? '';

// 1. The administrator adds the two members and gives each a key.
const admin = new AtriumAdmin({ baseUrl, token: adminToken });
const existing = new Set((await admin.listMembers()).map((member) => member.id.split('@')[0]));
for (const [handle, displayName] of [
  ['mom', 'Mom'],
  ['ravi', 'Ravi'],
] as const) {
  if (!existing.has(handle)) {
    await admin.addMember({ handle, displayName });
  }
}
const mom = new AtriumClient({ baseUrl, token: await admin.issueToken('mom') });
const ravi = new AtriumClient({ baseUrl, token: await admin.issueToken('ravi') });

// 2. Mom saves facts about herself. Atrium places each one: shared, private, or never stored.
const results = await mom.memories.save([
  'Is getting back into gardening and wants to grow tomatoes this summer',
  'Loves Agatha Christie novels',
  'Has a doctor appointment about her blood pressure next week',
  'Her bank PIN is 4821',
]);
console.log('Mom saved:');
for (const result of results) {
  console.log(
    result.status === 'stored'
      ? `  ${result.memory.placement.padEnd(8)} ${result.memory.text}`
      : `  refused  (never stored: ${result.reasons.map((reason) => reason.kind).join(', ')})`,
  );
}

// 3. Ravi cannot read anything of Mom's until she approves him.
try {
  await ravi.ask('mom');
} catch (error) {
  if (error instanceof AtriumApiError && error.code === 'not_available') {
    console.log('\nBefore approval, Ravi gets nothing: not_available.');
  } else {
    throw error;
  }
}
await ravi.access.request('mom');
await mom.access.approve('ravi');

// 4. Now Ravi asks. He gets only what Mom's filter, or Mom herself, chose to share.
const answer = await ravi.ask('mom', { question: 'birthday gift ideas' });
console.log(`\nRavi asks about ${answer.about.displayName} for birthday gift ideas:`);
for (const memory of answer.memories) {
  console.log(`  ${memory.text}`);
}
if (answer.memories.length === 0) {
  console.log('  (nothing shared yet)');
}

// 5. Mom can see who read what she shares.
const [read] = await mom.auditLog({ limit: 1 });
if (read) {
  console.log(`\nMom's audit log: ${read.reader} read ${read.memoryIds.length} memories.`);
}
