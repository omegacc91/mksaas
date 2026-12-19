import { createHmac, timingSafeEqual } from 'node:crypto';
import { z } from 'zod';

/**
 * Signed, stateless unsubscribe tokens.
 *
 * The recipient of a newsletter email is usually signed out, so the link has
 * to carry its own proof of which address it was issued for. The HMAC is keyed
 * with BETTER_AUTH_SECRET and bound to `PURPOSE`, which means a token cannot
 * be forged, cannot be replayed against another feature, and needs no database
 * row, no cleanup job and no session.
 *
 * Tokens deliberately never expire: an unsubscribe link sitting in a
 * months-old email still has to work, and unsubscribing is idempotent.
 *
 * docs:
 * https://mksaas.com/docs/newsletter
 */

// Bumping this invalidates every unsubscribe link that has already been sent.
const PURPOSE = 'newsletter-unsubscribe:v1';

const emailSchema = z.email();

function getSecret(): string {
  const secret = process.env.BETTER_AUTH_SECRET;
  if (!secret) {
    throw new Error('BETTER_AUTH_SECRET environment variable is not set.');
  }
  return secret;
}

function sign(encodedEmail: string, secret: string): string {
  return createHmac('sha256', secret)
    .update(`${PURPOSE}:${encodedEmail}`)
    .digest('base64url');
}

/**
 * Create an unsubscribe token for an email address
 * @param email The address the link should unsubscribe
 * @returns A `<payload>.<signature>` token safe to put in a query string
 */
export function createUnsubscribeToken(email: string): string {
  // base64url keeps dots out of the payload, so the single separator used by
  // verifyUnsubscribeToken stays unambiguous for addresses such as
  // first.last@example.com
  const encodedEmail = Buffer.from(email.toLowerCase(), 'utf8').toString(
    'base64url'
  );
  return `${encodedEmail}.${sign(encodedEmail, getSecret())}`;
}

/**
 * Verify an unsubscribe token
 * @param token The token from the unsubscribe link
 * @returns The address it was issued for, or null when the token is not valid
 * @throws When BETTER_AUTH_SECRET is unavailable, so a misconfigured
 * deployment is never mistaken for "everybody's link is invalid".
 */
export function verifyUnsubscribeToken(token: string): string | null {
  const separator = token.lastIndexOf('.');
  if (separator <= 0 || separator === token.length - 1) {
    return null;
  }

  const encodedEmail = token.slice(0, separator);
  const signature = token.slice(separator + 1);

  const expected = Buffer.from(sign(encodedEmail, getSecret()), 'utf8');
  const actual = Buffer.from(signature, 'utf8');
  // timingSafeEqual throws on a length mismatch, so compare lengths first
  if (actual.length !== expected.length || !timingSafeEqual(actual, expected)) {
    return null;
  }

  // Buffer never throws on malformed base64url, it just yields garbage, so the
  // address still has to be validated before it is handed back to a caller.
  const email = Buffer.from(encodedEmail, 'base64url').toString('utf8');
  return emailSchema.safeParse(email).success ? email : null;
}
