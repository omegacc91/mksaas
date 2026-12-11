import { signJWT, verifyJWT } from 'better-auth/crypto';
import { phoneAuthConfig } from './config';

/**
 * JWT helpers.
 *
 * Note on how this fits the project: Better Auth sessions are the primary
 * credential in this app (an opaque token stored in the `session` table and sent
 * as a cookie). Registration therefore returns **both**:
 *
 * - `token` — the Better Auth session token, which is what the existing
 *   middleware, `getSession()` and every `userActionClient` action understand.
 * - `jwt` — a self contained bearer token from this module, for API clients that
 *   cannot carry cookies.
 *
 * Do not use the JWT to authorize server actions; use the session. Reusing
 * `better-auth/crypto` keeps the dependency list unchanged (no `jsonwebtoken`).
 */

export interface PhoneAuthTokenPayload {
  /** User id from the `user` table */
  sub: string;
  phoneNumber: string;
  /** Token purpose, so a registration token cannot be replayed as something else */
  scope: 'phone-registration';
  iat: number;
}

function getSecret(): string {
  const secret =
    process.env.PHONE_AUTH_JWT_SECRET || process.env.BETTER_AUTH_SECRET;
  if (!secret) {
    throw new Error(
      'PHONE_AUTH_JWT_SECRET (or BETTER_AUTH_SECRET) must be set to sign phone-auth tokens'
    );
  }
  return secret;
}

/** Sign a short-lived bearer token for a freshly registered user. */
export async function signPhoneAuthToken(
  payload: Omit<PhoneAuthTokenPayload, 'iat'>,
  expiresInSeconds: number = phoneAuthConfig.jwtExpiresIn
): Promise<string> {
  return signJWT(
    { ...payload, iat: Math.floor(Date.now() / 1000) },
    getSecret(),
    expiresInSeconds
  );
}

/**
 * Verify a token. Returns the payload, or `null` when the signature is invalid
 * or the token has expired — callers decide whether that is a 401.
 */
export async function verifyPhoneAuthToken<T = PhoneAuthTokenPayload>(
  token: string
): Promise<T | null> {
  return verifyJWT<T>(token, getSecret());
}
