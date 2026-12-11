import {
  hashPassword as baHashPassword,
  verifyPassword as baVerifyPassword,
} from 'better-auth/crypto';
import { COMMON_WEAK_PASSWORDS, passwordPolicy } from './config';
import { BusinessError } from './errors';

/**
 * Password hashing.
 *
 * This wraps Better Auth's own hasher instead of pulling in `bcrypt`:
 *
 * 1. Better Auth already hashes every password it stores, so a second algorithm
 *    would produce hashes the existing login paths cannot verify.
 * 2. Accounts created here must be usable through the plugin's
 *    `POST /sign-in/phone-number` endpoint, which verifies with this same hasher.
 * 3. It avoids a native dependency (bcrypt) that has to be compiled per platform.
 */
export async function hashPassword(password: string): Promise<string> {
  return baHashPassword(password);
}

/** Constant-time comparison of a plain password against a stored hash. */
export async function verifyPassword(params: {
  hash: string;
  password: string;
}): Promise<boolean> {
  return baVerifyPassword(params);
}

/**
 * Validate the password policy.
 *
 * Returns `null` when the password is acceptable, otherwise the reason. Kept as
 * a pure function so both the Zod DTO and the service layer can share it without
 * either one having to catch.
 */
export function getPasswordStrengthIssue(
  password: string,
  phoneNumber?: string
): string | null {
  const { minLength, maxLength, requireLetterAndDigit } = passwordPolicy;

  if (password.length < minLength) {
    return `Password must be at least ${minLength} characters`;
  }
  if (password.length > maxLength) {
    return `Password must be at most ${maxLength} characters`;
  }
  if (
    requireLetterAndDigit &&
    !(/[a-zA-Z]/.test(password) && /\d/.test(password))
  ) {
    return 'Password must contain both letters and digits';
  }
  if (
    (COMMON_WEAK_PASSWORDS as readonly string[]).includes(
      password.toLowerCase()
    )
  ) {
    return 'Password is too common';
  }
  if (phoneNumber) {
    const digits = phoneNumber.replace(/\D/g, '');
    // A password built from the phone number is guessable from the username.
    if (
      digits &&
      (password.includes(digits) || password.includes(digits.slice(-6)))
    ) {
      return 'Password must not contain the phone number';
    }
  }

  return null;
}

/** Throwing variant used by the service layer. */
export function assertPasswordStrength(
  password: string,
  phoneNumber?: string
): void {
  const issue = getPasswordStrengthIssue(password, phoneNumber);
  if (issue) {
    throw new BusinessError('WEAK_PASSWORD', { message: issue });
  }
}
