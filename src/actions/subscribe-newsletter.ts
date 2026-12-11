'use server';

import { actionClient } from '@/lib/safe-action';
import { getUrlWithLocale } from '@/lib/urls/urls';
import { sendEmail } from '@/mail';
import { subscribe } from '@/newsletter';
import { createUnsubscribeToken } from '@/newsletter/unsubscribe-token';
import { Routes } from '@/routes';
import { getLocale } from 'next-intl/server';
import { z } from 'zod';

// Newsletter schema for validation
const newsletterSchema = z.object({
  email: z.email({ error: 'Please enter a valid email address' }),
});

// Create a safe action for newsletter subscription
export const subscribeNewsletterAction = actionClient
  .schema(newsletterSchema)
  .action(async ({ parsedInput: { email } }) => {
    // Do not check if the user is authenticated here
    let subscribed = false;

    try {
      subscribed = await subscribe(email);
    } catch (error) {
      // This action is public, so the internal reason stays in the server log
      // and only a stable message is returned to the caller.
      console.error('subscribe newsletter error:', error);
    }

    if (!subscribed) {
      console.error('subscribe newsletter error:', email);
      return {
        success: false,
        error: 'Failed to subscribe to the newsletter',
      };
    }

    // The contact is already subscribed at this point, so a broken mail
    // provider must not turn the request into a failure the user retries.
    try {
      const locale = await getLocale();
      // Every newsletter email has to carry a way out, and the recipient is
      // usually signed out, so the link is authenticated by a signed token.
      const unsubscribeUrl = getUrlWithLocale(
        `${Routes.Unsubscribe}?token=${encodeURIComponent(
          createUnsubscribeToken(email)
        )}`,
        locale
      );

      const sent = await sendEmail({
        to: email,
        template: 'subscribeNewsletter',
        context: {
          email,
          unsubscribeUrl,
        },
        locale,
      });

      if (!sent) {
        console.error('subscribe newsletter welcome email not sent:', email);
      }
    } catch (error) {
      console.error('subscribe newsletter welcome email error:', error);
    }

    return {
      success: true,
    };
  });
