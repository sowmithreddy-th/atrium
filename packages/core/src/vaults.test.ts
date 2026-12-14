import { beforeEach, describe, expect, it } from 'vitest';
import { InMemoryStore } from './__tests__/memory-store.js';
import { type ClonaarMemory, createClonaarMemory } from './clonaar-memory.js';
import { challengeOf } from './connections.js';
import type { PersonId } from './person-id.js';
import { isMembersOwn } from './vault.js';

const MOM = 'mom@home.example' as PersonId;
const PRIYA = 'priya@home.example' as PersonId;
const PASSWORD = 'tomatoes in the garden';
const PRIVATE = 'Has a heart condition';
const SHARED = 'Grows tomatoes';
const VERIFIER = 'v'.repeat(43);

let store: InMemoryStore;
let clonaar: ClonaarMemory;

beforeEach(async () => {
  store = new InMemoryStore();
  clonaar = createClonaarMemory({
    store,
    // Anything about the heart is private, the rest shared.
    placer: {
      placeMany: async (texts) =>
        texts.map((text) => ({
          placement: /heart|therapist|ring/.test(text) ? 'private' : 'shared',
          reasons: [],
        })),
    },
    serverName: 'home.example',
  });
  await clonaar.addMember({ handle: 'priya', displayName: 'Priya', admin: true });
  await clonaar.addMember({ handle: 'mom', displayName: 'Mom' });
});

/** Mom joins with her invitation link; returns her opened key. */
async function momJoins() {
  const { token } = await clonaar.accounts.createLink(MOM, PRIYA);
  const { key } = await clonaar.accounts.useLink(token, PASSWORD);
  return key;
}

const texts = (memories: readonly { text: string; locked?: boolean | undefined }[]) =>
  memories.map((memory) => (memory.locked ? '(locked)' : memory.text)).sort();

/** What is stored for Mom, as anyone with the database sees it. */
const stored = () => [...store.memories.values()].filter((memory) => memory.owner === MOM);

describe('each member’s own lock', () => {
  it('keeps private memories unreadable to the server, and open to the member', async () => {
    const key = await momJoins();
    expect(key).toBeDefined();
    await clonaar.remember(MOM, [PRIVATE, SHARED], undefined, key);

    const raw = stored();
    expect(raw.find((memory) => memory.placement === 'private')?.text).not.toContain('heart');
    expect(raw.find((memory) => memory.placement === 'shared')?.text).toBe(SHARED);

    expect(texts(await clonaar.listMemories(MOM, {}, key))).toEqual([SHARED, PRIVATE].sort());
    // Without her key, as an administrator's own tools would read it: locked.
    expect(texts(await clonaar.listMemories(MOM))).toEqual(['(locked)', SHARED]);
    expect(texts(await clonaar.recall(MOM, { question: 'heart' }))).toEqual([SHARED]);
  });

  it('opens with her password at every sign-in, and her browser keeps a copy', async () => {
    const joined = await momJoins();
    await clonaar.remember(MOM, [PRIVATE], undefined, joined);

    const { key } = await clonaar.accounts.unlock({ username: 'mom', password: PASSWORD });
    const session = await clonaar.sessions.startFor(MOM, key);
    const fromSession = await clonaar.vaults.withToken(session.token);
    expect(texts(await clonaar.listMemories(MOM, {}, fromSession))).toEqual([PRIVATE]);
  });

  it('gives her connected assistant a copy that survives refreshing its tokens', async () => {
    const joined = await momJoins();
    await clonaar.remember(MOM, [PRIVATE], undefined, joined);

    const request = await clonaar.connections.begin({
      clientId: 'chatgpt',
      clientName: 'ChatGPT',
      redirectUri: 'https://chatgpt.com/cb',
      codeChallenge: challengeOf(VERIFIER),
      resource: 'https://clonaar.example/mcp',
    });
    const { code } = await clonaar.connections.approve(request, {
      username: 'mom',
      password: PASSWORD,
    });
    const tokens = await clonaar.connections.exchangeCode({
      code,
      clientId: 'chatgpt',
      redirectUri: 'https://chatgpt.com/cb',
      codeVerifier: VERIFIER,
    });
    const key = await clonaar.vaults.withToken(tokens.accessToken);
    expect(texts(await clonaar.recall(MOM, { question: 'heart' }, key))).toEqual([PRIVATE]);

    const fresh = await clonaar.connections.refresh({
      refreshToken: tokens.refreshToken,
      clientId: 'chatgpt',
    });
    const again = await clonaar.vaults.withToken(fresh.accessToken);
    expect(texts(await clonaar.recall(MOM, { question: 'heart' }, again))).toEqual([PRIVATE]);
  });

  it('lets a key an administrator made save private memories, but never read them', async () => {
    const joined = await momJoins();
    const adminMade = await clonaar.issueToken(MOM);
    expect(await clonaar.vaults.withToken(adminMade)).toBeUndefined();
    await clonaar.remember(MOM, ['Sees a therapist'], undefined, undefined);

    expect(stored()[0]?.text).not.toContain('therapist');
    expect(texts(await clonaar.listMemories(MOM))).toEqual(['(locked)']);
    expect(texts(await clonaar.listMemories(MOM, {}, joined))).toEqual(['Sees a therapist']);

    // A key she makes herself, with her key open, reads them.
    const hers = await clonaar.issueToken(MOM, { key: joined });
    const opened = await clonaar.vaults.withToken(hers);
    expect(texts(await clonaar.listMemories(MOM, {}, opened))).toEqual(['Sees a therapist']);
  });

  it('gives an administrator who uses a reset link nothing private', async () => {
    const joined = await momJoins();
    await clonaar.remember(MOM, [PRIVATE, SHARED], undefined, joined);
    const hersBefore = await clonaar.issueToken(MOM, { key: joined });

    // Priya makes a reset link and uses it herself.
    const { token } = await clonaar.accounts.createLink(MOM, PRIYA);
    const reset = await clonaar.accounts.useLink(token, 'priya chose this one');
    expect(reset.key).toBeUndefined();
    const signIn = await clonaar.accounts.unlock({
      username: 'mom',
      password: 'priya chose this one',
    });
    expect(signIn.key).toBeUndefined();
    expect(texts(await clonaar.listMemories(MOM, {}, signIn.key))).toEqual(['(locked)', SHARED]);
    expect(await clonaar.vaults.status(MOM)).toBe('locked');
    // Nor can she make a key or connect an assistant that reads them.
    const made = await clonaar.issueToken(MOM, { key: signIn.key });
    expect(await clonaar.vaults.withToken(made)).toBeUndefined();

    // Mom's own key, made before, still reads them.
    const stillHers = await clonaar.vaults.withToken(hersBefore);
    expect(texts(await clonaar.listMemories(MOM, {}, stillHers))).toContain(PRIVATE);
  });

  it('opens again for the new password with the recovery key', async () => {
    const joined = await momJoins();
    if (!joined) throw new Error('no key');
    const recoveryKey = await clonaar.vaults.newRecoveryKey(joined);
    expect(await clonaar.vaults.hasRecoveryKey(MOM)).toBe(true);
    await clonaar.remember(MOM, [PRIVATE], undefined, joined);

    const { token } = await clonaar.accounts.createLink(MOM, PRIYA);
    const wrong = await clonaar.accounts
      .useLink(token, 'a brand new password', '0000-0000-0000-0000-0000-0000-0000-0000')
      .catch((error: unknown) => error);
    expect(wrong).toMatchObject({ code: 'invalid' });
    // The link was not used up by the wrong recovery key.
    const reset = await clonaar.accounts.useLink(
      token,
      'a brand new password',
      recoveryKey.toLowerCase(),
    );
    expect(texts(await clonaar.listMemories(MOM, {}, reset.key))).toEqual([PRIVATE]);
    const { key } = await clonaar.accounts.unlock({
      username: 'mom',
      password: 'a brand new password',
    });
    expect(texts(await clonaar.listMemories(MOM, {}, key))).toEqual([PRIVATE]);
  });

  it('unlocks later with the recovery key and her password, from her page', async () => {
    const joined = await momJoins();
    if (!joined) throw new Error('no key');
    const recoveryKey = await clonaar.vaults.newRecoveryKey(joined);
    await clonaar.remember(MOM, [PRIVATE], undefined, joined);
    const { token } = await clonaar.accounts.createLink(MOM, PRIYA);
    await clonaar.accounts.useLink(token, 'a brand new password');

    const passwordKey = (await import('./passwords.js')).passwordKeyFor;
    const key = await clonaar.vaults.recover(
      MOM,
      recoveryKey,
      (await passwordKey('a brand new password', MOM)) ?? '',
    );
    expect(texts(await clonaar.listMemories(MOM, {}, key))).toEqual([PRIVATE]);
    expect(await clonaar.vaults.status(MOM)).toBe('open');
  });

  it('can start again, losing only the private memories nobody can open', async () => {
    const joined = await momJoins();
    await clonaar.remember(MOM, [PRIVATE, SHARED], undefined, joined);
    const { token } = await clonaar.accounts.createLink(MOM, PRIYA);
    await clonaar.accounts.useLink(token, 'a brand new password');

    const key = await clonaar.vaults.startAgain(MOM, 'new-password-key');
    expect(texts(await clonaar.listMemories(MOM, {}, key))).toEqual([SHARED]);
    await clonaar.remember(MOM, ['Saving for a ring'], undefined, key);
    expect(texts(await clonaar.listMemories(MOM, {}, key))).toEqual([SHARED, 'Saving for a ring']);
  });

  it('keeps opening after she changes her password', async () => {
    const joined = await momJoins();
    await clonaar.remember(MOM, [PRIVATE], undefined, joined);
    await clonaar.accounts.changePassword(MOM, PASSWORD, 'an even better password');
    const { key } = await clonaar.accounts.unlock({
      username: 'mom',
      password: 'an even better password',
    });
    expect(texts(await clonaar.listMemories(MOM, {}, key))).toEqual([PRIVATE]);
  });

  it('locks private memories kept from before, on her first password', async () => {
    await clonaar.remember(MOM, [PRIVATE, SHARED]);
    expect(stored().find((memory) => memory.placement === 'private')?.text).toBe(PRIVATE);
    const key = await momJoins();
    const locked = stored().find((memory) => memory.placement === 'private');
    expect(isMembersOwn(locked?.text ?? '')).toBe(true);
    expect(texts(await clonaar.listMemories(MOM, {}, key))).toEqual([SHARED, PRIVATE].sort());
  });

  it('takes a memory out of the lock when she shares it, and back when she makes it private', async () => {
    const key = await momJoins();
    await clonaar.remember(MOM, [PRIVATE], undefined, key);
    const [memory] = await clonaar.listMemories(MOM, {}, key);
    if (!memory) throw new Error('no memory');

    await expect(clonaar.setPlacement(MOM, memory.id, 'shared')).rejects.toMatchObject({
      code: 'forbidden',
    });
    await clonaar.setPlacement(MOM, memory.id, 'shared', key);
    expect(stored()[0]?.text).toBe(PRIVATE);
    await clonaar.approve(MOM, 'priya');
    expect((await clonaar.ask(PRIYA, { about: 'mom' })).memories.map((m) => m.text)).toEqual([
      PRIVATE,
    ]);

    await clonaar.setPlacement(MOM, memory.id, 'private');
    expect(isMembersOwn(stored()[0]?.text ?? '')).toBe(true);
    expect((await clonaar.ask(PRIYA, { about: 'mom' })).memories).toEqual([]);
  });
});
