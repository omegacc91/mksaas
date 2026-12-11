'use server';

import {
  phoneAuthActionClient,
  phoneAuthValidationErrorsShape,
} from '@/lib/phone-auth/action-client';
import { registerDto } from '@/lib/phone-auth/dto';
import { ok } from '@/lib/phone-auth/result';
import { registerWithPhone } from '@/lib/phone-auth/user-auth-service';

/**
 * Register with a phone number + verification code + password (步骤 9).
 *
 * Public: it is the registration endpoint itself, so it must not sit behind
 * `userActionClient`.
 */
export const registerWithPhoneAction = phoneAuthActionClient
  .schema(registerDto, {
    handleValidationErrorsShape: phoneAuthValidationErrorsShape,
  })
  .action(async ({ parsedInput }) => {
    const result = await registerWithPhone({
      phoneNumber: parsedInput.phoneNumber,
      code: parsedInput.code,
      password: parsedInput.password,
      name: parsedInput.name,
    });

    return ok(result);
  });
