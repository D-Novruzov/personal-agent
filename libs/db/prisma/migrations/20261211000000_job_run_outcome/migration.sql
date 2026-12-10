-- What a job run produced: a tick's enqueue result, an agent run's notification outcome.
ALTER TABLE "job_runs" ADD COLUMN "outcome" TEXT;
