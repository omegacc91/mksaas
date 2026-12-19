/**
 * Business error codes for the phone-number registration / verification flow.
 *
 * The names deliberately mirror `PHONE_NUMBER_ERROR_CODES` from Better Auth's
 * `phoneNumber` plugin (`better-auth/plugins/phone-number`) so that a client can
 * handle errors coming from either the plugin endpoints or our own endpoints
 * with a single switch.
 */
export const PhoneAuthErrorCode = {
  /** Not a valid mobile number */
  INVALID_PHONE_NUMBER: 'INVALID_PHONE_NUMBER',
  /** The phone number is already bound to an account */
  PHONE_ALREADY_REGISTERED: 'PHONE_ALREADY_REGISTERED',
  /** No account is bound to this phone number */
  PHONE_NOT_REGISTERED: 'PHONE_NOT_REGISTERED',
  /** No verification code was ever sent to this phone number */
  CODE_NOT_FOUND: 'CODE_NOT_FOUND',
  /** The verification code has expired */
  CODE_EXPIRED: 'CODE_EXPIRED',
  /** The verification code was already consumed */
  CODE_ALREADY_USED: 'CODE_ALREADY_USED',
  /** The submitted verification code does not match */
  INVALID_CODE: 'INVALID_CODE',
  /** Too many wrong attempts, the code has been invalidated */
  TOO_MANY_ATTEMPTS: 'TOO_MANY_ATTEMPTS',
  /** Requested again before the resend cooldown elapsed */
  SEND_TOO_FREQUENT: 'SEND_TOO_FREQUENT',
  /** Per-phone or per-IP sending quota exhausted */
  SEND_LIMIT_EXCEEDED: 'SEND_LIMIT_EXCEEDED',
  /** Password does not satisfy the strength policy */
  WEAK_PASSWORD: 'WEAK_PASSWORD',
  /** Request body failed DTO validation */
  VALIDATION_FAILED: 'VALIDATION_FAILED',
  /** Registration failed while creating the account */
  REGISTRATION_FAILED: 'REGISTRATION_FAILED',
  /** Anything else */
  UNEXPECTED_ERROR: 'UNEXPECTED_ERROR',
} as const;

export type PhoneAuthErrorCode =
  (typeof PhoneAuthErrorCode)[keyof typeof PhoneAuthErrorCode];

/**
 * HTTP status each error code maps to when surfaced through a route handler.
 */
const ERROR_HTTP_STATUS: Record<PhoneAuthErrorCode, number> = {
  INVALID_PHONE_NUMBER: 400,
  PHONE_ALREADY_REGISTERED: 409,
  PHONE_NOT_REGISTERED: 404,
  CODE_NOT_FOUND: 400,
  CODE_EXPIRED: 400,
  CODE_ALREADY_USED: 400,
  INVALID_CODE: 400,
  TOO_MANY_ATTEMPTS: 429,
  SEND_TOO_FREQUENT: 429,
  SEND_LIMIT_EXCEEDED: 429,
  WEAK_PASSWORD: 400,
  VALIDATION_FAILED: 400,
  REGISTRATION_FAILED: 500,
  UNEXPECTED_ERROR: 500,
};

/**
 * Human readable messages. `zh` is what the UI shows, `en` is what the API
 * returns in the `error` field so that logs stay greppable in ASCII.
 */
export const PHONE_AUTH_ERROR_MESSAGES: Record<
  PhoneAuthErrorCode,
  { en: string; zh: string }
> = {
  INVALID_PHONE_NUMBER: {
    en: 'Invalid phone number',
    zh: '手机号格式不正确',
  },
  PHONE_ALREADY_REGISTERED: {
    en: 'Phone number already registered',
    zh: '该手机号已注册',
  },
  PHONE_NOT_REGISTERED: {
    en: 'Phone number is not registered',
    zh: '该手机号未注册',
  },
  CODE_NOT_FOUND: {
    en: 'Verification code not found, please request a new one',
    zh: '验证码不存在，请重新获取',
  },
  CODE_EXPIRED: {
    en: 'Verification code expired, please request a new one',
    zh: '验证码已过期，请重新获取',
  },
  CODE_ALREADY_USED: {
    en: 'Verification code already used',
    zh: '验证码已被使用',
  },
  INVALID_CODE: {
    en: 'Invalid verification code',
    zh: '验证码错误',
  },
  TOO_MANY_ATTEMPTS: {
    en: 'Too many incorrect attempts, please request a new code',
    zh: '验证码错误次数过多，请重新获取',
  },
  SEND_TOO_FREQUENT: {
    en: 'Please wait before requesting another code',
    zh: '发送过于频繁，请稍后再试',
  },
  SEND_LIMIT_EXCEEDED: {
    en: 'Too many codes requested, please try again later',
    zh: '验证码请求次数已达上限，请稍后再试',
  },
  WEAK_PASSWORD: {
    en: 'Password is too weak',
    zh: '密码强度不足',
  },
  VALIDATION_FAILED: {
    en: 'Invalid request parameters',
    zh: '请求参数校验失败',
  },
  REGISTRATION_FAILED: {
    en: 'Registration failed',
    zh: '注册失败',
  },
  UNEXPECTED_ERROR: {
    en: 'Something went wrong',
    zh: '服务器开小差了',
  },
};

interface BusinessErrorOptions {
  /** Override the default message */
  message?: string;
  /** Override the default HTTP status */
  status?: number;
  /** Extra machine readable context, e.g. `{ retryAfter: 42 }` */
  details?: Record<string, unknown>;
}

/**
 * The single error type thrown across the phone-auth module.
 *
 * Throwing this instead of returning ad-hoc objects lets the global handler in
 * `src/lib/safe-action.ts` (server actions) and the route handlers under
 * `src/app/api/phone-auth` (HTTP) translate failures uniformly.
 */
export class BusinessError extends Error {
  readonly code: PhoneAuthErrorCode;
  readonly status: number;
  readonly details?: Record<string, unknown>;

  constructor(code: PhoneAuthErrorCode, options: BusinessErrorOptions = {}) {
    super(options.message ?? PHONE_AUTH_ERROR_MESSAGES[code].en);
    this.name = 'BusinessError';
    this.code = code;
    this.status = options.status ?? ERROR_HTTP_STATUS[code];
    this.details = options.details;
  }

  /** Localized message for the given locale, falling back to English. */
  getMessage(locale: 'en' | 'zh' = 'en'): string {
    return PHONE_AUTH_ERROR_MESSAGES[this.code][locale];
  }
}

/** Type guard so callers can distinguish business failures from crashes. */
export function isBusinessError(error: unknown): error is BusinessError {
  return error instanceof BusinessError;
}
