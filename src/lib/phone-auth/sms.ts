import { phoneAuthConfig } from './config';
import { maskPhoneNumber } from './phone';

/**
 * SMS delivery.
 *
 * Only a debug "console" provider is implemented: the code is printed to the
 * server log so the flow can be exercised end to end without an SMS gateway
 * account. To go live, add a branch on `SMS_PROVIDER` and call the real gateway
 * here — nothing else in the module needs to change, because every caller goes
 * through `sendSmsCode`.
 */

export type SmsPurpose = 'register' | 'reset_password' | 'phone_sign_in';

export interface SendSmsParams {
  phoneNumber: string;
  code: string;
  purpose: SmsPurpose;
}

const PURPOSE_LABEL: Record<SmsPurpose, string> = {
  register: '注册',
  reset_password: '重置密码',
  phone_sign_in: '登录验证',
};

export async function sendSmsCode(params: SendSmsParams): Promise<void> {
  const provider = process.env.SMS_PROVIDER || 'console';

  if (provider !== 'console') {
    // Fail loudly rather than silently dropping a real user's code.
    throw new Error(
      `SMS_PROVIDER="${provider}" is not implemented yet; only "console" is available`
    );
  }

  const masked = maskPhoneNumber(params.phoneNumber);

  if (!phoneAuthConfig.debugPrintCode) {
    console.log(`[sms] code dispatched to ${masked} (${params.purpose})`);
    return;
  }

  // Printed in a fixed format so it is easy to grep out of a dev log.
  console.log(
    [
      '',
      '┌──────────────────────────────────────────────┐',
      `│ [sms:console] ${PURPOSE_LABEL[params.purpose]}验证码`,
      `│ phone : ${masked}`,
      `│ code  : ${params.code}`,
      `│ ttl   : ${phoneAuthConfig.expiresIn}s`,
      '└──────────────────────────────────────────────┘',
      '',
    ].join('\n')
  );
}
