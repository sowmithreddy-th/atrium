import { describe, expect, it } from 'vitest';
import { InMemoryStore } from './__tests__/memory-store.js';
import { createClonaarMemory, type Placer } from './clonaar-memory.js';
import { ClonaarMemoryError } from './errors.js';
import type { PersonId } from './person-id.js';
import { MEMORIES_FILE_LIMIT, memoriesFile, memoriesText, readMemoriesFile } from './portable.js';

/** Places statements containing "secret" as private and "PIN" as never_store; shares the rest. */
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

const MOM = 'mom@home.example' as PersonId;
const NOW = Date.parse('2026-12-01T00:00:00Z');

async function setup(serverName = 'home.example') {
  const store = new InMemoryStore();
  const clonaar = createClonaarMemory({ store, placer, serverName, now: () => new Date(NOW) });
  const mom = await clonaar.addMember({ handle: 'mom', displayName: 'Mom' });
  return { clonaar, mom };
}

function message(run: () => unknown): string {
  try {
    run();
  } catch (error) {
    expect(error).toBeInstanceOf(ClonaarMemoryError);
    return (error as ClonaarMemoryError).message;
  }
  throw new Error('It was read.');
}

describe('the memories file', () => {
  it('moves every memory to another server, with its placement and when it was saved', async () => {
    const home = await setup();
    await home.clonaar.remember(MOM, ['Loves gardening', 'Has a secret recipe'], {
      kind: 'assistant',
      name: 'Claude',
    });
    const [gardening] = await home.clonaar.listMemories(MOM, { placement: 'shared' });
    if (!gardening) throw new Error('Not saved.');
    await home.clonaar.setPlacement(MOM, gardening.id, 'private');
    const file = JSON.parse(
      JSON.stringify(memoriesFile(home.mom, await home.clonaar.listMemories(MOM), new Date(NOW))),
    );

    const away = await setup('away.example');
    const summary = await away.clonaar.importMemories('mom@away.example' as PersonId, file);

    expect(summary).toEqual({ shared: 0, private: 2, refused: 0, alreadyThere: 0 });
    const moved = await away.clonaar.listMemories('mom@away.example' as PersonId);
    expect(moved.map((memory) => [memory.text, memory.placement, memory.placedBy]).sort()).toEqual([
      ['Has a secret recipe', 'private', 'filter'],
      ['Loves gardening', 'private', 'owner'],
    ]);
    expect(moved.every((memory) => memory.createdAt.getTime() === NOW)).toBe(true);
    expect(moved[0]?.savedVia).toEqual({ kind: 'assistant', name: 'Claude' });
  });

  it('checks every memory again, and never shares one the file kept private', async () => {
    const { clonaar } = await setup();
    const memory = (text: string, placement: string, placedBy = 'filter') => ({
      text,
      placement,
      placedBy,
      savedVia: null,
      savedAt: '2025-01-01T00:00:00Z',
    });

    const summary = await clonaar.importMemories(MOM, {
      format: 'clonaar-memories',
      version: 2,
      memories: [
        memory('Plays chess', 'private'),
        memory('My bank PIN is 1234', 'shared', 'owner'),
        memory('Has a secret hobby', 'shared'),
        memory('Has a secret garden', 'shared', 'owner'),
        memory('Likes tea', 'shared'),
      ],
    });

    expect(summary).toEqual({ shared: 2, private: 2, refused: 1, alreadyThere: 0 });
    const kept = await clonaar.listMemories(MOM);
    expect(
      Object.fromEntries(kept.map((m) => [m.text, `${m.placement} by ${m.placedBy}`])),
    ).toEqual({
      'Plays chess': 'private by owner',
      'Has a secret hobby': 'private by filter',
      'Has a secret garden': 'shared by owner',
      'Likes tea': 'shared by filter',
    });
    expect(kept.find((m) => m.text === 'Likes tea')?.createdAt.toISOString()).toBe(
      '2025-01-01T00:00:00.000Z',
    );
  });

  it('adds nothing twice, from the same file or from what is already kept', async () => {
    const { clonaar, mom } = await setup();
    await clonaar.remember(MOM, ['Loves gardening']);
    const file = memoriesFile(mom, await clonaar.listMemories(MOM), new Date(NOW));
    const twice = { ...file, memories: [...file.memories, ...file.memories] };

    expect(await clonaar.importMemories(MOM, twice)).toEqual({
      shared: 0,
      private: 0,
      refused: 0,
      alreadyThere: 2,
    });
    expect(await clonaar.listMemories(MOM)).toHaveLength(1);
  });

  it('reads the first version of the file, saved while Clonaar Memory was called Atrium', () => {
    expect(
      readMemoriesFile({
        format: 'atrium-memories',
        version: 1,
        exportedAt: '2026-11-01T00:00:00Z',
        member: { id: 'mom@home.example', name: 'Mom' },
        memories: [
          {
            text: 'Loves gardening',
            placement: 'shared',
            placedBy: 'filter',
            savedVia: { kind: 'page' },
            savedAt: '2026-10-01T00:00:00.000Z',
          },
        ],
      }),
    ).toEqual([
      {
        text: 'Loves gardening',
        placement: 'shared',
        placedBy: 'filter',
        savedVia: { kind: 'page' },
        savedAt: new Date('2026-10-01T00:00:00.000Z'),
      },
    ]);
  });

  it('refuses what is not a whole memories file, saying why', () => {
    expect(message(() => readMemoriesFile([]))).toBe(
      'This is not a memories file from Clonaar Memory.',
    );
    expect(message(() => readMemoriesFile({ format: 'clonaar-memories', version: 3 }))).toContain(
      'newer Clonaar Memory',
    );
    expect(
      message(() =>
        readMemoriesFile({
          format: 'clonaar-memories',
          version: 2,
          memories: [
            { text: 'A', placement: 'shared' },
            { text: ' ', placement: 'shared' },
          ],
        }),
      ),
    ).toBe('Memory 2 in this file has no text.');
    expect(
      message(() =>
        readMemoriesFile({
          format: 'clonaar-memories',
          version: 2,
          memories: [{ text: 'A', placement: 'everyone' }],
        }),
      ),
    ).toBe('Memory 1 in this file is neither shared nor private.');
    expect(
      message(() =>
        readMemoriesFile({
          format: 'clonaar-memories',
          version: 2,
          memories: Array.from({ length: MEMORIES_FILE_LIMIT + 1 }, () => ({})),
        }),
      ),
    ).toContain('more than');
  });

  it('keeps a memory saved in the future from claiming that date', async () => {
    const { clonaar } = await setup();
    await clonaar.importMemories(MOM, {
      format: 'clonaar-memories',
      version: 2,
      memories: [{ text: 'Likes tea', placement: 'shared', savedAt: '2099-01-01T00:00:00Z' }],
    });
    expect((await clonaar.listMemories(MOM))[0]?.createdAt.getTime()).toBe(NOW);
  });

  it('writes plain text, one memory per line, private ones apart', async () => {
    const { clonaar, mom } = await setup();
    await clonaar.remember(MOM, ['Loves\ngardening', 'Has a secret recipe']);

    expect(memoriesText(mom, await clonaar.listMemories(MOM), new Date(NOW))).toBe(
      `What Mom keeps about themselves, 2026-12-01

Shared with the people who may read them:
- Loves gardening

Private:
- Has a secret recipe
`,
    );
  });
});
