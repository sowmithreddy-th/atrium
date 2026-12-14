import type { Memory } from '@atrium-memory/core';

/** Why a private memory is private, in words. */
export function reasonText(memory: Memory): string {
  if (memory.placedBy === 'owner') {
    return 'You chose this.';
  }
  const reasons = memory.reasons.map((reason) => {
    switch (reason.kind) {
      case 'sensitive_category':
        return `It is about ${reason.category.replaceAll('_', ' ')}, which is kept private.`;
      case 'kept_private':
        return 'Most people would keep this to themselves.';
      case 'unsure':
        return 'The filter was not sure it is safe to share.';
      case 'check_failed':
        return 'The filter could not check it, so it stayed private.';
      default:
        return 'The filter kept it private.';
    }
  });
  return [...new Set(reasons)].join(' ') || 'The filter kept it private.';
}
