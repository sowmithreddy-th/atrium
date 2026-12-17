/**
 * Clonaar Memory in a few lines. Two people join a family server; Mom saves a few facts about herself;
 * Ravi, on the same server, asks his assistant for gift ideas and reads only what she shared.
 *
 * Start a server first (see README.md), then:
 *   CLONAAR_BASE_URL=http://127.0.0.1:8080 CLONAAR_ADMIN_TOKEN=... pnpm start
 */
import { ClonaarMemoryAdmin, ClonaarMemoryClient } from '@clonaar/client';

const baseUrl = process.env.CLONAAR_BASE_URL ?? 'http://127.0.0.1:8080';
const adminToken = process.env.CLONAAR_ADMIN_TOKEN ?? '';

// 1. The administrator adds the two members and gives each a key.
const admin = new ClonaarMemoryAdmin({ baseUrl, token: adminToken });
const existing = new Set((await admin.listMembers()).map((member) => member.id.split('@')[0]));
for (const [handle, displayName] of [
  ['mom', 'Mom'],
  ['ravi', 'Ravi'],
] as const) {
  if (!existing.has(handle)) {
    await admin.addMember({ handle, displayName });
  }
}
// Saving waits for the server's model to place each fact: seconds on a hosted model, minutes on a
// small one on a laptop, so allow ten.
const timeoutMs = 10 * 60_000;
const mom = new ClonaarMemoryClient({ baseUrl, token: await admin.issueToken('mom'), timeoutMs });
const ravi = new ClonaarMemoryClient({ baseUrl, token: await admin.issueToken('ravi'), timeoutMs });

// 2. Mom saves facts about herself. Clonaar Memory places each one: shared, private, or never stored.
const results = await mom.memories.save([
  'Is getting back into gardening and wants to grow tomatoes this summer',
  'Loves Agatha Christie novels',
  'Has a doctor appointment about her blood pressure next week',
  'Her bank PIN is 4821',
]);
console.log('Mom saved:');
for (const result of results) {
  console.log(
    result.status === 'refused'
      ? `  refused  (never stored: ${result.reasons.map((reason) => reason.kind).join(', ')})`
      : `  ${result.memory.placement.padEnd(8)} ${result.memory.text}${result.status === 'already' ? ' (already saved)' : ''}`,
  );
}

// 3. Ravi is on the same server as Mom, so he can ask straight away. He gets only what Mom's
//    filter, or Mom herself, chose to share; her private facts are never returned.
const answer = await ravi.ask('mom', { question: 'birthday gift ideas' });
console.log(`\nRavi asks about ${answer.about.displayName} for birthday gift ideas:`);
for (const memory of answer.memories) {
  console.log(`  ${memory.text}`);
}
if (answer.memories.length === 0) {
  console.log('  (nothing shared yet)');
}
