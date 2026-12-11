/**
 * Runtime tunables for the phone-auth flow.
 *
 * Everything is read from the environment on each access (not at module load) so
 * that tests can override values between cases, and so a missing `.env` degrades
 * to safe defaults instead of crashing the import.
 */

function intFromEnv(name: string, fallback: number): number {
  const raw = process.env[name];
  if (!raw) return fallback;
  const parsed = Number.parseInt(raw, 10);
  return Number.isFinite(parsed) && parsed > 0 ? parsed : fallback;
}

function boolFromEnv(name: string, fallback: boolean): boolean {
  const raw = process.env[name];
  if (raw === undefined || raw === '') return fallback;
  return raw === 'true' || raw === '1';
}

export const phoneAuthConfig = {
  /** Length of the numeric verification code */
  get codeLength(): number {
    return intFromEnv('SMS_CODE_LENGTH', 6);
  },
  /** How long a code stays valid, in seconds */
  get expiresIn(): number {
    return intFromEnv('SMS_CODE_EXPIRES_IN', 300);
  },
  /** Wrong attempts allowed before the code is invalidated */
  get maxAttempts(): number {
    return intFromEnv('SMS_CODE_MAX_ATTEMPTS', 3);
  },
  /** Minimum seconds between two sends to the same phone number */
  get resendCooldown(): number {
    return intFromEnv('SMS_RESEND_COOLDOWN', 60);
  },
  /** Maximum sends per phone number per hour */
  get maxPerHourPerPhone(): number {
    return intFromEnv('SMS_MAX_PER_HOUR_PER_PHONE', 5);
  },
  /** Maximum sends per IP per day */
  get maxPerDayPerIp(): number {
    return intFromEnv('SMS_MAX_PER_DAY_PER_IP', 20);
  },
  /** Print the code to the server console instead of calling a real gateway */
  get debugPrintCode(): boolean {
    return boolFromEnv('SMS_DEBUG_PRINT_CODE', true);
  },
  /** Lifetime of the JWT handed back on registration, in seconds */
  get jwtExpiresIn(): number {
    return intFromEnv('PHONE_AUTH_JWT_EXPIRES_IN', 60 * 60 * 24 * 7);
  },
};

/** Password policy shared by the DTO layer and the service layer. */
export const passwordPolicy = {
  minLength: 8,
  maxLength: 64,
  /** Must contain at least one letter and one digit */
  requireLetterAndDigit: true,
} as const;

/** Reject the passwords that show up in every breach list. */
export const COMMON_WEAK_PASSWORDS = [
  'password',
  'password1',
  'passw0rd',
  '123456',
  '12345678',
  '123456789',
  '1234567890',
  'qwerty123',
  'abc12345',
  'a1234567',
  'admin123',
  'iloveyou',
] as const;
