import assert from 'node:assert/strict';
import { after, before, describe, it } from 'node:test';
import type { Resend } from 'resend';
import { ResendNewsletterProvider } from './resend';

const API_KEY = 're_test_key';
const AUDIENCE_ID = 'aud_test_id';
const EMAIL = 'subscriber@example.com';

const originalEnv = {
  RESEND_API_KEY: process.env.RESEND_API_KEY,
  RESEND_AUDIENCE_ID: process.env.RESEND_AUDIENCE_ID,
};

process.env.RESEND_API_KEY = API_KEY;
process.env.RESEND_AUDIENCE_ID = AUDIENCE_ID;

/** A successful Resend response. */
const ok = (data: any = null) => ({ data, error: null });

/** A failed Resend response; `name` is one of RESEND_ERROR_CODES_BY_KEY. */
const err = (name: string, message = name) => ({
  data: null,
  error: { name, message },
});

type ContactCall = { method: 'get' | 'create' | 'update'; params: any };

/**
 * Builds a provider backed by a recording stub instead of the Resend API.
 */
function providerWith(handlers: {
  get?: () => any;
  create?: () => any;
  update?: () => any;
}) {
  const calls: ContactCall[] = [];

  const stub = (method: ContactCall['method']) => {
    return async (params: any) => {
      calls.push({ method, params });
      return handlers[method] ? handlers[method]() : ok();
    };
  };

  const client = {
    contacts: {
      get: stub('get'),
      create: stub('create'),
      update: stub('update'),
    },
  } as unknown as Resend;

  return { provider: new ResendNewsletterProvider(client), calls };
}

describe('ResendNewsletterProvider', () => {
  // The provider logs the subscriber address on every call; keep it out of the
  // test report without losing real assertion failures.
  const originalConsole = { log: console.log, error: console.error };

  before(() => {
    console.log = () => {};
    console.error = () => {};
  });

  after(() => {
    console.log = originalConsole.log;
    console.error = originalConsole.error;
    process.env.RESEND_API_KEY = originalEnv.RESEND_API_KEY;
    process.env.RESEND_AUDIENCE_ID = originalEnv.RESEND_AUDIENCE_ID;
  });

  it('reports its provider name', () => {
    const { provider } = providerWith({});
    assert.equal(provider.getProviderName(), 'Resend');
  });

  it('requires both Resend environment variables', () => {
    // An empty value is falsy, so it trips the same guard as an unset one
    process.env.RESEND_AUDIENCE_ID = '';
    assert.throws(
      () => new ResendNewsletterProvider(),
      /RESEND_AUDIENCE_ID environment variable is not set\./
    );
    process.env.RESEND_AUDIENCE_ID = AUDIENCE_ID;

    process.env.RESEND_API_KEY = '';
    assert.throws(
      () => new ResendNewsletterProvider(),
      /RESEND_API_KEY environment variable is not set\./
    );
    process.env.RESEND_API_KEY = API_KEY;
  });

  describe('subscribe', () => {
    it('creates the contact when it does not exist yet', async () => {
      const { provider, calls } = providerWith({
        get: () => err('not_found', 'Contact not found'),
        create: () => ok({ id: 'contact_1' }),
      });

      assert.equal(await provider.subscribe({ email: EMAIL }), true);
      assert.deepEqual(
        calls.map((call) => call.method),
        ['get', 'create']
      );
      assert.deepEqual(calls[1].params, {
        email: EMAIL,
        audienceId: AUDIENCE_ID,
        unsubscribed: false,
      });
    });

    it('updates the contact when it already exists', async () => {
      const { provider, calls } = providerWith({
        get: () => ok({ id: 'contact_1', unsubscribed: true }),
        update: () => ok({ id: 'contact_1' }),
      });

      assert.equal(await provider.subscribe({ email: EMAIL }), true);
      assert.deepEqual(
        calls.map((call) => call.method),
        ['get', 'update']
      );
      assert.equal(calls[1].params.unsubscribed, false);
    });

    it('does not POST a duplicate when the lookup fails for another reason', async () => {
      const { provider, calls } = providerWith({
        get: () => err('rate_limit_exceeded', 'Too many requests'),
        create: () => ok({ id: 'contact_1' }),
      });

      assert.equal(await provider.subscribe({ email: EMAIL }), false);
      assert.deepEqual(
        calls.map((call) => call.method),
        ['get']
      );
    });

    it('falls back to an update when create loses a race', async () => {
      const { provider, calls } = providerWith({
        get: () => err('not_found', 'Contact not found'),
        create: () => err('invalid_parameter', 'Contact already exists'),
        update: () => ok({ id: 'contact_1' }),
      });

      assert.equal(await provider.subscribe({ email: EMAIL }), true);
      assert.deepEqual(
        calls.map((call) => call.method),
        ['get', 'create', 'update']
      );
    });

    it('fails when both create and the update fallback fail', async () => {
      const { provider, calls } = providerWith({
        get: () => err('not_found', 'Contact not found'),
        create: () => err('application_error'),
        update: () => err('application_error'),
      });

      assert.equal(await provider.subscribe({ email: EMAIL }), false);
      assert.deepEqual(
        calls.map((call) => call.method),
        ['get', 'create', 'update']
      );
    });

    it('fails without retrying when updating an existing contact fails', async () => {
      const { provider, calls } = providerWith({
        get: () => ok({ id: 'contact_1', unsubscribed: true }),
        update: () => err('application_error'),
      });

      assert.equal(await provider.subscribe({ email: EMAIL }), false);
      assert.deepEqual(
        calls.map((call) => call.method),
        ['get', 'update']
      );
    });

    it('returns false instead of throwing when the client rejects', async () => {
      const { provider } = providerWith({
        get: () => {
          throw new Error('network down');
        },
      });

      assert.equal(await provider.subscribe({ email: EMAIL }), false);
    });
  });

  describe('unsubscribe', () => {
    it('marks an existing contact as unsubscribed', async () => {
      const { provider, calls } = providerWith({
        update: () => ok({ id: 'contact_1' }),
      });

      assert.equal(await provider.unsubscribe({ email: EMAIL }), true);
      assert.deepEqual(calls[0].params, {
        email: EMAIL,
        audienceId: AUDIENCE_ID,
        unsubscribed: true,
      });
    });

    it('succeeds for an address that was never in the audience', async () => {
      const { provider } = providerWith({
        update: () => err('not_found', 'Contact not found'),
      });

      assert.equal(await provider.unsubscribe({ email: EMAIL }), true);
    });

    it('fails on a real provider error', async () => {
      const { provider } = providerWith({
        update: () => err('rate_limit_exceeded'),
      });

      assert.equal(await provider.unsubscribe({ email: EMAIL }), false);
    });

    it('returns false instead of throwing when the client rejects', async () => {
      const { provider } = providerWith({
        update: () => {
          throw new Error('network down');
        },
      });

      assert.equal(await provider.unsubscribe({ email: EMAIL }), false);
    });
  });

  describe('checkSubscribeStatus', () => {
    it('reflects the unsubscribed flag', async () => {
      const subscribed = providerWith({
        get: () => ok({ id: 'contact_1', unsubscribed: false }),
      });
      assert.equal(
        await subscribed.provider.checkSubscribeStatus({ email: EMAIL }),
        true
      );

      const optedOut = providerWith({
        get: () => ok({ id: 'contact_1', unsubscribed: true }),
      });
      assert.equal(
        await optedOut.provider.checkSubscribeStatus({ email: EMAIL }),
        false
      );
    });

    it('treats a missing contact as not subscribed', async () => {
      const { provider } = providerWith({
        get: () => err('not_found', 'Contact not found'),
      });

      assert.equal(
        await provider.checkSubscribeStatus({ email: EMAIL }),
        false
      );
    });

    it('throws on a transient error instead of reporting not subscribed', async () => {
      const { provider } = providerWith({
        get: () => err('rate_limit_exceeded', 'Too many requests'),
      });

      await assert.rejects(
        provider.checkSubscribeStatus({ email: EMAIL }),
        /Failed to read newsletter subscription status \(rate_limit_exceeded\)/
      );
    });

    it('propagates a client rejection', async () => {
      const { provider } = providerWith({
        get: () => {
          throw new Error('network down');
        },
      });

      await assert.rejects(
        provider.checkSubscribeStatus({ email: EMAIL }),
        /network down/
      );
    });
  });
});
