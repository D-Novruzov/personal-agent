-- Send-path safety: SENDING (claimed by the sendGuard) and UNKNOWN (claimed, outcome never recorded).
ALTER TYPE "ActionStatus" ADD VALUE 'SENDING';
ALTER TYPE "ActionStatus" ADD VALUE 'UNKNOWN';

-- Gmail message id of a sent action.
ALTER TABLE "actions" ADD COLUMN "sent_message_id" TEXT;

-- Web Push subscriptions (one per device/browser).
CREATE TABLE "push_subscriptions" (
    "endpoint" TEXT NOT NULL,
    "p256dh" TEXT NOT NULL,
    "auth" TEXT NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "push_subscriptions_pkey" PRIMARY KEY ("endpoint")
);
