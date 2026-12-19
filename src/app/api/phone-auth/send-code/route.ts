import { sendSmsCodeDto } from '@/lib/phone-auth/dto';
import {
  errorResponse,
  readJsonBody,
  validationResponse,
} from '@/lib/phone-auth/http';
import { getClientIp } from '@/lib/phone-auth/request-meta';
import { ok } from '@/lib/phone-auth/result';
import { sendCode } from '@/lib/phone-auth/sms-code-service';
import { NextResponse } from 'next/server';

/**
 * POST /api/phone-auth/send-code
 *
 * Body: `{ "phoneNumber": "13800138000", "purpose": "register" }`
 *
 * Lives under `/api`, which the `matcher` in `src/middleware.ts` excludes, so it
 * is outside the page-level auth whitelist by construction.
 */
export async function POST(req: Request) {
  const parsed = sendSmsCodeDto.safeParse(await readJsonBody(req));
  if (!parsed.success) {
    return validationResponse(parsed.error);
  }

  try {
    const result = await sendCode({
      phoneNumber: parsed.data.phoneNumber,
      purpose: parsed.data.purpose,
      ipAddress: getClientIp(req.headers),
      userAgent: req.headers.get('user-agent'),
    });

    // The code itself is never returned — it is only printed to the server log
    // while SMS_DEBUG_PRINT_CODE is on.
    return NextResponse.json(ok(result));
  } catch (error) {
    return errorResponse(error);
  }
}
