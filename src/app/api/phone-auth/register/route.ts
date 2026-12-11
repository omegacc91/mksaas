import { registerDto } from '@/lib/phone-auth/dto';
import {
  errorResponse,
  readJsonBody,
  validationResponse,
} from '@/lib/phone-auth/http';
import { ok } from '@/lib/phone-auth/result';
import { registerWithPhone } from '@/lib/phone-auth/user-auth-service';
import { NextResponse } from 'next/server';

/**
 * POST /api/phone-auth/register
 *
 * Body:
 * ```json
 * {
 *   "phoneNumber": "13800138000",
 *   "code": "123456",
 *   "password": "Str0ngPass",
 *   "confirmPassword": "Str0ngPass",
 *   "name": "张三"
 * }
 * ```
 *
 * Returns the Better Auth session `token` plus a self-contained `jwt`. The
 * session cookie is intentionally not set here: cookie naming (including the
 * `__Secure-` prefix in production) is Better Auth's business, and this endpoint
 * is meant to be callable from non-browser clients. A browser flow should either
 * use the server action, which runs inside Next's request context, or follow up
 * with `POST /api/auth/sign-in/phone-number`.
 */
export async function POST(req: Request) {
  const parsed = registerDto.safeParse(await readJsonBody(req));
  if (!parsed.success) {
    return validationResponse(parsed.error);
  }

  try {
    const result = await registerWithPhone({
      phoneNumber: parsed.data.phoneNumber,
      code: parsed.data.code,
      password: parsed.data.password,
      name: parsed.data.name,
    });

    return NextResponse.json(ok(result));
  } catch (error) {
    return errorResponse(error);
  }
}
