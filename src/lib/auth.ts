import { websiteConfig } from '@/config/website';
import {
  addMonthlyFreeCredits,
  addRegisterGiftCredits,
} from '@/credits/credits';
import { getDb } from '@/db/index';
import { defaultMessages } from '@/i18n/messages';
import { LOCALE_COOKIE_NAME, routing } from '@/i18n/routing';
import { sendEmail } from '@/mail';
import { subscribe } from '@/newsletter';
import { type User, betterAuth } from 'better-auth';
import { drizzleAdapter } from 'better-auth/adapters/drizzle';
import { admin } from 'better-auth/plugins';
import { phoneNumber } from 'better-auth/plugins/phone-number';
import { parse as parseCookies } from 'cookie';
import type { Locale } from 'next-intl';
// Imported from the concrete modules rather than the `@/lib/phone-auth` barrel:
// `phone-auth/user-auth-service` imports `auth` back, so pulling the barrel here
// would close an import cycle. None of these four import `auth`.
import { phoneAuthConfig } from './phone-auth/config';
import { isBusinessError } from './phone-auth/errors';
import {
  getTempEmail,
  isValidPhoneNumber,
  normalizePhoneNumber,
} from './phone-auth/phone';
import { getClientIp } from './phone-auth/request-meta';
import { persistAndSend, verifyCode } from './phone-auth/sms-code-service';
import { getAllPricePlans } from './price-plan';
import { getBaseUrl, getUrlWithLocaleInCallbackUrl } from './urls/urls';

/**
 * Better Auth configuration
 *
 * docs:
 * https://mksaas.com/docs/auth
 * https://www.better-auth.com/docs/reference/options
 */
export const auth = betterAuth({
  baseURL: getBaseUrl(),
  appName: defaultMessages.Metadata.name,
  database: drizzleAdapter(await getDb(), {
    provider: 'pg', // or "mysql", "sqlite"
  }),
  session: {
    // https://www.better-auth.com/docs/concepts/session-management#cookie-cache
    cookieCache: {
      enabled: true,
      maxAge: 60 * 60, // Cache duration in seconds
    },
    // https://www.better-auth.com/docs/concepts/session-management#session-expiration
    expiresIn: 60 * 60 * 24 * 7,
    updateAge: 60 * 60 * 24,
    // https://www.better-auth.com/docs/concepts/session-management#session-freshness
    // https://www.better-auth.com/docs/concepts/users-accounts#authentication-requirements
    // disable freshness check for user deletion
    freshAge: 0 /* 60 * 60 * 24 */,
  },
  emailAndPassword: {
    enabled: true,
    // https://www.better-auth.com/docs/concepts/email#2-require-email-verification
    requireEmailVerification: false,
    // https://www.better-auth.com/docs/authentication/email-password#forget-password
    async sendResetPassword({ user, url }, request) {
      const locale = getLocaleFromRequest(request);
      const localizedUrl = getUrlWithLocaleInCallbackUrl(url, locale);

      await sendEmail({
        to: user.email,
        template: 'forgotPassword',
        context: {
          url: localizedUrl,
          name: user.name,
        },
        locale,
      });
    },
  },
  emailVerification: {
    // https://www.better-auth.com/docs/concepts/email#auto-signin-after-verification
    autoSignInAfterVerification: true,
    // https://www.better-auth.com/docs/authentication/email-password#require-email-verification
    sendVerificationEmail: async ({ user, url, token }, request) => {
      const locale = getLocaleFromRequest(request);
      const localizedUrl = getUrlWithLocaleInCallbackUrl(url, locale);

      await sendEmail({
        to: user.email,
        template: 'verifyEmail',
        context: {
          url: localizedUrl,
          name: user.name,
        },
        locale,
      });
    },
  },
  socialProviders: {
    // https://www.better-auth.com/docs/authentication/github
    github: {
      clientId: process.env.GITHUB_CLIENT_ID!,
      clientSecret: process.env.GITHUB_CLIENT_SECRET!,
    },
    // https://www.better-auth.com/docs/authentication/google
    google: {
      clientId: process.env.GOOGLE_CLIENT_ID!,
      clientSecret: process.env.GOOGLE_CLIENT_SECRET!,
    },
  },
  account: {
    // https://www.better-auth.com/docs/concepts/users-accounts#account-linking
    accountLinking: {
      enabled: true,
      trustedProviders: ['google', 'github'],
    },
  },
  user: {
    // https://www.better-auth.com/docs/concepts/database#extending-core-schema
    additionalFields: {
      customerId: {
        type: 'string',
        required: false,
      },
    },
    // https://www.better-auth.com/docs/concepts/users-accounts#delete-user
    deleteUser: {
      enabled: true,
    },
  },
  databaseHooks: {
    // https://www.better-auth.com/docs/concepts/database#database-hooks
    user: {
      create: {
        // The phoneNumber plugin writes `ctx.body.phoneNumber` verbatim into the
        // user row, so a client posting "13600136000" would sit next to
        // "+8613600136000" as a different account and defeat the unique index on
        // user.phone_number. Normalizing here covers every creation path, the
        // plugin's included, and is idempotent for already-E.164 values.
        before: async (user) => {
          const raw = (user as { phoneNumber?: unknown }).phoneNumber;
          if (typeof raw !== 'string') {
            return { data: user };
          }
          const normalized = normalizePhoneNumber(raw);
          if (!normalized || normalized === raw) {
            return { data: user };
          }
          return { data: { ...user, phoneNumber: normalized } };
        },
        after: async (user) => {
          await onCreateUser(user);
        },
      },
    },
  },
  plugins: [
    // https://www.better-auth.com/docs/plugins/admin
    // support user management, ban/unban user, manage user roles, etc.
    admin({
      // https://www.better-auth.com/docs/plugins/admin#default-ban-reason
      // defaultBanReason: 'Spamming',
      defaultBanExpiresIn: undefined,
      bannedUserMessage:
        'You have been banned from this application. Please contact support if you believe this is an error.',
    }),
    // https://www.better-auth.com/docs/plugins/phone-number
    // Adds POST /api/auth/phone-number/send-otp, /phone-number/verify,
    // /sign-in/phone-number, /phone-number/request-password-reset and
    // /phone-number/reset-password. The plugin declares the `phoneNumber` and
    // `phoneNumberVerified` user fields itself (unique / not client-writable), so
    // they are deliberately not repeated in `user.additionalFields` above.
    phoneNumber({
      otpLength: phoneAuthConfig.codeLength,
      expiresIn: phoneAuthConfig.expiresIn,
      allowedAttempts: phoneAuthConfig.maxAttempts,
      // Without this the plugin accepts any string, which would write junk into
      // the unique `user.phone_number` column.
      phoneNumberValidator: (value) => isValidPhoneNumber(value),
      // The plugin generates the code and hands it over. Routing it through our
      // service keeps the hashed `sms_code` row, the attempt limit and the single
      // SMS provider in force for these endpoints too. Note the plugin applies
      // its own limit (10 req/min on `/phone-number*`) — our stricter per-phone
      // cooldown and hourly/daily quotas only run on `sendCode`, i.e. on
      // POST /api/phone-auth/send-code.
      sendOTP: async ({ phoneNumber: value, code }, ctx) => {
        const headers = ctx?.request?.headers;
        await persistAndSend({
          phoneNumber: value,
          code,
          purpose: 'phone_sign_in',
          ipAddress: headers ? getClientIp(headers) : null,
          userAgent: headers?.get('user-agent') ?? null,
        });
      },
      // The plugin only takes a boolean and raises its own INVALID_OTP, so the
      // precise reason (expired / too many attempts / wrong code) is logged here
      // and stays client-visible only on /api/phone-auth/*.
      verifyOTP: async ({ phoneNumber: value, code }) => {
        try {
          await verifyCode({
            phoneNumber: value,
            code,
            purpose: 'phone_sign_in',
          });
          return true;
        } catch (error) {
          if (isBusinessError(error)) {
            console.warn(`[phone-auth] plugin OTP rejected: ${error.code}`);
            return false;
          }
          throw error;
        }
      },
      // `/phone-number/reset-password` verifies against the plugin's own
      // `verification` row rather than calling `verifyOTP`, so this is delivery
      // only; the matching `sms_code` row is reclaimed by `purgeExpiredCodes`.
      sendPasswordResetOTP: async ({ phoneNumber: value, code }, ctx) => {
        const headers = ctx?.request?.headers;
        await persistAndSend({
          phoneNumber: value,
          code,
          purpose: 'reset_password',
          ipAddress: headers ? getClientIp(headers) : null,
          userAgent: headers?.get('user-agent') ?? null,
        });
      },
      // A verified number with no existing account becomes a password-less
      // account. Reusing our own placeholder keeps the two registration paths
      // from colliding on the NOT NULL UNIQUE `user.email`.
      signUpOnVerification: {
        getTempEmail,
        // Match the name our own register flow defaults to, instead of the
        // plugin's default of echoing the raw request value back as the name.
        getTempName: (value) => normalizePhoneNumber(value) ?? value,
      },
    }),
  ],
  onAPIError: {
    // https://www.better-auth.com/docs/reference/options#onapierror
    errorURL: '/auth/error',
    onError: (error, ctx) => {
      console.error('auth error:', error);
    },
  },
});

/**
 * Gets the locale from a request by parsing the cookies
 * If no locale is found in the cookies, returns the default locale
 *
 * @param request - The request to get the locale from
 * @returns The locale from the request or the default locale
 */
export function getLocaleFromRequest(request?: Request): Locale {
  const cookies = parseCookies(request?.headers.get('cookie') ?? '');
  return (cookies[LOCALE_COOKIE_NAME] as Locale) ?? routing.defaultLocale;
}

/**
 * On create user hook
 *
 * @param user - The user to create
 */
async function onCreateUser(user: User) {
  // Auto subscribe user to newsletter after sign up if enabled in website config
  // Add a delay to avoid hitting Resend's 1 email per second limit
  if (
    user.email &&
    websiteConfig.newsletter.enable &&
    websiteConfig.newsletter.autoSubscribeAfterSignUp
  ) {
    // Delay newsletter subscription by 2 seconds to avoid rate limiting
    // This ensures the email verification email is sent first
    // Using 2 seconds instead of 1 to provide extra buffer for network delays
    setTimeout(async () => {
      try {
        const subscribed = await subscribe(user.email);
        if (!subscribed) {
          console.error(`Failed to subscribe user ${user.email} to newsletter`);
        } else {
          console.log(`User ${user.email} subscribed to newsletter`);
        }
      } catch (error) {
        console.error('Newsletter subscription error:', error);
      }
    }, 2000);
  }

  // Add register gift credits to the user if enabled in website config
  if (
    websiteConfig.credits.enableCredits &&
    websiteConfig.credits.registerGiftCredits.enable &&
    websiteConfig.credits.registerGiftCredits.amount > 0
  ) {
    try {
      await addRegisterGiftCredits(user.id);
      console.log(`added register gift credits for user ${user.id}`);
    } catch (error) {
      console.error('Register gift credits error:', error);
    }
  }

  // Add free monthly credits to the user if enabled in website config
  if (websiteConfig.credits.enableCredits) {
    const pricePlans = getAllPricePlans();
    // NOTICE: make sure the free plan is not disabled and has credits enabled
    const freePlan = pricePlans.find(
      (plan) => plan.isFree && !plan.disabled && plan.credits?.enable
    );
    if (freePlan) {
      try {
        await addMonthlyFreeCredits(user.id, freePlan.id);
        console.log(`added Free monthly credits for user ${user.id}`);
      } catch (error) {
        console.error('Free monthly credits error:', error);
      }
    }
  }
}
