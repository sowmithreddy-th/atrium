import type { CheckDefinition, FailedVerdict } from './check.js';
import { SHARING_PROMPT } from './prompts.js';

const MAX_REASON_LENGTH = 80;

/** The reason given when a statement is mainly about someone else. */
export const ABOUT_SOMEONE_ELSE = 'about someone else';

/** Whether one statement may be shared with the people the person shares with. */
export interface SharingVerdict {
  readonly status: 'decided';
  readonly share: boolean;
  /** A few words on why it is kept private, when the model gave them. */
  readonly reason?: string;
}

export const sharingCheck: CheckDefinition<SharingVerdict> = {
  name: 'sharing',
  prompt: SHARING_PROMPT,
  read(entry) {
    // Both answers are required: a verdict without "other" is a failed check, kept private.
    if (typeof entry.share !== 'boolean' || typeof entry.other !== 'boolean') {
      return { status: 'failed' };
    }
    if (entry.other) {
      return { status: 'decided', share: false, reason: ABOUT_SOMEONE_ELSE };
    }
    const share = entry.share;
    const reason =
      !share && typeof entry.reason === 'string' && entry.reason.trim()
        ? entry.reason.trim().slice(0, MAX_REASON_LENGTH)
        : undefined;
    return reason === undefined
      ? { status: 'decided', share }
      : { status: 'decided', share, reason };
  },
  isSettled(verdict: SharingVerdict | FailedVerdict) {
    return verdict.status === 'decided';
  },
  isVerdict(value): value is SharingVerdict {
    if (typeof value !== 'object' || value === null) {
      return false;
    }
    const verdict = value as Partial<SharingVerdict>;
    return (
      verdict.status === 'decided' &&
      typeof verdict.share === 'boolean' &&
      (verdict.reason === undefined || typeof verdict.reason === 'string')
    );
  },
};
