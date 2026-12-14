export type ClonaarMemoryErrorCode =
  /** The input is not acceptable. */
  | 'invalid'
  /** The thing does not exist, or the caller may not know it exists. */
  | 'not_found'
  /** The caller may not do this to something they can see. */
  | 'forbidden'
  /**
   * The person cannot be asked or reached. Returned for every reason (no such person, not
   * shared with, a block) so the answer reveals nothing about which.
   */
  | 'not_available'
  /** Too many failed attempts; try again later. */
  | 'rate_limited';

/** An expected failure that a caller can act on. Anything else is a bug or an outage. */
export class ClonaarMemoryError extends Error {
  override readonly name = 'ClonaarMemoryError';

  constructor(
    readonly code: ClonaarMemoryErrorCode,
    message: string,
  ) {
    super(message);
  }
}
