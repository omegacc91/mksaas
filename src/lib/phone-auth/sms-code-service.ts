import { randomUUID } from 'node:crypto';
import { getDb } from '@/db';
import { smsCode } from '@/db/schema';
import {
  generateRandomString,
  hashPassword,
  verifyPassword,
} from 'better-auth/crypto';
import { type SQL, and, desc, eq, gt, gte, isNull, sql } from 'drizzle-orm';
import { phoneAuthConfig } from './config';
import { BusinessError } from './errors';
import { assertValidPhoneNumber, maskPhoneNumber } from './phone';
import { type SmsPurpose, sendSmsCode } from './sms';

/**
 * Verification-code service (步骤 7).
 *
 * `sms_code` is where this module's OTPs live, hashed. Both entry points go
 * through here: our own register flow (`sendCode` -> `verifyCode`) and Better
 * Auth's `phoneNumber` plugin, which generates the code itself and hands it to
 * `persistAndSend` / `verifyCode` from `src/lib/auth.ts`.
 *
 * Two limits are enforced in *different* places, so they do not stack the way a
 * single funnel would:
 *
 * - **Rate limits** (resend cooldown, per-phone hourly, per-IP daily) live in
 *   `sendCode` only — i.e. on POST /api/phone-auth/send-code. The plugin calls
 *   `persistAndSend` directly and instead gets its own 10 req/min limit on
 *   `/phone-number*`.
 * - **Attempt limits** live in `verifyCode`, which covers both paths *except*
 *   `/phone-number/reset-password`: that endpoint verifies against the plugin's
 *   own `verification` row.
 *
 * Codes are stored **hashed** here, so a leak of `sms_code` hands an attacker
 * nothing usable, and the plain-text value is unrecoverable from the row — which
 * is why the debug print happens at send time, not later. Be aware the plugin
 * still keeps a plain-text copy of the code it generated in the `verification`
 * table for the lifetime of the OTP; that row is Better Auth's, not ours.
 */

const REGISTER_PURPOSES: SmsPurpose[] = [
  'register',
  'reset_password',
  'phone_sign_in',
];

function purposeOf(value: string | undefined): SmsPurpose {
  return (REGISTER_PURPOSES as string[]).includes(value ?? '')
    ? (value as SmsPurpose)
    : 'register';
}

async function countCodes(where: SQL): Promise<number> {
  const db = await getDb();
  const rows = await db
    .select({ count: sql<number>`count(*)::int` })
    .from(smsCode)
    .where(where);
  return Number(rows[0]?.count ?? 0);
}

export interface SendCodeInput {
  phoneNumber: string;
  purpose?: SmsPurpose;
  ipAddress?: string | null;
  userAgent?: string | null;
}

export interface SendCodeResult {
  /** Seconds until the code expires */
  expiresIn: number;
  /** Seconds the caller must wait before requesting again */
  resendAfter: number;
}

/**
 * Validate the phone number, apply rate limits, generate + persist a code and
 * hand it to the SMS sender.
 */
export async function sendCode(input: SendCodeInput): Promise<SendCodeResult> {
  const phoneNumber = assertValidPhoneNumber(input.phoneNumber);
  const purpose = purposeOf(input.purpose);
  const db = await getDb();
  const now = new Date();

  const { resendCooldown, maxPerHourPerPhone, maxPerDayPerIp, expiresIn } =
    phoneAuthConfig;

  // 1. Resend cooldown — looked at across all purposes so that alternating
  //    purposes cannot be used to bypass the cooldown.
  const [latest] = await db
    .select({ createdAt: smsCode.createdAt })
    .from(smsCode)
    .where(eq(smsCode.phoneNumber, phoneNumber))
    .orderBy(desc(smsCode.createdAt))
    .limit(1);

  if (latest) {
    const elapsed =
      (now.getTime() - new Date(latest.createdAt).getTime()) / 1000;
    if (elapsed < resendCooldown) {
      const retryAfter = Math.ceil(resendCooldown - elapsed);
      throw new BusinessError('SEND_TOO_FREQUENT', {
        message: `请 ${retryAfter} 秒后再获取验证码`,
        details: { retryAfter },
      });
    }
  }

  // 2. Per-phone hourly quota.
  const hourAgo = new Date(now.getTime() - 60 * 60 * 1000);
  const sentThisHour = await countCodes(
    and(
      eq(smsCode.phoneNumber, phoneNumber),
      gte(smsCode.createdAt, hourAgo)
    ) as SQL
  );
  if (sentThisHour >= maxPerHourPerPhone) {
    throw new BusinessError('SEND_LIMIT_EXCEEDED', {
      message: `同一手机号每小时最多发送 ${maxPerHourPerPhone} 条验证码`,
    });
  }

  // 3. Per-IP daily quota — stops one host from spraying many numbers.
  if (input.ipAddress) {
    const dayAgo = new Date(now.getTime() - 24 * 60 * 60 * 1000);
    const sentByIp = await countCodes(
      and(
        eq(smsCode.ipAddress, input.ipAddress),
        gte(smsCode.createdAt, dayAgo)
      ) as SQL
    );
    if (sentByIp >= maxPerDayPerIp) {
      throw new BusinessError('SEND_LIMIT_EXCEEDED', {
        message: '当前网络请求验证码次数过多，请稍后再试',
      });
    }
  }

  const code = generateRandomString(phoneAuthConfig.codeLength, '0-9');
  return persistAndSend({
    phoneNumber,
    code,
    purpose,
    ipAddress: input.ipAddress ?? null,
    userAgent: input.userAgent ?? null,
  });
}

/**
 * Store an already-generated code and dispatch it.
 *
 * Exposed separately because Better Auth's plugin generates the code itself and
 * hands it to us through the `sendOTP` callback.
 */
export async function persistAndSend(params: {
  phoneNumber: string;
  code: string;
  purpose: SmsPurpose;
  ipAddress?: string | null;
  userAgent?: string | null;
}): Promise<SendCodeResult> {
  const phoneNumber = assertValidPhoneNumber(params.phoneNumber);
  const db = await getDb();
  const now = new Date();
  const expiresAt = new Date(now.getTime() + phoneAuthConfig.expiresIn * 1000);

  // Only one live code per phone + purpose: a new send supersedes the old one,
  // otherwise an attacker who observed an earlier SMS could still redeem it.
  await db
    .delete(smsCode)
    .where(
      and(
        eq(smsCode.phoneNumber, phoneNumber),
        eq(smsCode.purpose, params.purpose),
        isNull(smsCode.usedAt)
      )
    );

  await db.insert(smsCode).values({
    id: randomUUID(),
    phoneNumber,
    codeHash: await hashPassword(params.code),
    purpose: params.purpose,
    expiresAt,
    attempts: 0,
    maxAttempts: phoneAuthConfig.maxAttempts,
    ipAddress: params.ipAddress ?? null,
    userAgent: params.userAgent ?? null,
    createdAt: now,
  });

  console.log(
    `[phone-auth] code issued to ${maskPhoneNumber(phoneNumber)} purpose=${params.purpose}`
  );

  await sendSmsCode({
    phoneNumber,
    code: params.code,
    purpose: params.purpose,
  });

  return {
    expiresIn: phoneAuthConfig.expiresIn,
    resendAfter: phoneAuthConfig.resendCooldown,
  };
}

export interface VerifyCodeInput {
  phoneNumber: string;
  code: string;
  purpose?: SmsPurpose;
}

/**
 * Check a submitted code and, on success, mark it consumed.
 *
 * Throws a `BusinessError` carrying the precise reason (expired / already used /
 * wrong / too many attempts) so the caller can surface an actionable message.
 * The attempt counter is incremented **before** the comparison, so a crash
 * between the two cannot be used to get unlimited guesses.
 */
export async function verifyCode(input: VerifyCodeInput): Promise<true> {
  const phoneNumber = assertValidPhoneNumber(input.phoneNumber);
  const purpose = purposeOf(input.purpose);
  const db = await getDb();
  const now = new Date();

  const [record] = await db
    .select()
    .from(smsCode)
    .where(
      and(eq(smsCode.phoneNumber, phoneNumber), eq(smsCode.purpose, purpose))
    )
    .orderBy(desc(smsCode.createdAt))
    .limit(1);

  if (!record) {
    throw new BusinessError('CODE_NOT_FOUND');
  }
  if (record.usedAt) {
    throw new BusinessError('CODE_ALREADY_USED');
  }
  if (new Date(record.expiresAt).getTime() < now.getTime()) {
    throw new BusinessError('CODE_EXPIRED');
  }

  const maxAttempts = record.maxAttempts || phoneAuthConfig.maxAttempts;
  if (record.attempts >= maxAttempts) {
    throw new BusinessError('TOO_MANY_ATTEMPTS');
  }

  const attempts = record.attempts + 1;
  await db.update(smsCode).set({ attempts }).where(eq(smsCode.id, record.id));

  const matched = await verifyPassword({
    hash: record.codeHash,
    password: input.code,
  });
  if (!matched) {
    const remaining = maxAttempts - attempts;
    throw new BusinessError(
      remaining > 0 ? 'INVALID_CODE' : 'TOO_MANY_ATTEMPTS',
      {
        details: { remainingAttempts: Math.max(remaining, 0) },
        ...(remaining > 0
          ? { message: `验证码错误，还可尝试 ${remaining} 次` }
          : {}),
      }
    );
  }

  await db
    .update(smsCode)
    .set({ usedAt: now })
    .where(eq(smsCode.id, record.id));

  console.log(
    `[phone-auth] code verified for ${maskPhoneNumber(phoneNumber)} purpose=${purpose}`
  );

  return true;
}

/**
 * Delete codes that expired more than a day ago.
 *
 * Wired to nothing yet — call it from a cron route if the table grows. Exported
 * so the cleanup path is testable.
 */
export async function purgeExpiredCodes(): Promise<number> {
  const db = await getDb();
  const cutoff = new Date(Date.now() - 24 * 60 * 60 * 1000);
  const deleted = await db
    .delete(smsCode)
    .where(
      and(
        gt(smsCode.expiresAt, new Date(0)),
        sql`${smsCode.expiresAt} < ${cutoff}`
      )
    )
    .returning({ id: smsCode.id });
  return deleted.length;
}
