import type { AdminFeedbackItem, FeedbackCreate, FeedbackKind } from '@rotationlab/shared';
import type { PrismaClient } from '@prisma/client';

/** Feedback (FEATURES F25): store notes from the landing page, list them for site admins. */
export function createFeedbackService(prisma: PrismaClient) {
  return {
    async create(input: FeedbackCreate, userId: string | null): Promise<void> {
      // honeypot filled in: a bot. Answer like a success so it learns nothing.
      if (input.website) return;
      await prisma.feedback.create({
        data: {
          kind: input.kind,
          message: input.message,
          contact: input.contact || null,
          page: input.page ?? null,
          userId,
        },
      });
    },

    async list(opts: { before?: string; limit: number }) {
      const where = opts.before ? { createdAt: { lt: new Date(opts.before) } } : {};
      const [rows, total] = await Promise.all([
        prisma.feedback.findMany({
          where,
          orderBy: { createdAt: 'desc' },
          take: opts.limit + 1,
          include: { user: { select: { username: true } } },
        }),
        prisma.feedback.count(),
      ]);
      const page = rows.slice(0, opts.limit);
      const items: AdminFeedbackItem[] = page.map((r) => ({
        id: r.id,
        kind: r.kind as FeedbackKind,
        message: r.message,
        contact: r.contact,
        page: r.page,
        username: r.user?.username ?? null,
        createdAt: r.createdAt.toISOString(),
      }));
      const last = page.at(-1);
      return {
        items,
        total,
        nextBefore: rows.length > opts.limit && last ? last.createdAt.toISOString() : null,
      };
    },

    /** true when a row was deleted */
    async remove(id: string): Promise<boolean> {
      const { count } = await prisma.feedback.deleteMany({ where: { id } });
      return count > 0;
    },
  };
}
export type FeedbackService = ReturnType<typeof createFeedbackService>;
