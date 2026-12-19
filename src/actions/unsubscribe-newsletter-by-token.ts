'use server';

import { actionClient } from '@/lib/safe-action';
import { unsubscribe } from '@/newsletter';
import { verifyUnsubscribeToken } from '@/newsletter/unsubscribe-token';
import { z } from 'zod';

// Unsubscribe token schema for validation
const unsubscribeTokenSchema = z.object({
  token: z.string().min(1, { error: 'An unsubscribe token is required' }),
});

/**
 * Public unsubscribe action driven by the signed link in a newsletter email.
 *
 * Recipients are usually signed out, so this cannot use `userActionClient`.
 * The signed token is what authorises the call, and it only ever authorises
 * unsubscribing the single address it was issued for — it grants nothing else.
 */
export const unsubscribeByTokenAction = actionClient
  .schema(unsubscribeTokenSchema)
  .action(async ({ parsedInput: { token } }) => {
    try {
      const email = verifyUnsubscribeToken(token);

      if (!email) {
        console.error('unsubscribe by token error: invalid token');
        return {
          success: false,
          error: 'This unsubscribe link is not valid',
        };
      }

      const unsubscribed = await unsubscribe(email);

      if (!unsubscribed) {
        console.error('unsubscribe by token error:', email);
        return {
          success: false,
          error: 'Failed to unsubscribe from the newsletter',
        };
      }

      return {
        success: true,
      };
    } catch (error) {
      // Keep the internal reason server-side and hand the client a stable
      // message it can localize instead of a raw provider error.
      console.error('unsubscribe by token error:', error);
      return {
        success: false,
        error: 'Failed to unsubscribe from the newsletter',
      };
    }
  });
