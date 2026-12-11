import Container from '@/components/layout/container';
import { UnsubscribeFormCard } from '@/components/newsletter/unsubscribe-form-card';
import { Button } from '@/components/ui/button';
import {
  Card,
  CardDescription,
  CardFooter,
  CardHeader,
  CardTitle,
} from '@/components/ui/card';
import { LocaleLink } from '@/i18n/navigation';
import { constructMetadata } from '@/lib/metadata';
import { verifyUnsubscribeToken } from '@/newsletter/unsubscribe-token';
import { Routes } from '@/routes';
import type { Metadata } from 'next';
import type { Locale } from 'next-intl';
import { getTranslations } from 'next-intl/server';

export async function generateMetadata({
  params,
}: {
  params: Promise<{ locale: Locale }>;
}): Promise<Metadata> {
  const { locale } = await params;
  const t = await getTranslations({ locale, namespace: 'Metadata' });
  const pt = await getTranslations({ locale, namespace: 'UnsubscribePage' });

  return constructMetadata({
    title: pt('title') + ' | ' + t('title'),
    description: pt('description'),
    locale,
    pathname: Routes.Unsubscribe,
    // The URL carries a per-recipient token, so it must never be indexed
    noIndex: true,
  });
}

export default async function UnsubscribePage({
  searchParams,
}: {
  searchParams: Promise<{ token?: string }>;
}) {
  const t = await getTranslations('UnsubscribePage');
  // Awaiting searchParams is what keeps this route dynamic, so the token is
  // verified per request instead of frozen into a prerendered page.
  const { token } = await searchParams;
  const email = resolveEmail(token);

  return (
    <Container className="py-16 px-4">
      <div className="mx-auto max-w-lg space-y-8 pb-16">
        {/* Header */}
        <div className="space-y-4">
          <h1 className="text-center text-3xl font-bold tracking-tight">
            {t('title')}
          </h1>
          <h2 className="text-center text-lg text-muted-foreground">
            {t('subtitle')}
          </h2>
        </div>

        {token && email ? (
          <UnsubscribeFormCard email={email} token={token} />
        ) : (
          <Card className="overflow-hidden pt-6 pb-0">
            <CardHeader>
              <CardTitle className="text-lg font-semibold">
                {t('invalidTitle')}
              </CardTitle>
              <CardDescription>{t('invalidDescription')}</CardDescription>
            </CardHeader>
            <CardFooter className="mt-6 px-6 py-4 flex justify-between items-center bg-muted rounded-none">
              <Button variant="outline" className="cursor-pointer" asChild>
                <LocaleLink href={Routes.Root}>{t('backHome')}</LocaleLink>
              </Button>
            </CardFooter>
          </Card>
        )}
      </div>
    </Container>
  );
}

/**
 * Verify the token carried by the unsubscribe link.
 *
 * A missing signing secret is a deployment problem rather than the visitor's,
 * but it must still not turn into a 500 for somebody following an email link.
 */
function resolveEmail(token?: string): string | null {
  if (!token) {
    return null;
  }

  try {
    return verifyUnsubscribeToken(token);
  } catch (error) {
    console.error('unsubscribe token verification error:', error);
    return null;
  }
}
