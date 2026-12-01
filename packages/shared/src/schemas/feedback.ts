import { z } from 'zod';

/**
 * Feedback (FEATURES F25, API_SPEC §16): anyone can send a short note from the landing page;
 * site admins read it in /admin. Stored as plain text and only ever rendered as text.
 */
export const FEEDBACK_KINDS = ['idea', 'bug', 'other'] as const;
export const FeedbackKindSchema = z.enum(FEEDBACK_KINDS);
export type FeedbackKind = z.infer<typeof FeedbackKindSchema>;

export const FEEDBACK_MESSAGE_MAX = 2000;

/** POST /api/v1/feedback */
export const FeedbackCreateSchema = z.object({
  kind: FeedbackKindSchema,
  message: z.string().trim().min(3, 'Write at least a few words').max(FEEDBACK_MESSAGE_MAX),
  /** optional: an email or handle, only if they want a reply */
  contact: z.string().trim().max(254).optional(),
  /** the path the note was sent from, e.g. "/" */
  page: z
    .string()
    .max(200)
    .regex(/^\/[^\s]*$/)
    .optional(),
  /** honeypot: hidden from people, filled in by bots; a non-empty value is dropped silently */
  website: z.string().max(200).optional(),
});
export type FeedbackCreate = z.infer<typeof FeedbackCreateSchema>;
export const FeedbackCreatedResponseSchema = z.object({ ok: z.literal(true) });

/** GET /api/v1/admin/feedback */
export const AdminFeedbackQuerySchema = z.object({
  /** createdAt of the last item already shown: returns older ones */
  before: z.iso.datetime().optional(),
  limit: z.coerce.number().int().min(1).max(100).default(50),
});
export const AdminFeedbackItemSchema = z.object({
  id: z.uuid(),
  kind: FeedbackKindSchema,
  message: z.string(),
  contact: z.string().nullable(),
  page: z.string().nullable(),
  /** the sender's username when they were logged in */
  username: z.string().nullable(),
  createdAt: z.iso.datetime(),
});
export type AdminFeedbackItem = z.infer<typeof AdminFeedbackItemSchema>;
export const AdminFeedbackListResponseSchema = z.object({
  items: z.array(AdminFeedbackItemSchema),
  total: z.number().int().nonnegative(),
  /** pass as `before` for the next page; null when there are no more */
  nextBefore: z.iso.datetime().nullable(),
});
export const FeedbackIdParamsSchema = z.object({ id: z.uuid() });
