import { NextResponse } from 'next/server';
import type { ZodError } from 'zod';
import { isBusinessError } from './errors';
import { type FailureResult, fail, fromError } from './result';

/**
 * HTTP mapping helpers shared by the route handlers under
 * `src/app/api/phone-auth`.
 */

/** Build a JSON response for a `FailureResult`, using the code's HTTP status. */
export function failureResponse(
  result: FailureResult,
  status: number
): NextResponse<FailureResult> {
  return NextResponse.json(result, { status });
}

/** Translate a Zod parse failure into a 400 with the first issue's message. */
export function validationResponse(
  error: ZodError
): NextResponse<FailureResult> {
  const first = error.issues[0];
  const path = first?.path?.length ? `${first.path.join('.')}: ` : '';
  return failureResponse(
    fail('VALIDATION_FAILED', {
      message: `${path}${first?.message ?? '请求参数校验失败'}`,
    }),
    400
  );
}

/**
 * Translate anything thrown by the service layer.
 *
 * `BusinessError` keeps its own status (409 for a duplicate number, 429 for rate
 * limits, ...); unknown errors become a 500 without leaking the message.
 */
export function errorResponse(error: unknown): NextResponse<FailureResult> {
  if (isBusinessError(error)) {
    return failureResponse(fromError(error), error.status);
  }
  console.error('[phone-auth] unexpected error:', error);
  return failureResponse(fromError(error), 500);
}

/** Parse a JSON request body, tolerating an empty or malformed one. */
export async function readJsonBody(req: Request): Promise<unknown> {
  try {
    return await req.json();
  } catch {
    return null;
  }
}
