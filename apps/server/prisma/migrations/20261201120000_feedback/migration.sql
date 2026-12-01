-- Feedback from the landing page (FEATURES F25). Plain text, read by site admins.
CREATE TABLE "feedback" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "kind" VARCHAR(10) NOT NULL,
    "message" TEXT NOT NULL,
    "contact" VARCHAR(254),
    "page" VARCHAR(200),
    "user_id" UUID,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "feedback_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "feedback_kind_check" CHECK ("kind" IN ('idea', 'bug', 'other')),
    CONSTRAINT "feedback_message_length_check" CHECK (char_length("message") BETWEEN 1 AND 2000)
);

CREATE INDEX "feedback_created_at_idx" ON "feedback"("created_at");

ALTER TABLE "feedback" ADD CONSTRAINT "feedback_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;
