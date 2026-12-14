/**
 * A Claude assistant that knows your people, but only what they chose to share.
 *
 * Claude gets two tools backed by Clonaar Memory: who you may read, and what one of them shared. Ask it for
 * a gift idea and it looks up the person before answering, instead of guessing.
 *
 *   CLONAAR_BASE_URL=... CLONAAR_TOKEN=atr_... ANTHROPIC_API_KEY=... pnpm start "What should I get Mom?"
 */
import Anthropic from '@anthropic-ai/sdk';
import { betaZodTool } from '@anthropic-ai/sdk/helpers/beta/zod';
import { ClonaarMemoryApiError, ClonaarMemoryClient } from '@clonaar/client';
import { z } from 'zod';

const clonaar = new ClonaarMemoryClient({
  baseUrl: process.env.CLONAAR_BASE_URL ?? 'http://127.0.0.1:8080',
  token: process.env.CLONAAR_TOKEN ?? '',
});
const question = process.argv.slice(2).join(' ') || 'What should I get Mom for her birthday?';

const listPeople = betaZodTool({
  name: 'list_people',
  description:
    'Lists the people whose shared memories the user may read, by address. Use it to find who a ' +
    'name like "Mom" refers to.',
  inputSchema: z.object({}),
  run: async () => {
    const { reading } = await clonaar.access.overview();
    return JSON.stringify(reading.map((access) => access.owner));
  },
});

const askAboutPerson = betaZodTool({
  name: 'ask_about_person',
  description:
    'Returns what a person chose to share about themselves that bears on the question. ' +
    'Use it before suggesting anything for that person. It returns nothing they kept private.',
  inputSchema: z.object({
    person: z.string().describe('Their handle or address, such as mom or mom@family.example'),
    question: z.string().describe('What you want to know, such as "birthday gift ideas"'),
  }),
  run: async ({ person, question }) => {
    try {
      const answer = await clonaar.ask(person, { question });
      return JSON.stringify({
        person: answer.about.displayName,
        shared: answer.memories.map((memory) => memory.text),
        how_to_answer: answer.guidance,
      });
    } catch (error) {
      if (error instanceof ClonaarMemoryApiError && error.code === 'not_available') {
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
