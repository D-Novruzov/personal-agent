import {
  Controller,
  ForbiddenException,
  HttpCode,
  HttpException,
  NotFoundException,
  Param,
  Post,
  Req,
} from '@nestjs/common';
import type { FastifyRequest } from 'fastify';
import type { RunTickResponse } from '@agent/contracts';
import { shortReason, TickRunner } from '@agent/queue';

const LOOPBACK = new Set(['127.0.0.1', '::1', '::ffff:127.0.0.1']);
const PROXY_HEADERS = ['x-forwarded-for', 'forwarded', 'x-real-ip'];

/**
 * True only for a request whose TCP peer is the loopback interface of this
 * container, with no proxy headers. Traffic through the published port
 * (Tailscale, docker-proxy) arrives from the Docker gateway address, so only
 * a client inside the agent container passes: `docker compose exec agent …`.
 */
export function isLoopbackRequest(
  remoteAddress: string | undefined,
  headers: Record<string, unknown>,
): boolean {
  if (!remoteAddress || !LOOPBACK.has(remoteAddress)) return false;
  return !PROXY_HEADERS.some((h) => headers[h] !== undefined);
}

/** Operator endpoints. Localhost (inside the agent container) only. */
@Controller('admin')
export class AdminController {
  constructor(private readonly runner: TickRunner) {}

  /**
   * POST /api/admin/run-tick/:job (morning-brief | daily-alerts): runs the
   * tick exactly as the scheduler's cron does — same job class, same
   * TickRunner, same once-a-day guard and pg-boss singleton key — so the
   * scheduled path can be verified without waiting for the cron.
   */
  @Post('run-tick/:job')
  @HttpCode(200)
  async runTick(@Param('job') name: string, @Req() req: FastifyRequest): Promise<RunTickResponse> {
    if (!isLoopbackRequest(req.raw.socket.remoteAddress, req.headers)) {
      throw new ForbiddenException(
        'admin endpoints accept only 127.0.0.1 inside the agent container (docker compose exec agent …)',
      );
    }
    const job = this.runner.find(name);
    if (!job) {
      throw new NotFoundException(
        `unknown job "${name}"; one of: ${this.runner.jobs.map((j) => j.name).join(', ')}`,
      );
    }
    try {
      const result = await this.runner.run(job, { final: true });
      return { job: job.name, target: job.target, ...result };
    } catch (err) {
      const body: RunTickResponse = {
        job: job.name,
        target: job.target,
        status: 'failed',
        jobId: null,
        error: shortReason(err),
      };
      throw new HttpException(body, 500);
    }
  }
}
