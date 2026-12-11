import {
  PHONE_AUTH_ERROR_MESSAGES,
  type PhoneAuthErrorCode,
  isBusinessError,
} from './errors';

/**
 * Unified response envelope.
 *
 * This intentionally extends — rather than replaces — the shape already used by
 * every server action in `src/actions/` (`{ success, data | error }`), adding an
 * optional machine readable `code` so clients can branch without string matching.
 */
export type SuccessResult<T> = {
  success: true;
  data: T;
};

export type FailureResult = {
  success: false;
  error: string;
  code: PhoneAuthErrorCode;
  /** Extra context such as `{ retryAfter: 42 }` */
  details?: Record<string, unknown>;
};

export type ActionResult<T> = SuccessResult<T> | FailureResult;

/** Wrap a successful payload. */
export function ok<T>(data: T): SuccessResult<T> {
  return { success: true, data };
}

/** Build a failure from an explicit code. */
export function fail(
  code: PhoneAuthErrorCode,
  options: { message?: string; details?: Record<string, unknown> } = {}
): FailureResult {
  return {
    success: false,
    error: options.message ?? PHONE_AUTH_ERROR_MESSAGES[code].en,
    code,
    ...(options.details ? { details: options.details } : {}),
  };
}

/**
 * Turn any thrown value into a `FailureResult`.
 *
 * `BusinessError` keeps its code and details; everything else collapses to
 * `UNEXPECTED_ERROR` so internal messages never leak to the client.
 */
export function fromError(error: unknown): FailureResult {
  if (isBusinessError(error)) {
    return fail(error.code, {
      message: error.message,
      details: error.details,
    });
  }

  return fail('UNEXPECTED_ERROR');
}
