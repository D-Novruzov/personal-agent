-- Deadlines: optional note, e.g. "time uncertain: 18:00 vs 20:00".
ALTER TABLE "deadlines" ADD COLUMN "note" TEXT;

-- Catch-up and GET /api/jobs/recent look up runs by job name and start time.
CREATE INDEX "job_runs_job_name_started_at_idx" ON "job_runs"("job_name", "started_at");
