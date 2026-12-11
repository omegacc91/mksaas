import assert from 'node:assert/strict';
import { createHmac } from 'node:crypto';
import { after, describe, it } from 'node:test';
import {
  createUnsubscribeToken,
  verifyUnsubscribeToken,
} from './unsubscribe-token';

const SECRET = 'test-secret-that-is-long-enough-32';
const EMAIL = 'subscriber@example.com';

const originalSecret = process.env.BETTER_AUTH_SECRET;
process.env.BETTER_AUTH_SECRET = SECRET;

/** Mirrors the module's scheme so forged tokens can be built in tests. */
function forge(purpose: string, rawPayload: string): string {
  const payload = Buffer.from(rawPayload, 'utf8').toString('base64url');
  const signature = createHmac('sha256', SECRET)
    .update(`${purpose}:${payload}`)
    .digest('base64url');
  return `${payload}.${signature}`;
}

describe('unsubscribe token', () => {
  after(() => {
    process.env.BETTER_AUTH_SECRET = originalSecret;
  });

  it('round-trips an email address', () => {
    const token = createUnsubscribeToken(EMAIL);
    assert.equal(verifyUnsubscribeToken(token), EMAIL);
  });

  it('normalises the address to lower case', () => {
    const token = createUnsubscribeToken('Subscriber@Example.COM');
    assert.equal(verifyUnsubscribeToken(token), EMAIL);
  });

  it('keeps addresses containing dots intact', () => {
    const dotted = 'first.last+tag@example.co.uk';
    const token = createUnsubscribeToken(dotted);
    // A single separator, otherwise the payload would be split at the dots
    assert.equal(token.split('.').length, 2);
    assert.equal(verifyUnsubscribeToken(token), dotted);
  });

  it('produces a URL-safe token', () => {
    const token = createUnsubscribeToken(EMAIL);
    assert.match(token, /^[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+$/);
    assert.equal(encodeURIComponent(token), token);
  });

  it('survives a round trip through a query string', () => {
    const token = createUnsubscribeToken(EMAIL);
    const url = new URL(
      `https://example.com/unsubscribe?token=${encodeURIComponent(token)}`
    );
    assert.equal(
      verifyUnsubscribeToken(url.searchParams.get('token') ?? ''),
      EMAIL
    );
  });

  it('is deterministic, so links in old emails keep working', () => {
    assert.equal(
      createUnsubscribeToken(EMAIL),
      createUnsubscribeToken(EMAIL),
      'tokens must not carry a nonce or a timestamp'
    );
  });

  it('rejects a tampered signature', () => {
    const token = createUnsubscribeToken(EMAIL);
    const separator = token.lastIndexOf('.');
    const signature = token.slice(separator + 1);
    const flipped = signature.replace(/.$/, (last) =>
      last === 'A' ? 'B' : 'A'
    );
    assert.equal(
      verifyUnsubscribeToken(`${token.slice(0, separator)}.${flipped}`),
      null
    );
  });

  it('rejects a signature reused for a different address', () => {
    const token = createUnsubscribeToken(EMAIL);
    const signature = token.slice(token.lastIndexOf('.') + 1);
    const attacker = Buffer.from('attacker@example.com', 'utf8').toString(
      'base64url'
    );
    assert.equal(verifyUnsubscribeToken(`${attacker}.${signature}`), null);
  });

  it('rejects a token signed with a different secret', () => {
    const token = createUnsubscribeToken(EMAIL);
    process.env.BETTER_AUTH_SECRET = 'a-completely-different-secret-32';
    try {
      assert.equal(verifyUnsubscribeToken(token), null);
    } finally {
      process.env.BETTER_AUTH_SECRET = SECRET;
    }
  });

  it('rejects a signature computed for a different purpose', () => {
    const forged = forge('password-reset:v1', EMAIL);
    assert.equal(verifyUnsubscribeToken(forged), null);
  });

  it('rejects a validly signed payload that is not an email address', () => {
    const forged = forge('newsletter-unsubscribe:v1', 'not-an-email');
    assert.equal(verifyUnsubscribeToken(forged), null);
  });

  it('rejects malformed tokens', () => {
    const malformed = [
      '',
      '.',
      'abc',
      'abc.',
      '.abc',
      'a.b.c',
      '!!!.%%%',
      '   .   ',
    ];
    for (const token of malformed) {
      assert.equal(
        verifyUnsubscribeToken(token),
        null,
        `expected null for token: ${JSON.stringify(token)}`
      );
    }
  });

  it('throws when the signing secret is unavailable', () => {
    // An empty value is falsy, so it trips the same guard as an unset one
    process.env.BETTER_AUTH_SECRET = '';
    try {
      assert.throws(
        () => createUnsubscribeToken(EMAIL),
        /BETTER_AUTH_SECRET environment variable is not set\./
      );
      assert.throws(
        () => verifyUnsubscribeToken('payload.signature'),
        /BETTER_AUTH_SECRET environment variable is not set\./
      );
    } finally {
      process.env.BETTER_AUTH_SECRET = SECRET;
    }
  });
});
