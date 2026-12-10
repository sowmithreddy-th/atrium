/**
 * A Claude assistant that knows your people, but only what they chose to share.
 *
 * Claude gets two tools backed by Atrium: who you may read, and what one of them shared. Ask it for
 * a gift idea and it looks up the person before answering, instead of guessing.
 *
 *   ATRIUM_BASE_URL=... ATRIUM_TOKEN=atr_... ANTHROPIC_API_KEY=... pnpm start "What should I get Mom?"
 */
import Anthropic from '@anthropic-ai/sdk';
import { betaZodTool } from '@anthropic-ai/sdk/helpers/beta/zod';
import { AtriumApiError, AtriumClient } from '@atrium-ai/client';
import { z } from 'zod';

const atrium = new AtriumClient({
  baseUrl: process.env.ATRIUM_BASE_URL ?? 'http://127.0.0.1:8080',
  token: process.env.ATRIUM_TOKEN ?? '',
});
const question = process.argv.slice(2).join(' ') || 'What should I get Mom for her birthday?';

const listPeople = betaZodTool({
  name: 'list_people',
  description:
    'Lists the people whose shared memories the user may read, by address. Use it to find who a ' +
    'name like "Mom" refers to.',
  inputSchema: z.object({}),
  run: async () => {
    const { reading } = await atrium.access.overview();
    return JSON.stringify(reading.map((access) => access.owner));
  },
});

const askAboutPerson = betaZodTool({
  name: 'ask_about_person',
  description:
    'Returns what a person chose to share about themselves, best match to the question first. ' +
    'Use it before suggesting anything for that person. It returns nothing they kept private.',
  inputSchema: z.object({
    person: z.string().describe('Their handle or address, such as mom or mom@family.example'),
    question: z.string().describe('What you want to know, such as "birthday gift ideas"'),
  }),
  run: async ({ person, question }) => {
    try {
      const answer = await atrium.ask(person, { question, limit: 10 });
      return JSON.stringify({
        person: answer.about.displayName,
        shared: answer.memories.map((memory) => memory.text),
        how_to_answer: answer.guidance,
      });
    } catch (error) {
      if (error instanceof AtriumApiError && error.code === 'not_available') {
        return `${person} cannot be asked: they do not let the user read them, or are not a member.`;
      }
      throw error;
    }
  },
});

const client = new Anthropic();
const reply = await client.beta.messages.toolRunner({
  model: 'claude-opus-5-5',
  max_tokens: 16000,
  thinking: { type: 'adaptive' },
  system:
    'You help the user with the people in their life. Before suggesting anything for a person, ' +
    'look up what they shared, and answer by the rules that come back with it: say which shared ' +
    'fact each suggestion comes from, and mark anything beyond them as a guess with its reason.',
  tools: [listPeople, askAboutPerson],
  messages: [{ role: 'user', content: question }],
});

for (const block of reply.content) {
  if (block.type === 'text') {
    console.log(block.text);
  }
}
