import { defaultMessages } from '@/i18n/messages';
import { routing } from '@/i18n/routing';
import EmailLayout from '@/mail/components/email-layout';
import type { BaseEmailProps } from '@/mail/types';
import { Heading, Link, Text } from '@react-email/components';
import { createTranslator } from 'use-intl/core';

interface SubscribeNewsletterProps extends BaseEmailProps {
  /**
   * Signed one-click unsubscribe link. Optional so the template still renders
   * in the react-email previewer and for callers that have no link to offer.
   */
  unsubscribeUrl?: string;
}

export default function SubscribeNewsletter({
  unsubscribeUrl,
  locale,
  messages,
}: SubscribeNewsletterProps) {
  const t = createTranslator({
    locale,
    messages,
    namespace: 'Mail.subscribeNewsletter',
  });

  return (
    <EmailLayout locale={locale} messages={messages}>
      <Heading className="text-xl">{t('subject')}</Heading>
      <Text>{t('body')}</Text>
      {unsubscribeUrl ? (
        <Text className="text-sm">
          {t('unsubscribeHint')}{' '}
          <Link href={unsubscribeUrl}>{t('unsubscribe')}</Link>
        </Text>
      ) : null}
    </EmailLayout>
  );
}

SubscribeNewsletter.PreviewProps = {
  locale: routing.defaultLocale,
  messages: defaultMessages,
  unsubscribeUrl: 'https://mksaas.com/unsubscribe?token=preview-token',
};
