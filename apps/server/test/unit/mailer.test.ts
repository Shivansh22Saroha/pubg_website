import { describe, expect, it, vi } from 'vitest';
import { loadConfig } from '../../src/config.js';
import { createBrevoMailer, parseSender } from '../../src/lib/mailer.js';

const mail = { to: 'player@example.com', subject: 'Reset', text: 'link', html: '<p>link</p>' };

describe('Brevo mailer (AUTH-7 over HTTPS)', () => {
  it('parses the SMTP_FROM sender', () => {
    expect(parseSender('RotationLab <team@example.com>')).toEqual({
      name: 'RotationLab',
      email: 'team@example.com',
    });
    expect(parseSender('"Rotation Lab" <a@b.co>')).toEqual({
      name: 'Rotation Lab',
      email: 'a@b.co',
    });
    expect(parseSender('<a@b.co>')).toEqual({ email: 'a@b.co' });
    expect(parseSender('a@b.co')).toEqual({ email: 'a@b.co' });
  });

  it('POSTs one transactional email with the api-key header', async () => {
    const fetchImpl = vi.fn(() =>
      Promise.resolve(new Response('{"messageId":"m1"}', { status: 201 })),
    );
    await createBrevoMailer({
      apiKey: 'xkeysib-test',
      from: 'RotationLab <team@example.com>',
      fetchImpl,
    }).send(mail);
    expect(fetchImpl).toHaveBeenCalledTimes(1);
    const [url, init] = fetchImpl.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe('https://api.brevo.com/v3/smtp/email');
    expect(init.method).toBe('POST');
    expect((init.headers as Record<string, string>)['api-key']).toBe('xkeysib-test');
    expect(JSON.parse(init.body as string)).toEqual({
      sender: { name: 'RotationLab', email: 'team@example.com' },
      to: [{ email: 'player@example.com' }],
      subject: 'Reset',
      htmlContent: '<p>link</p>',
      textContent: 'link',
    });
  });

  it('throws on a non-2xx answer without leaking the key', async () => {
    const fetchImpl = vi.fn(() =>
      Promise.resolve(
        new Response('{"code":"unauthorized","message":"Key not found"}', { status: 401 }),
      ),
    );
    const err = await createBrevoMailer({ apiKey: 'xkeysib-secret', from: 'a@b.co', fetchImpl })
      .send(mail)
      .catch((e: unknown) => e as Error);
    expect(err).toBeInstanceOf(Error);
    expect((err as Error).message).toMatch(/HTTP 401/);
    expect((err as Error).message).not.toContain('xkeysib-secret');
  });

  it('config: brevo needs BREVO_API_KEY, not SMTP_HOST', () => {
    const base = {
      NODE_ENV: 'development',
      PORT: '4000',
      APP_ORIGIN: 'http://localhost:3000',
      DATABASE_URL: 'postgresql://rl:pw@localhost:5432/rotationlab',
      REDIS_URL: 'redis://:pw@localhost:6379/0',
      JWT_SECRET: 'x'.repeat(48),
      JWT_ISSUER: 'rotationlab',
      JWT_AUDIENCE: 'rotationlab-web',
      COOKIE_SECURE: 'false',
      IP_HASH_SALT: 'y'.repeat(32),
      TRUST_PROXY: 'false',
      EMAIL_ENABLED: 'true',
      EMAIL_PROVIDER: 'brevo',
    };
    expect(() => loadConfig(base)).toThrow(/BREVO_API_KEY/);
    expect(loadConfig({ ...base, BREVO_API_KEY: 'xkeysib-1' }).EMAIL_PROVIDER).toBe('brevo');
    expect(() => loadConfig({ ...base, EMAIL_PROVIDER: 'smtp' })).toThrow(/SMTP_HOST/);
  });
});
