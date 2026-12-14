import type { Block, Connection, Member, Memory, Withheld } from '@clonaar/core';

/** How each record appears in API responses. Dates are ISO 8601 strings. */

export const memberView = (member: Member) => ({
  id: member.id,
  displayName: member.displayName,
  createdAt: member.createdAt.toISOString(),
});

export const memoryView = (memory: Memory) => ({
  id: memory.id,
  text: memory.text,
  placement: memory.placement,
  placedBy: memory.placedBy,
  reasons: memory.reasons,
  /** Shown only to the owner; a reader never learns which program saved a memory. */
  savedVia: memory.savedVia ?? null,
  createdAt: memory.createdAt.toISOString(),
  updatedAt: memory.updatedAt.toISOString(),
});

/** Another member's memory, as a reader sees it: no placement reasons. */
export const sharedMemoryView = (memory: Memory) => ({
  id: memory.id,
  text: memory.text,
  createdAt: memory.createdAt.toISOString(),
});

/** Someone the member stopped sharing with. */
export const stoppedView = (withheld: Withheld) => ({
  person: withheld.person,
  createdAt: withheld.createdAt.toISOString(),
});

export const blockView = (block: Block) => ({
  blocked: block.blocked,
  createdAt: block.createdAt.toISOString(),
});

export const connectionView = (connection: Connection) => ({
  id: connection.id,
  client: connection.clientName,
  clientId: connection.clientId,
  createdAt: connection.createdAt.toISOString(),
  lastUsedAt: connection.lastUsedAt.toISOString(),
});
