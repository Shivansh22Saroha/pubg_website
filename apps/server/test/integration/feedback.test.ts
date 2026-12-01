import { AdminFeedbackListResponseSchema } from '@rotationlab/shared';
import { describe, expect, it } from 'vitest';
import { call, Jar, makeApp, register, useCleanState } from './harness.js';

/** FEATURES F25: landing-page feedback, read by ADMIN_EMAILS only. */
describe('feedback', () => {
  useCleanState();

  it('anyone can send; admins list it newest first with the sender, then delete it', async () => {
    const { app } = await makeApp({ ADMIN_EMAILS: 'boss@example.com' });
    const { jar: boss } = await register(app, new Jar(), {
      email: 'boss@example.com',
      username: 'boss',
    });
    const { jar: player } = await register(app, new Jar(), {
      email: 'player@example.com',
      username: 'player',
    });

    const anon = await call(app, new Jar(), 'POST', '/api/v1/feedback', {
      kind: 'bug',
      message: '  The map flickers on my phone  ',
      contact: 'me@example.com',
      page: '/',
    });
    expect(anon.statusCode).toBe(201);
    const mine = await call(app, player, 'POST', '/api/v1/feedback', {
      kind: 'idea',
      message: 'Add Sanhok please',
    });
    expect(mine.statusCode).toBe(201);

    const res = await call(app, boss, 'GET', '/api/v1/admin/feedback');
    expect(res.statusCode).toBe(200);
    expect(res.headers['cache-control']).toBe('no-store');
    const list = AdminFeedbackListResponseSchema.parse(res.json());
    expect(list.total).toBe(2);
    expect(list.nextBefore).toBeNull();
    expect(list.items[0]).toMatchObject({ kind: 'idea', username: 'player', contact: null });
    expect(list.items[1]).toMatchObject({
      kind: 'bug',
      message: 'The map flickers on my phone',
      contact: 'me@example.com',
      page: '/',
      username: null,
    });

    // paging: one at a time
    const p1 = AdminFeedbackListResponseSchema.parse(
      (await call(app, boss, 'GET', '/api/v1/admin/feedback?limit=1')).json(),
    );
    expect(p1.items).toHaveLength(1);
    expect(p1.nextBefore).not.toBeNull();
    const p2 = AdminFeedbackListResponseSchema.parse(
      (
        await call(
          app,
          boss,
          'GET',
          `/api/v1/admin/feedback?limit=1&before=${encodeURIComponent(p1.nextBefore ?? '')}`,
        )
      ).json(),
    );
    expect(p2.items[0]?.kind).toBe('bug');

    const id = list.items[1]?.id ?? '';
    expect((await call(app, player, 'DELETE', `/api/v1/admin/feedback/${id}`)).statusCode).toBe(
      404,
    );
    expect((await call(app, boss, 'DELETE', `/api/v1/admin/feedback/${id}`)).statusCode).toBe(204);
    expect((await call(app, boss, 'DELETE', `/api/v1/admin/feedback/${id}`)).statusCode).toBe(404);
  });

  it('rejects empty or oversized notes, and silently drops honeypot hits', async () => {
    const { app } = await makeApp({ ADMIN_EMAILS: 'boss@example.com' });
    const { jar: boss } = await register(app, new Jar(), { email: 'boss@example.com' });
    const anon = new Jar();
    expect(
      (await call(app, anon, 'POST', '/api/v1/feedback', { kind: 'idea', message: ' ' }))
        .statusCode,
    ).toBe(400);
    expect(
      (
        await call(app, anon, 'POST', '/api/v1/feedback', {
          kind: 'idea',
          message: 'x'.repeat(2001),
        })
      ).statusCode,
    ).toBe(400);
    expect(
      (await call(app, anon, 'POST', '/api/v1/feedback', { kind: 'rant', message: 'hello there' }))
        .statusCode,
    ).toBe(400);
    const bot = await call(app, anon, 'POST', '/api/v1/feedback', {
      kind: 'other',
      message: 'buy cheap followers',
      website: 'https://spam.example',
    });
    expect(bot.statusCode).toBe(201);
    const list = AdminFeedbackListResponseSchema.parse(
      (await call(app, boss, 'GET', '/api/v1/admin/feedback')).json(),
    );
    expect(list.total).toBe(0);
  });
});
