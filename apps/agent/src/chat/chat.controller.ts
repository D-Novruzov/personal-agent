import { BadRequestException, Body, Controller, Logger, Post, Req, Res } from '@nestjs/common';
import type { FastifyReply, FastifyRequest } from 'fastify';
import { AgentRunError, AgentRunner, type AgentEvent } from '@agent/agent';
import { chatRequestSchema } from '@agent/contracts';

const VOICE_NOTE = '[voice input — answer in 1-3 short spoken sentences, no Markdown]';

/**
 * POST /api/chat — Server-Sent Events.
 * Events: token | tool | done (carries sessionId) | error — see libs/contracts/src/web.ts.
 * The session lives only in the SDK; the client sends sessionId back to continue.
 */
@Controller('chat')
export class ChatController {
  private readonly logger = new Logger(ChatController.name);

  constructor(private readonly runner: AgentRunner) {}

  @Post()
  async chat(
    @Body() body: unknown,
    @Req() req: FastifyRequest,
    @Res() reply: FastifyReply,
  ): Promise<void> {
    const parsed = chatRequestSchema.safeParse(body);
    if (!parsed.success) throw new BadRequestException(parsed.error.flatten());
    const { message, sessionId, voiceMode } = parsed.data;

    reply.hijack();
    const res = reply.raw;
    res.writeHead(200, {
      'content-type': 'text/event-stream; charset=utf-8',
      'cache-control': 'no-cache, no-transform',
      connection: 'keep-alive',
      'x-accel-buffering': 'no',
    });
    const send = (e: AgentEvent) => {
      const { type, ...data } = e;
      res.write(`event: ${type}\ndata: ${JSON.stringify(data)}\n\n`);
    };

    const abort = new AbortController();
    req.raw.on('close', () => abort.abort());

    try {
      await this.runner.run({
        mode: 'chat',
        prompt: voiceMode ? `${VOICE_NOTE}\n\n${message}` : message,
        resume: sessionId,
        onEvent: send,
        signal: abort.signal,
      });
    } catch (err) {
      // The runner already streamed an `error` event; only log the typed code here.
      if (!(err instanceof AgentRunError)) send({ type: 'error', message: 'internal error' });
      this.logger.warn(`chat run failed: ${err instanceof AgentRunError ? err.code : String(err)}`);
    } finally {
      res.end();
    }
  }
}
