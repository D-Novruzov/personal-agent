import { BadRequestException, Body, Controller, Logger, Post, Req, Res } from '@nestjs/common';
import type { FastifyReply, FastifyRequest } from 'fastify';
import { AgentOptions, checkInit, loadSdk } from '@agent/agent';
import { chatRequestSchema } from '@agent/contracts';
import { SseEventMapper, type ChatEvent } from './sse-events';

const VOICE_NOTE = '[voice input — answer in 1-3 short spoken sentences, no Markdown]';

/**
 * POST /api/chat — Server-Sent Events.
 * Events: token | tool | done (carries sessionId) | error — see libs/contracts/src/web.ts.
 * The session lives only in the SDK; the client sends sessionId back to continue.
 */
@Controller('chat')
export class ChatController {
  private readonly logger = new Logger(ChatController.name);

  constructor(private readonly agentOptions: AgentOptions) {}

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
    const send = (e: ChatEvent) => {
      const { type, ...data } = e;
      res.write(`event: ${type}\ndata: ${JSON.stringify(data)}\n\n`);
    };

    const abortController = new AbortController();
    req.raw.on('close', () => abortController.abort());
    const sse = new SseEventMapper();

    try {
      const { query } = await loadSdk();
      const options = await this.agentOptions.build('chat', { resume: sessionId });
      const prompt = voiceMode ? `${VOICE_NOTE}\n\n${message}` : message;

      for await (const msg of query({ prompt, options: { ...options, abortController } })) {
        checkInit(msg, options);
        for (const event of sse.map(msg)) send(event);
      }
    } catch (err) {
      // query() throws after an error result; the mapper already sent `error` for it.
      if (!sse.ended) send({ type: 'error', message: 'internal error' });
      this.logger.warn(`chat run failed: ${err instanceof Error ? err.message : String(err)}`);
    } finally {
      res.end();
    }
  }
}
