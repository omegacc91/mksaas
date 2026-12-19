/**
 * Phone-number registration / verification module.
 *
 * NOTE: `src/lib/auth.ts` must import from the concrete files
 * (`./sms-code-service`, `./phone`, `./sms`) rather than from this barrel,
 * because `user-auth-service` imports `auth` back — going through the barrel
 * would close an import cycle.
 */
export { phoneAuthConfig, passwordPolicy } from './config';
export {
  BusinessError,
  isBusinessError,
  PhoneAuthErrorCode,
  PHONE_AUTH_ERROR_MESSAGES,
} from './errors';
export { signPhoneAuthToken, verifyPhoneAuthToken } from './jwt';
export {
  assertPasswordStrength,
  getPasswordStrengthIssue,
  hashPassword,
  verifyPassword,
} from './password';
export {
  assertValidPhoneNumber,
  getTempEmail,
  isTempEmail,
  isValidPhoneNumber,
  maskPhoneNumber,
  normalizePhoneNumber,
} from './phone';
export { fail, fromError, ok } from './result';
export type { ActionResult, FailureResult, SuccessResult } from './result';
export {
  parseDto,
  phoneNumberSchema,
  registerDto,
  sendSmsCodeDto,
  smsCodeSchema,
  smsPurposeSchema,
} from './dto';
export type { RegisterInput, SendSmsCodeInput } from './dto';
export { sendSmsCode, type SendSmsParams, type SmsPurpose } from './sms';
export {
  persistAndSend,
  purgeExpiredCodes,
  sendCode,
  verifyCode,
  type SendCodeInput,
  type SendCodeResult,
} from './sms-code-service';
export {
  findUserByPhoneNumber,
  registerWithPhone,
  type RegisterWithPhoneInput,
  type RegisterWithPhoneResult,
} from './user-auth-service';
