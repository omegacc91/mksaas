import type {
  CheckSubscribeStatusParams,
  NewsletterProvider,
  SubscribeNewsletterParams,
  UnsubscribeNewsletterParams,
} from '@/newsletter/types';
import { Resend } from 'resend';

/**
 * Implementation of the NewsletterProvider interface using Resend
 *
 * docs:
 * https://mksaas.com/docs/newsletter
 */
export class ResendNewsletterProvider implements NewsletterProvider {
  private resend: Resend;
  private audienceId: string;

  /**
   * @param resend Optional pre-built client. Tests inject a fake here so the
   * branch logic can be exercised without reaching the Resend API.
   */
  constructor(resend?: Resend) {
    if (!process.env.RESEND_API_KEY) {
      throw new Error('RESEND_API_KEY environment variable is not set.');
    }
    if (!process.env.RESEND_AUDIENCE_ID) {
      throw new Error('RESEND_AUDIENCE_ID environment variable is not set.');
    }

    this.resend = resend ?? new Resend(process.env.RESEND_API_KEY);
    this.audienceId = process.env.RESEND_AUDIENCE_ID;
  }

  /**
   * Get the provider name
   * @returns Provider name
   */
  public getProviderName(): string {
    return 'Resend';
  }

  /**
   * Subscribe a user to the newsletter
   * @param email The email address to subscribe
   * @returns True if the subscription was successful, false otherwise
   */
  async subscribe({ email }: SubscribeNewsletterParams): Promise<boolean> {
    try {
      // Check if the contact exists
      const getResult = await this.resend.contacts.get({
        email,
        audienceId: this.audienceId,
      });

      // Only "not found" means the contact has to be created. Reading any
      // other failure (rate limit, transport) as "missing" would POST a
      // duplicate and report a false failure for an already subscribed user.
      if (getResult.error && getResult.error.name !== 'not_found') {
        console.error('Error fetching contact', getResult.error);
        return false;
      }

      // If the contact doesn't exist create a new one, otherwise update it
      const result = getResult.error
        ? await this.resend.contacts.create({
            email,
            audienceId: this.audienceId,
            unsubscribed: false,
          })
        : await this.resend.contacts.update({
            email,
            audienceId: this.audienceId,
            unsubscribed: false,
          });

      if (!result.error) {
        console.log('Subscribed newsletter', email);
        return true;
      }

      // A concurrent subscribe (or autoSubscribeAfterSignUp) can create the
      // contact between our GET and CREATE, so retry once as an update.
      if (getResult.error) {
        const retryResult = await this.resend.contacts.update({
          email,
          audienceId: this.audienceId,
          unsubscribed: false,
        });

        if (!retryResult.error) {
          console.log('Subscribed newsletter', email);
          return true;
        }
      }

      console.error('Error subscribing contact', result.error);
      return false;
    } catch (error) {
      console.error('Error subscribing newsletter', error);
      return false;
    }
  }

  /**
   * Unsubscribe a user from the newsletter
   * @param email The email address to unsubscribe
   * @returns True if the unsubscription was successful, false otherwise
   */
  async unsubscribe({ email }: UnsubscribeNewsletterParams): Promise<boolean> {
    try {
      const result = await this.resend.contacts.update({
        email,
        audienceId: this.audienceId,
        unsubscribed: true,
      });

      // An address that was never in the audience already is in the requested
      // end state, so report success rather than making the toggle unfixable.
      if (result.error?.name === 'not_found') {
        console.log('Unsubscribed newsletter (no such contact)', email);
        return true;
      }

      if (result.error) {
        console.error('Error unsubscribing newsletter', result.error);
        return false;
      }

      console.log('Unsubscribed newsletter', email);
      return true;
    } catch (error) {
      console.error('Error unsubscribing newsletter', error);
      return false;
    }
  }

  /**
   * Check if a user is subscribed to the newsletter
   * @param email The email address to check
   * @returns True if the user is subscribed, false if there is no such contact
   * @throws When the provider cannot answer, so an outage is never mistaken
   * for "not subscribed" and cached as such by the caller.
   */
  async checkSubscribeStatus({
    email,
  }: CheckSubscribeStatusParams): Promise<boolean> {
    const result = await this.resend.contacts.get({
      email,
      audienceId: this.audienceId,
    });

    if (result.error?.name === 'not_found') {
      return false;
    }

    if (result.error) {
      console.error('Error getting contact:', result.error);
      throw new Error(
        `Failed to read newsletter subscription status (${result.error.name})`
      );
    }

    const status = !result.data?.unsubscribed;
    console.log('Check subscribe status:', { email, status });
    return status;
  }
}
