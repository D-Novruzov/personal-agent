import {
  BadRequestException,
  Body,
  Controller,
  Inject,
  Logger,
  Post,
  Req,
  Res,
} from '@nestjs/common';
import type { FastifyReply, FastifyRequest } from 'fastify';
import {
  AgentOptions,
  checkInit,
  loadSdk,
  PromptLoader,
  replyLanguageSetting,
  voiceLanguageSetting,
} from '@agent/agent';
import { SETTINGS_REPOSITORY } from '@agent/core';
import type { SettingsRepository } from '@agent/core';
import { chatRequestSchema } from '@agent/contracts';
import type { ChatEvent } from './sse-events';
import { streamChatTurn } from './chat-run';
import { chatPrompt } from './chat-prompt';

/**
 * POST /api/chat — Server-Sent Events.
 * Events: token | tool | done (carries sessionId) | error | reset — see libs/contracts/src/web.ts.
 * The session lives only in the SDK; the client sends sessionId back to continue.
 * A sessionId the SDK can no longer resume starts a fresh session (`reset` event).
 */
@Controller('chat')
export class ChatController {
  private readonly logger = new Logger(ChatController.name);
  private readonly prompts = new PromptLoader();

  constructor(
    private readonly agentOptions: AgentOptions,
    @Inject(SETTINGS_REPOSITORY) private readonly settings: SettingsRepository,
  ) {}

  @Post()
  async chat(
    @Body() body: unknown,
    @Req() req: FastifyRequest,
    @Res() reply: FastifyReply,
  ): Promise<void> {
    const parsed = chatRequestSchema.safeParse(body);
    if (!parsed.success) throw new BadRequestException(parsed.error.flatten());
    const { sessionId } = parsed.data;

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

    try {
      const { query } = await loadSdk();
      const [replyLanguage, voiceLanguage] = await Promise.all([
        replyLanguageSetting(this.settings),
        voiceLanguageSetting(this.settings),
      ]);
      const prompt = chatPrompt(parsed.data, { replyLanguage, voiceLanguage }, this.prompts);
      const agentOptions = this.agentOptions;
      const start = async function* (resume: string | undefined) {
        if (abortController.signal.aborted) return;
        const options = await agentOptions.build('chat', { resume });
        for await (const msg of query({ prompt, options: { ...options, abortController } })) {
          checkInit(msg, options);
          yield msg;
        }
      };
      await streamChatTurn(start, sessionId, send, (m) => this.logger.warn(m));
    } catch (err) {
      send({ type: 'error', message: 'internal error' });
      this.logger.warn(`chat setup failed: ${err instanceof Error ? err.message : String(err)}`);
    } finally {
      res.end();
    }
  }
}
