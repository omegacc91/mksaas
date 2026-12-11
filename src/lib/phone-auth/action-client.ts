import { createSafeActionClient } from 'next-safe-action';
import { type FailureResult, fail, fromError } from './result';

/**
 * Action client for the phone-auth endpoints.
 *
 * Kept separate from the global `actionClient` in `src/lib/safe-action.ts` so
 * that this module's `UNEXPECTED_ERROR` collapsing cannot change how an unrelated
 * action reports a crash. Both endpoints here are public, so no auth middleware
 * is attached.
 */

/**
 * Walk next-safe-action's flattened validation error object and produce one
 * readable line per issue. The shape nests per-field objects with `_errors`
 * string arrays, so `_errors` is skipped when building the path.
 */
function collectIssues(value: unknown, path: string[], out: string[]): void {
  if (typeof value === 'string') {
    out.push(path.length > 0 ? `${path.join('.')}: ${value}` : value);
    return;
  }
  if (Array.isArray(value)) {
    for (const item of value) collectIssues(item, path, out);
    return;
  }
  if (value && typeof value === 'object') {
    for (const [key, child] of Object.entries(
      value as Record<string, unknown>
    )) {
      collectIssues(child, key === '_errors' ? path : [...path, key], out);
    }
  }
}

export function formatValidationIssues(validationErrors: unknown): string {
  const issues: string[] = [];
  collectIssues(validationErrors, [], issues);
  return issues.join('; ') || '请求参数校验失败';
}

export const phoneAuthActionClient = createSafeActionClient({
  // 全局异常捕获：BusinessError 保留业务码，其它异常一律折叠，避免泄漏内部信息。
  handleServerError: (error) => fromError(error),
});

/**
 * Validation-error shape shared by the phone-auth actions.
 *
 * `handleValidationErrorsShape` is a **per-schema** option in next-safe-action —
 * it is passed as `.schema(dto, { handleValidationErrorsShape })`. The client only
 * accepts `defaultValidationErrorsShape`, which picks a built-in shape
 * (`'formatted'` / `'flattened'`) rather than a custom one. Opting in per action
 * is therefore what keeps every existing form (login, register, checkout) on the
 * default shape while these endpoints return the `{ success, code, error }`
 * envelope.
 */
export async function phoneAuthValidationErrorsShape(
  validationErrors: unknown
): Promise<FailureResult> {
  return fail('VALIDATION_FAILED', {
    message: formatValidationIssues(validationErrors),
  });
}
