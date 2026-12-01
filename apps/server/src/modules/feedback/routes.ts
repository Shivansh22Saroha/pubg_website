import {
  AdminFeedbackListResponseSchema,
  AdminFeedbackQuerySchema,
  FeedbackCreatedResponseSchema,
  FeedbackCreateSchema,
  FeedbackIdParamsSchema,
} from '@rotationlab/shared';
import type { Redis } from 'ioredis';
import type { FastifyPluginCallbackZod } from 'fastify-type-provider-zod';
import { AppError } from '../../lib/errors.js';
import { fixedWindowLimit, LIMITS } from '../../plugins/rateLimit.js';
import type { FeedbackService } from './service.js';

/**
 * Feedback (FEATURES F25, API_SPEC §16). Sending is `public` (logged-in senders are linked to
 * their account); reading and deleting are `admin` (everyone else gets 404).
 */
export const feedbackRoutes: FastifyPluginCallbackZod<{
  feedback: FeedbackService;
  redis: Redis;
  rateLimits: boolean;
}> = (app, { feedback, redis, rateLimits }, done) => {
  app.post(
    '/feedback',
    {
      config: { access: 'public', rateLimit: LIMITS.feedback },
      preHandler: fixedWindowLimit(redis, rateLimits, 'feedback-hourly', LIMITS.feedbackHourly),
      schema: { body: FeedbackCreateSchema, response: { 201: FeedbackCreatedResponseSchema } },
    },
    async (request, reply) => {
      // optional session: a note from a logged-in player carries their username
      const user = await app.authenticate(request).catch(() => null);
      await feedback.create(request.body, user?.id ?? null);
      return reply.code(201).send({ ok: true as const });
    },
  );

  app.get(
    '/admin/feedback',
    {
      config: { access: 'admin' },
      schema: {
        querystring: AdminFeedbackQuerySchema,
        response: { 200: AdminFeedbackListResponseSchema },
      },
    },
    async (request, reply) => {
      reply.header('cache-control', 'no-store');
      return feedback.list(request.query);
    },
  );

  app.delete(
    '/admin/feedback/:id',
    { config: { access: 'admin' }, schema: { params: FeedbackIdParamsSchema } },
    async (request, reply) => {
      if (!(await feedback.remove(request.params.id))) throw new AppError('NOT_FOUND', 'Not found');
      return reply.code(204).send();
    },
  );
  done();
};
