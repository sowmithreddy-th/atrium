import { ClonaarMemoryError } from './errors.js';
import type { Memory } from './model.js';
import type { PersonId } from './person-id.js';
import { hash } from './secrets.js';
import type { ClonaarMemoryStore } from './store.js';
import {
  type CopyHolder,
  isMembersOwn,
  makeRecoveryKey,
  newVault,
  normalizeRecoveryKey,
  type OpenKey,
  openCopy,
  sealFor,
  type VaultRecord,
} from './vault.js';

/**
 * Where each member's own key is opened, copied and used: see `vault.ts` for the lock itself.
 * A request holds an opened key only if it proved it holds a copy: the password, the recovery key,
 * or the token of a signed-in browser, an access key or a connected assistant.
 */

/** Where a member's lock stands, for their page. */
export type VaultStatus =
  /** No lock yet: they have no password. Their private memories are kept as before. */
  | 'none'
  /** Locked, and their password opens it. */
  | 'open'
  /** Their password was reset without the recovery key, so it no longer opens it. */
  | 'locked';

interface Payload {
  readonly text: string;
  readonly reasons: Memory['reasons'];
}

export function createVaults(deps: { store: ClonaarMemoryStore; now: () => Date }) {
  const { store, now } = deps;

  async function record(member: PersonId) {
    const found = await store.getVault(member);
    if (!found) {
      throw new ClonaarMemoryError('not_found', 'There is no lock to open.');
    }
    return found;
  }

  /** Locks a member's private memories that are kept as before, now that they have a key. */
  async function lockKept(key: OpenKey): Promise<void> {
    const kept = await store.listMemories(key.member, {
      placement: 'private',
      replaced: 'include',
    });
    for (const memory of kept) {
      if (!isMembersOwn(memory.text)) {
        await store.setPlacement(memory.id, {
          placement: memory.placement,
          placedBy: memory.placedBy,
          updatedAt: memory.updatedAt,
          text: await key.lock(payload(memory), memory.id),
          reasons: [],
        });
      }
    }
  }

  async function copyOf(
    member: PersonId,
    holder: CopyHolder,
    copy: string | undefined,
    secret: string,
  ) {
    const found = copy ? await store.getVault(member) : undefined;
    return found ? openCopy(found, holder, copy, secret) : undefined;
  }

  return {
    async status(member: PersonId): Promise<VaultStatus> {
      const found = await store.getVault(member);
      return !found ? 'none' : found.passwordCopy ? 'open' : 'locked';
    },

    /** True once the member has a recovery key. */
    async hasRecoveryKey(member: PersonId): Promise<boolean> {
      return (await store.getVault(member))?.recoveryCopy !== undefined;
    },

    /**
     * Opens a member's key with their password key, making the key on their first password and
     * locking the private memories they already have. Undefined while it is locked.
     */
    async withPassword(member: PersonId, passwordKey: string): Promise<OpenKey | undefined> {
      const found = await store.getVault(member);
      if (found) {
        return openCopy(found, 'password', found.passwordCopy, passwordKey);
      }
      const made = await newVault(member, passwordKey, now());
      await store.putVault(made.record);
      await lockKept(made.key);
      return made.key;
    },

    /** Opens an existing key with a password key; never makes one. */
    async withPasswordIfMade(member: PersonId, passwordKey: string): Promise<OpenKey | undefined> {
      const found = await store.getVault(member);
      return found && openCopy(found, 'password', found.passwordCopy, passwordKey);
    },

    /** True if this recovery key opens the member's lock. */
    async recoveryFits(member: PersonId, typed: string): Promise<boolean> {
      const found = await store.getVault(member);
      const recoveryKey = normalizeRecoveryKey(typed);
      return Boolean(
        found &&
          recoveryKey &&
          (await openCopy(found, 'recovery', found.recoveryCopy, recoveryKey)),
      );
    },

    /** Opens the key held by a signed-in browser, an access key or a connected assistant. */
    async withToken(token: string): Promise<OpenKey | undefined> {
      if (token.startsWith('cms_')) {
        const session = await store.findWebSession(hash(token));
        return session && copyOf(session.member, 'session', session.vault, token);
      }
      if (token.startsWith('cmk_')) {
        const key = await store.findToken(hash(token));
        return key && copyOf(key.member, 'access-key', key.vault, token);
      }
      if (token.startsWith('cma_')) {
        const credential = await store.findCredential(hash(token), 'access');
        const connection =
          credential?.connection && (await store.getConnection(credential.connection));
        return connection
          ? copyOf(connection.member, 'assistant', credential.data.vault, token)
          : undefined;
      }
      return undefined;
    },

    /** Gives a signed-in browser a copy of the key, as after unlocking with the recovery key. */
    async giveSession(token: string, key: OpenKey): Promise<void> {
      await store.setWebSessionVault(hash(token), await key.copyFor('session', token));
    },

    /** Opens a copy a sign-in in progress carries, such as an assistant's code. */
    withCopy: copyOf,

    /** Makes a new recovery key, replacing any earlier one. The words are shown once. */
    async newRecoveryKey(key: OpenKey): Promise<string> {
      const found = await record(key.member);
      const made = await makeRecoveryKey(key);
      await store.putVault({ ...found, recoveryCopy: made.copy });
      return made.recoveryKey;
    },

    /**
     * Opens a locked key with the recovery key, and lets the member's password open it again.
     * Undefined if the recovery key is not theirs.
     */
    async recover(
      member: PersonId,
      typed: string,
      passwordKey: string,
    ): Promise<OpenKey | undefined> {
      const found = await store.getVault(member);
      const recoveryKey = normalizeRecoveryKey(typed);
      const key =
        found && recoveryKey
          ? await openCopy(found, 'recovery', found.recoveryCopy, recoveryKey)
          : undefined;
      if (found && key) {
        await store.putVault({
          ...found,
          passwordCopy: await key.copyFor('password', passwordKey),
        });
      }
      return key;
    },

    /** Lets this password open the key, as after a change of password. */
    async setPassword(key: OpenKey, passwordKey: string): Promise<void> {
      const found = await record(key.member);
      await store.putVault({ ...found, passwordCopy: await key.copyFor('password', passwordKey) });
    },

    /** The member's lock with a copy of the key for this password, not yet saved. */
    async withPasswordCopy(key: OpenKey, passwordKey: string): Promise<VaultRecord> {
      const found = await record(key.member);
      return { ...found, passwordCopy: await key.copyFor('password', passwordKey) };
    },

    /**
     * After a password reset without the recovery key: the new password does not open the key.
     * Sessions and keys the member already had keep their copies, so their own assistants still
     * work; anyone who used the reset link does not get one.
     */
    async lockAfterReset(member: PersonId): Promise<void> {
      const found = await store.getVault(member);
      if (found) {
        await store.putVault({ ...found, passwordCopy: undefined });
      }
    },

    /**
     * Gives up a locked key: deletes the private memories it locked, which nobody can open now,
     * disconnects the member's assistants and ends their other copies, and makes a new key for
     * this password. Returns the new key.
     */
    async startAgain(member: PersonId, passwordKey: string): Promise<OpenKey> {
      for (const memory of await store.listMemories(member, {
        placement: 'private',
        replaced: 'include',
      })) {
        if (isMembersOwn(memory.text)) {
          await store.deleteMemory(memory.id);
        }
      }
      await store.forgetVaultCopies(member);
      await store.deleteConnectionsOf(member);
      const made = await newVault(member, passwordKey, now());
      await store.putVault(made.record);
      return made.key;
    },

    /** Locks the private ones among new memories before they are stored. */
    async protect(memories: readonly Memory[], key?: OpenKey): Promise<Memory[]> {
      const vaults = new Map<PersonId, Awaited<ReturnType<ClonaarMemoryStore['getVault']>>>();
      const out: Memory[] = [];
      for (const memory of memories) {
        if (memory.placement !== 'private' || isMembersOwn(memory.text)) {
          out.push(memory);
          continue;
        }
        if (!vaults.has(memory.owner)) {
          vaults.set(memory.owner, await store.getVault(memory.owner));
        }
        const found = vaults.get(memory.owner);
        if (!found) {
          out.push(memory);
          continue;
        }
        const text =
          key && key.member === memory.owner && key.keyId === found.keyId
            ? await key.lock(payload(memory), memory.id)
            : await sealFor(found, payload(memory), memory.id);
        out.push({ ...memory, text, reasons: [] });
      }
      return out;
    },

    /** Opens what this key can; a memory it cannot open comes back marked locked, with no text. */
    async reveal(memories: readonly Memory[], key?: OpenKey): Promise<Memory[]> {
      return Promise.all(
        memories.map(async (memory) => {
          if (!isMembersOwn(memory.text)) {
            return memory;
          }
          const opened =
            key && key.member === memory.owner ? await key.open(memory.text, memory.id) : undefined;
          if (opened === undefined) {
            return { ...memory, text: '', reasons: [], locked: true };
          }
          const parsed = JSON.parse(opened) as Payload;
          return { ...memory, text: parsed.text, reasons: parsed.reasons };
        }),
      );
    },
  };
}

export type Vaults = ReturnType<typeof createVaults>;

function payload(memory: Pick<Memory, 'text' | 'reasons'>): string {
  return JSON.stringify({ text: memory.text, reasons: memory.reasons } satisfies Payload);
}
