'use client';

import { unsubscribeByTokenAction } from '@/actions/unsubscribe-newsletter-by-token';
import { FormError } from '@/components/shared/form-error';
import { Button } from '@/components/ui/button';
import {
  Card,
  CardContent,
  CardDescription,
  CardFooter,
  CardHeader,
  CardTitle,
} from '@/components/ui/card';
import { useTranslations } from 'next-intl';
import { type FormEvent, useState, useTransition } from 'react';
import { toast } from 'sonner';

interface UnsubscribeFormCardProps {
  email: string;
  token: string;
}

/**
 * Confirmation card behind the unsubscribe link sent in newsletter emails.
 *
 * The unsubscribe only happens on submit, never on page load: mail providers
 * and corporate link scanners pre-fetch GET URLs, so unsubscribing on render
 * would silently opt out readers who never clicked anything.
 */
export function UnsubscribeFormCard({
  email,
  token,
}: UnsubscribeFormCardProps) {
  const t = useTranslations('UnsubscribePage');
  const [isPending, startTransition] = useTransition();
  const [error, setError] = useState<string | undefined>();
  const [isDone, setIsDone] = useState(false);

  // Handle the confirmation submit
  const onSubmit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();

    startTransition(async () => {
      try {
        setError(undefined);

        const result = await unsubscribeByTokenAction({ token });

        if (result?.data?.success) {
          setIsDone(true);
          toast.success(t('success'));
        } else {
          const errorMessage = result?.data?.error || t('fail');
          setError(errorMessage);
          toast.error(errorMessage);
        }
      } catch (err) {
        console.error('Unsubscribe error:', err);
        setError(t('fail'));
        toast.error(t('fail'));
      }
    });
  };

  if (isDone) {
    return (
      <Card className="overflow-hidden pt-6 pb-0">
        <CardHeader>
          <CardTitle className="text-lg font-semibold">
            {t('doneTitle')}
          </CardTitle>
          <CardDescription>{t('doneDescription')}</CardDescription>
        </CardHeader>
        <CardFooter className="mt-6 px-6 py-4 flex justify-between items-center bg-muted rounded-none">
          <p className="text-sm text-muted-foreground break-all">{email}</p>
        </CardFooter>
      </Card>
    );
  }

  return (
    <Card className="overflow-hidden pt-6 pb-0">
      <CardHeader>
        <CardTitle className="text-lg font-semibold">{t('title')}</CardTitle>
        <CardDescription>{t('description')}</CardDescription>
      </CardHeader>
      <form onSubmit={onSubmit}>
        <CardContent className="space-y-6">
          <div className="space-y-1">
            <p className="text-sm font-medium">{t('emailLabel')}</p>
            <p className="text-sm text-muted-foreground break-all">{email}</p>
          </div>
          <FormError message={error} />
        </CardContent>
        <CardFooter className="mt-6 px-6 py-4 flex justify-between items-center bg-muted rounded-none">
          <Button type="submit" disabled={isPending} className="cursor-pointer">
            {isPending ? t('unsubscribing') : t('confirm')}
          </Button>
        </CardFooter>
      </form>
    </Card>
  );
}
