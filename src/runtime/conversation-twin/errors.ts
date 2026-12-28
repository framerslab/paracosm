/**
 * The two errors of a conversation twin's runner.
 *
 * @module paracosm/runtime/conversation-twin/errors
 */

import type { TwinCallPurpose } from './types.js';

/** The twin's model gave an answer that could not be used, was asked once more, and gave another. */
export class TwinReplyInvalidError extends Error {
  /** What the call was for. */
  readonly purpose: TwinCallPurpose;
  /** The second answer, as the model wrote it. */
  readonly raw: string;
  /** What is wrong with it. */
  readonly reason: string;

  constructor(opts: { purpose: TwinCallPurpose; raw: string; reason: string }) {
    super(`the twin's model gave no usable answer to a ${opts.purpose} call, asked twice: ${opts.reason}`);
    this.name = 'TwinReplyInvalidError';
    this.purpose = opts.purpose;
    this.raw = opts.raw;
    this.reason = opts.reason;
  }
}

/** A saved state was given to a twin it cannot be the state of. */
export class TwinStateMismatchError extends Error {
  /** `twin`: another twin's state. `version`: a newer state than this release reads. `shape`: no state at all. */
  readonly reason: 'twin' | 'version' | 'shape';

  constructor(reason: 'twin' | 'version' | 'shape', message: string) {
    super(message);
    this.name = 'TwinStateMismatchError';
    this.reason = reason;
  }
}
