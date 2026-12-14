import type { PlacementReason } from '@clonaar/filter';
import { ClonaarMemoryError } from './errors.js';
import type { Member, Memory, PlacedBy, SavedVia, StoredPlacement } from './model.js';
import type { Photo } from './photo.js';

/**
 * The memories file: everything a member keeps, in a form any program can read. It is the file
 * their page downloads and the file it imports, so a member can move between servers, or to another
 * app. The format is described in docs/memories-format.md; version 1 files are still read.
 */
export const MEMORIES_FORMAT = 'clonaar-memories';
export const MEMORIES_FORMAT_VERSION = 2;
/** The format's name in files saved while Clonaar Memory was called Atrium; they are read the same way. */
const OLD_MEMORIES_FORMAT = 'atrium-memories';

/** The most memories one file may hold. A member who keeps more imports it in parts. */
export const MEMORIES_FILE_LIMIT = 5_000;

export interface MemoriesFile {
  readonly format: typeof MEMORIES_FORMAT;
  readonly version: number;
  /** When the file was made, as an ISO 8601 time. */
  readonly exportedAt: string;
  /** Whose memories these are, as they were known on the server that made the file. */
  readonly member: { readonly id: string; readonly name: string };
  /** Their photo, when they have one: a small JPEG, in base64. An import leaves it out. */
  readonly photo?: { readonly type: 'image/jpeg'; readonly data: string };
  readonly memories: readonly PortableMemory[];
}

export interface PortableMemory {
  /** The id on the server that made the file. Another server gives the memory its own. */
  readonly id?: string;
  readonly text: string;
  /** `shared`: the people who may read the member may read it. `private`: only the member. */
  readonly placement: StoredPlacement;
  /** `owner` when the member chose the placement themselves, `filter` when the filter did. */
  readonly placedBy: PlacedBy;
  /** Why the filter kept it private, in the filter's words. Empty when shared or chosen. */
  readonly reasons?: readonly PlacementReason[];
  readonly savedVia: SavedVia | null;
  /** When it was first saved, as an ISO 8601 time. */
  readonly savedAt: string;
  /** When it was last changed, as an ISO 8601 time. */
  readonly changedAt?: string;
}

/** A memory from a file, checked: what an import works from. */
export interface ImportedMemory {
  readonly text: string;
  readonly placement: StoredPlacement;
  readonly placedBy: PlacedBy;
  readonly savedVia?: SavedVia;
  readonly savedAt?: Date;
}

/** Writes a member's memories as a memories file. */
export function memoriesFile(
  member: Member,
  memories: readonly Memory[],
  at: Date,
  photo?: Photo,
): MemoriesFile {
  return {
    format: MEMORIES_FORMAT,
    version: MEMORIES_FORMAT_VERSION,
    exportedAt: at.toISOString(),
    member: { id: member.id, name: member.displayName },
    ...(photo
      ? { photo: { type: 'image/jpeg' as const, data: Buffer.from(photo.data).toString('base64') } }
      : {}),
    memories: memories.map((memory) => ({
      id: memory.id,
      text: memory.text,
      placement: memory.placement,
      placedBy: memory.placedBy,
      reasons: memory.reasons,
      savedVia: memory.savedVia ?? null,
      savedAt: memory.createdAt.toISOString(),
      changedAt: memory.updatedAt.toISOString(),
    })),
  };
}

/**
 * The same memories as plain text, one per line, private ones marked: for pasting into another
 * assistant's memory, or for reading.
 */
export function memoriesText(member: Member, memories: readonly Memory[], at: Date): string {
  const shared = memories.filter((memory) => memory.placement === 'shared');
  const kept = memories.filter((memory) => memory.placement === 'private');
  const lines = (list: readonly Memory[]) =>
    list.length ? list.map((memory) => `- ${oneLine(memory.text)}`).join('\n') : '(none)';
  return `What ${oneLine(member.displayName)} keeps about themselves, ${at.toISOString().slice(0, 10)}

Shared with the people who may read them:
${lines(shared)}

Private:
${lines(kept)}
`;
}

/**
 * Reads a memories file, of any version this code knows, into checked memories. Anything that is
 * not one, or not whole, is refused with a sentence the member can act on; nothing is half read.
 */
export function readMemoriesFile(input: unknown): ImportedMemory[] {
  const file = record(input);
  if (!file || (file.format !== MEMORIES_FORMAT && file.format !== OLD_MEMORIES_FORMAT)) {
    throw unreadable('This is not a memories file from Clonaar Memory.');
  }
  if (typeof file.version !== 'number' || file.version < 1) {
    throw unreadable('This memories file has no version.');
  }
  if (file.version > MEMORIES_FORMAT_VERSION) {
    throw unreadable(
      'This memories file is from a newer Clonaar Memory. Update this server first.',
    );
  }
  if (!Array.isArray(file.memories)) {
    throw unreadable('This memories file has no memories in it.');
  }
  if (file.memories.length > MEMORIES_FILE_LIMIT) {
    throw unreadable(
      `This file holds more than ${MEMORIES_FILE_LIMIT} memories. Split it into smaller files.`,
    );
  }
  return file.memories.map((entry: unknown, index: number) => {
    const memory = record(entry);
    const text = typeof memory?.text === 'string' ? memory.text.trim() : '';
    if (!memory || !text) {
      throw unreadable(`Memory ${index + 1} in this file has no text.`);
    }
    if (memory.placement !== 'shared' && memory.placement !== 'private') {
      throw unreadable(`Memory ${index + 1} in this file is neither shared nor private.`);
    }
    const savedVia = readSavedVia(memory.savedVia);
    const savedAt = readTime(memory.savedAt);
    return {
      text,
      placement: memory.placement,
      placedBy: memory.placedBy === 'owner' ? 'owner' : 'filter',
      ...(savedVia ? { savedVia } : {}),
      ...(savedAt ? { savedAt } : {}),
    };
  });
}

function readSavedVia(value: unknown): SavedVia | undefined {
  const via = record(value);
  if (via?.kind === 'page' || via?.kind === 'api') {
    return { kind: via.kind };
  }
  if (via?.kind === 'assistant' && typeof via.name === 'string') {
    return { kind: 'assistant', name: via.name.slice(0, 200) };
  }
  return undefined;
}

function readTime(value: unknown): Date | undefined {
  if (typeof value !== 'string') {
    return undefined;
  }
  const time = new Date(value);
  return Number.isNaN(time.getTime()) ? undefined : time;
}

function record(value: unknown): Record<string, unknown> | undefined {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : undefined;
}

function oneLine(text: string): string {
  return text.replace(/\s+/g, ' ').trim();
}

function unreadable(message: string): ClonaarMemoryError {
  return new ClonaarMemoryError('invalid', message);
}
