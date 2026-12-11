import { z } from 'zod';
import { passwordPolicy, phoneAuthConfig } from './config';
import { getPasswordStrengthIssue } from './password';
import { isValidPhoneNumber, normalizePhoneNumber } from './phone';

/**
 * Input validation for the phone-auth endpoints.
 *
 * Zod is already the project's validation layer (see the `.schema(...)` calls in
 * `src/actions/`), so these are plain Zod schemas rather than a separate DTO
 * framework. Each schema normalizes as it validates: after a successful parse
 * `phoneNumber` is always E.164.
 */

/** Accepts local formats, outputs E.164 (`+8613800138000`). */
export const phoneNumberSchema = z
  .string()
  .trim()
  .min(1, '手机号不能为空')
  .refine((value) => isValidPhoneNumber(value), {
    message: '手机号格式不正确，请输入有效的手机号',
  })
  .transform((value) => normalizePhoneNumber(value)!);

/** Fixed-length numeric code. */
export const smsCodeSchema = z
  .string()
  .trim()
  .refine(
    (value) => new RegExp(`^\\d{${phoneAuthConfig.codeLength}}$`).test(value),
    {
      message: `验证码必须是 ${phoneAuthConfig.codeLength} 位数字`,
    }
  );

/**
 * Password with strength rules: length bounds, must mix letters and digits,
 * must not be a common password, must not embed the phone number.
 */
export const passwordSchema = z
  .string()
  .min(passwordPolicy.minLength, `密码至少 ${passwordPolicy.minLength} 位`)
  .max(passwordPolicy.maxLength, `密码最多 ${passwordPolicy.maxLength} 位`)
  .refine((value) => getPasswordStrengthIssue(value) === null, {
    message: '密码需同时包含字母和数字，且不能是常见弱密码',
  });

/** Purposes a caller may request a code for. */
export const smsPurposeSchema = z.enum(['register', 'reset_password']);

export type SmsPurposeInput = z.infer<typeof smsPurposeSchema>;

/**
 * POST /api/phone-auth/send-code
 */
export const sendSmsCodeDto = z.object({
  phoneNumber: phoneNumberSchema,
  purpose: smsPurposeSchema.default('register'),
});

export type SendSmsCodeInput = z.infer<typeof sendSmsCodeDto>;

/**
 * POST /api/phone-auth/register
 *
 * `password` is re-checked against the phone number here (not only in
 * `passwordSchema`) because a password derived from the number being registered
 * is the most common weak choice.
 */
export const registerDto = z
  .object({
    phoneNumber: phoneNumberSchema,
    code: smsCodeSchema,
    password: passwordSchema,
    confirmPassword: z.string().trim().optional(),
    name: z.string().trim().min(1).max(50).optional(),
  })
  .refine(
    (value) =>
      !value.confirmPassword || value.confirmPassword === value.password,
    {
      message: '两次输入的密码不一致',
      path: ['confirmPassword'],
    }
  )
  .refine(
    (value) =>
      getPasswordStrengthIssue(value.password, value.phoneNumber) === null,
    {
      message: '密码不能包含手机号',
      path: ['password'],
    }
  );

export type RegisterInput = z.infer<typeof registerDto>;

/**
 * Parse with a Zod schema and convert failures into the project's
 * `{ success, error }` envelope instead of throwing a `ZodError` at the caller.
 */
export function parseDto<T extends z.ZodType>(
  schema: T,
  input: unknown
): { success: true; data: z.infer<T> } | { success: false; error: string } {
  const result = schema.safeParse(input);
  if (result.success) {
    return { success: true, data: result.data };
  }

  const first = result.error.issues[0];
  const path = first?.path?.length ? `${first.path.join('.')}: ` : '';
  return {
    success: false,
    error: `${path}${first?.message ?? '请求参数校验失败'}`,
  };
}
