-- Agent-first architecture: topics (first-class brief config) + single-row brief.

CREATE TABLE "topics" (
    "id" UUID NOT NULL,
    "name" TEXT NOT NULL,
    "enabled" BOOLEAN NOT NULL DEFAULT true,
    "skill" TEXT NOT NULL,
    "instructions" TEXT NOT NULL,
    "allowed_tools" TEXT[],
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "topics_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "topics_name_key" ON "topics"("name");

CREATE TABLE "briefs" (
    "id" TEXT NOT NULL DEFAULT 'latest',
    "content" TEXT NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "briefs_pkey" PRIMARY KEY ("id")
);

-- Approval no longer uses LISTEN/NOTIFY: POST /actions/:id/approve enqueues an
-- execute-approved-action job directly (pg-boss, same database).
DROP TRIGGER IF EXISTS action_approved_notify ON actions;
DROP FUNCTION IF EXISTS notify_action_approved();

-- Seed topics. Adding another topic is just another row.
INSERT INTO "topics" ("id", "name", "enabled", "skill", "instructions", "allowed_tools", "updated_at") VALUES
  (
    '00000000-0000-4000-8000-000000000001',
    'Markets',
    true,
    'stock-research',
    'Cover my watchlist: notable movers, drops past my alert threshold, company news and upcoming earnings. Be terse; flag only what needs attention.',
    ARRAY['get_quote', 'get_company_news', 'get_earnings', 'update_watchlist', 'recall'],
    CURRENT_TIMESTAMP
  ),
  (
    '00000000-0000-4000-8000-000000000002',
    'University',
    true,
    'inbox-triage,deadline-extraction',
    'Triage new mail in the UNIVERSITY account. Surface emails that need a reply and extract any deadlines (add_deadline). Never send mail from a scheduled run.',
    ARRAY['search_emails', 'get_email', 'add_deadline', 'remember', 'recall'],
    CURRENT_TIMESTAMP
  )
ON CONFLICT ("name") DO NOTHING;
