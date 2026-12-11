'use server';

import {
  phoneAuthActionClient,
  phoneAuthValidationErrorsShape,
} from '@/lib/phone-auth/action-client';
import { sendSmsCodeDto } from '@/lib/phone-auth/dto';
import { getClientIp } from '@/lib/phone-auth/request-meta';
import { ok } from '@/lib/phone-auth/result';
import { sendCode } from '@/lib/phone-auth/sms-code-service';
import { headers } from 'next/headers';

/**
 * Send a phone verification code (步骤 9).
 *
 * Public by design — registration happens before an account exists, so this
 * uses the unauthenticated client. Abuse is contained by the per-phone cooldown
 * and the per-phone / per-IP quotas enforced in `sendCode`.
 */
export const sendPhoneSmsCodeAction = phoneAuthActionClient
  .schema(sendSmsCodeDto, {
    handleValidationErrorsShape: phoneAuthValidationErrorsShape,
  })
  .action(async ({ parsedInput }) => {
    const headerStore = await headers();

    const result = await sendCode({
      phoneNumber: parsedInput.phoneNumber,
      purpose: parsedInput.purpose,
      ipAddress: getClientIp(headerStore),
      userAgent: headerStore.get('user-agent'),
    });

    return ok(result);
  });
