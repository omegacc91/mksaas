import { BusinessError } from './errors';

/**
 * Phone number handling.
 *
 * Numbers are stored and compared in E.164 form (`+8613800138000`) because that
 * is the format Better Auth's `phoneNumber` plugin documents and because it makes
 * the unique index on `user.phone_number` reliable. Users may type any of the
 * common local variants.
 */

/** Country code applied to bare national numbers. Override with `PHONE_COUNTRY_CODE`. */
export function getCountryCode(): string {
  return process.env.PHONE_COUNTRY_CODE || '86';
}

/** Strip every character that is not a digit or a leading `+`. */
function stripSeparators(input: string): string {
  return input.replace(/[^\d+]/g, '');
}

/**
 * Normalize a user supplied phone number to E.164.
 *
 * Accepts `13800138000`, `+8613800138000`, `8613800138000`, `138 0013 8000`,
 * `138-0013-8000`. Returns `null` when the value cannot be a valid number.
 */
export function normalizePhoneNumber(input: string): string | null {
  const stripped = stripSeparators(input.trim());
  if (!stripped) return null;

  const countryCode = getCountryCode();
  let national: string;

  if (stripped.startsWith('+')) {
    // Already E.164: only numbers from the configured country are accepted,
    // because the strength/format rules below are country specific.
    if (!stripped.startsWith(`+${countryCode}`)) return null;
    national = stripped.slice(countryCode.length + 1);
  } else if (stripped.startsWith(countryCode) && stripped.length > 11) {
    national = stripped.slice(countryCode.length);
  } else {
    national = stripped;
  }

  // Mainland China mobile numbers: 11 digits, starting with 1, second digit 3-9.
  if (!/^1[3-9]\d{9}$/.test(national)) return null;

  return `+${countryCode}${national}`;
}

/** True when the input normalizes to a valid E.164 number. */
export function isValidPhoneNumber(input: string): boolean {
  return normalizePhoneNumber(input) !== null;
}

/**
 * Normalize or throw. Used at the service boundary where a bad number is a
 * caller error rather than a `false` return value.
 */
export function assertValidPhoneNumber(input: string): string {
  const normalized = normalizePhoneNumber(input);
  if (!normalized) {
    throw new BusinessError('INVALID_PHONE_NUMBER');
  }
  return normalized;
}

/**
 * Mask a phone number for logs: `+8613800138000` -> `+86138****8000`.
 * Never log a full phone number.
 */
export function maskPhoneNumber(phoneNumber: string): string {
  const digits = phoneNumber.replace(/\D/g, '');
  if (digits.length < 7) return '***';
  const prefix = phoneNumber.startsWith('+') ? `+${getCountryCode()}` : '';
  const national = digits.startsWith(getCountryCode())
    ? digits.slice(getCountryCode().length)
    : digits;
  return `${prefix}${national.slice(0, 3)}****${national.slice(-4)}`;
}

/**
 * Derive the placeholder email used to create a phone-only account.
 *
 * `user.email` is `NOT NULL UNIQUE` in this schema, so a phone registration has
 * to occupy an email slot. `.invalid` is reserved by RFC 2606 and can never be
 * delivered to, which keeps Better Auth (and the newsletter hook) from treating
 * it as a real address.
 *
 * The input is normalized first because Better Auth's `phoneNumber` plugin calls
 * this with the raw request value: without normalization `13600136000` and
 * `+8613600136000` would derive two different placeholder emails for the same
 * person, and the UNIQUE constraint on `user.email` could not stop the duplicate.
 */
export function getTempEmail(phoneNumber: string): string {
  const normalized = normalizePhoneNumber(phoneNumber) ?? phoneNumber;
  const digits = normalized.replace(/\D/g, '');
  return `${digits}@phone.invalid`;
}

/** True when an email is one of our phone-derived placeholders. */
export function isTempEmail(email: string | null | undefined): boolean {
  return !!email && email.endsWith('@phone.invalid');
}
