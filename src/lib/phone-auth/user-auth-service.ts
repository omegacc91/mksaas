import { getDb } from '@/db';
import { user } from '@/db/schema';
// Imported from the concrete module (not the barrel) on purpose: `src/lib/auth.ts`
// imports this package's sms service, so a barrel that also re-exported this file
// would create an import cycle.
import { auth } from '@/lib/auth';
import { eq } from 'drizzle-orm';
import { BusinessError } from './errors';
import { signPhoneAuthToken } from './jwt';
import { assertPasswordStrength } from './password';
import { assertValidPhoneNumber, getTempEmail, maskPhoneNumber } from './phone';
import { verifyCode } from './sms-code-service';

/**
 * Registration service (步骤 8).
 *
 * Flow: verify code -> reject an already-registered number -> re-check password
 * strength -> create the account (Better Auth hashes the password) -> bind the
 * phone number -> issue a token.
 *
 * The account is created through `auth.api.signUpEmail` rather than a raw insert
 * for three reasons: the password ends up in the same hash format every other
 * login path expects, the `databaseHooks.user.create.after` side effects (gift
 * credits, monthly credits) still run, and a session is issued in the same call.
 */

/** Postgres `unique_violation`, which node-postgres surfaces as `code: '23505'`. */
function isUniqueViolation(error: unknown): boolean {
  return (
    typeof error === 'object' &&
    error !== null &&
    (error as { code?: unknown }).code === '23505'
  );
}

export interface RegisterWithPhoneInput {
  phoneNumber: string;
  code: string;
  password: string;
  name?: string;
}

export interface RegisterWithPhoneResult {
  user: {
    id: string;
    phoneNumber: string;
    name: string;
    createdAt: string;
  };
  /**
   * Better Auth session token. This is the credential the rest of the app uses
   * (`getSession()`, `userActionClient`, the middleware). `null` when Better Auth
   * decided not to start a session.
   */
  token: string | null;
  /** Self-contained JWT for cookie-less API clients. */
  jwt: string;
}

export async function registerWithPhone(
  input: RegisterWithPhoneInput
): Promise<RegisterWithPhoneResult> {
  const phoneNumber = assertValidPhoneNumber(input.phoneNumber);

  // 1. 验证码校验 — also marks the code as consumed on success.
  await verifyCode({ phoneNumber, code: input.code, purpose: 'register' });

  const db = await getDb();

  // 2. 判断手机号是否已注册.
  const [existingByPhone] = await db
    .select({ id: user.id })
    .from(user)
    .where(eq(user.phoneNumber, phoneNumber))
    .limit(1);
  if (existingByPhone) {
    throw new BusinessError('PHONE_ALREADY_REGISTERED');
  }

  // `user.email` is NOT NULL UNIQUE, so the phone-derived placeholder occupies an
  // email slot. If it is taken the number was registered before the phone column
  // existed, which must not silently overwrite that account.
  const tempEmail = getTempEmail(phoneNumber);
  const [existingByEmail] = await db
    .select({ id: user.id })
    .from(user)
    .where(eq(user.email, tempEmail))
    .limit(1);
  if (existingByEmail) {
    throw new BusinessError('PHONE_ALREADY_REGISTERED');
  }

  // 3. 密码校验 — the DTO already ran this, re-run it here so the service is safe
  //    when called directly (scripts, tests, other actions) and so the rule that
  //    a password must not embed the phone number can be applied.
  assertPasswordStrength(input.password, phoneNumber);

  // 4 + 5. 密码加密 + 保存用户 (handled inside Better Auth).
  let createdUserId: string;
  let sessionToken: string | null;
  try {
    const result = await auth.api.signUpEmail({
      body: {
        email: tempEmail,
        password: input.password,
        name: input.name?.trim() || phoneNumber,
      },
    });
    createdUserId = result.user.id;
    sessionToken = result.token;
  } catch (error) {
    // Log the real cause server-side, return a generic code to the client.
    console.error('[phone-auth] registration failed:', error);
    throw new BusinessError('REGISTRATION_FAILED');
  }

  // Bind the verified phone number to the freshly created account.
  try {
    await db
      .update(user)
      .set({
        phoneNumber,
        phoneNumberVerified: true,
        updatedAt: new Date(),
      })
      .where(eq(user.id, createdUserId));
  } catch (error) {
    // Two registrations can both pass the duplicate check above; the unique index
    // on `user.phone_number` decides the loser. Roll the orphaned account back so
    // it cannot linger with a placeholder email and no phone number — every FK to
    // `user.id` is ON DELETE CASCADE, so one delete also clears the session,
    // account and credit rows that signUpEmail and onCreateUser created.
    if (isUniqueViolation(error)) {
      try {
        await db.delete(user).where(eq(user.id, createdUserId));
      } catch (rollbackError) {
        console.error(
          `[phone-auth] could not roll back orphaned user=${createdUserId}:`,
          rollbackError
        );
      }
      throw new BusinessError('PHONE_ALREADY_REGISTERED');
    }
    throw error;
  }

  // 6. 生成 JWT.
  const jwt = await signPhoneAuthToken({
    sub: createdUserId,
    phoneNumber,
    scope: 'phone-registration',
  });

  console.log(
    `[phone-auth] registered user=${createdUserId} phone=${maskPhoneNumber(phoneNumber)}`
  );

  return {
    user: {
      id: createdUserId,
      phoneNumber,
      name: input.name?.trim() || phoneNumber,
      createdAt: new Date().toISOString(),
    },
    token: sessionToken,
    jwt,
  };
}

/** Look up an account by phone number, or `null` when there is none. */
export async function findUserByPhoneNumber(phoneNumber: string) {
  const normalized = assertValidPhoneNumber(phoneNumber);
  const db = await getDb();
  const [row] = await db
    .select({
      id: user.id,
      name: user.name,
      phoneNumber: user.phoneNumber,
      phoneNumberVerified: user.phoneNumberVerified,
      createdAt: user.createdAt,
    })
    .from(user)
    .where(eq(user.phoneNumber, normalized))
    .limit(1);
  return row ?? null;
}
