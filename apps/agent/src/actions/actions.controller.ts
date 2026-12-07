import {
  BadRequestException,
  Body,
  Controller,
  Get,
  HttpCode,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Query,
} from '@nestjs/common';
import {
  createActionRequestSchema,
  listActionsQuerySchema,
  updateActionRequestSchema,
  type Action,
  type OkResponse,
} from '@agent/contracts';
import { ActionsService } from './actions.service';

@Controller('actions')
export class ActionsController {
  constructor(private readonly actions: ActionsService) {}

  /** GET /api/actions?status=PENDING */
  @Get()
  async list(@Query() query: unknown): Promise<Action[]> {
    const parsed = listActionsQuerySchema.safeParse(query);
    if (!parsed.success) throw new BadRequestException(parsed.error.flatten());
    return this.actions.list(parsed.data.status);
  }

  /** GET /api/actions/:id — status, Gmail message id once SENT, error if FAILED/UNKNOWN. */
  @Get(':id')
  async get(@Param('id', ParseUUIDPipe) id: string): Promise<Action> {
    return this.actions.get(id);
  }

  /** PATCH /api/actions/:id — edit a PENDING draft (to, cc, subject, body); 409 otherwise. */
  @Patch(':id')
  async update(@Param('id', ParseUUIDPipe) id: string, @Body() body: unknown): Promise<Action> {
    const parsed = updateActionRequestSchema.safeParse(body);
    if (!parsed.success) throw new BadRequestException(parsed.error.flatten());
    const { subject, body: text } = parsed.data.payload;
    if (!subject.trim() || !text.trim()) {
      throw new BadRequestException('subject and body must not be empty');
    }
    return this.actions.updateDraft(id, parsed.data.payload);
  }

  /** POST /api/actions — create a PENDING email draft; never sends. */
  @Post()
  async create(@Body() body: unknown): Promise<Action> {
    const parsed = createActionRequestSchema.safeParse(body);
    if (!parsed.success) throw new BadRequestException(parsed.error.flatten());
    return this.actions.createDraft(parsed.data);
  }

  /** POST /api/actions/:id/approve — explicit user approval; enqueues the send. */
  @Post(':id/approve')
  @HttpCode(200)
  async approve(@Param('id', ParseUUIDPipe) id: string): Promise<OkResponse> {
    await this.actions.approve(id);
    return { ok: true };
  }

  /** POST /api/actions/:id/reject */
  @Post(':id/reject')
  @HttpCode(200)
  async reject(@Param('id', ParseUUIDPipe) id: string): Promise<OkResponse> {
    await this.actions.reject(id);
    return { ok: true };
  }
}
