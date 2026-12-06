import {
  BadRequestException,
  Controller,
  Get,
  HttpCode,
  Param,
  ParseUUIDPipe,
  Post,
  Query,
} from '@nestjs/common';
import { listActionsQuerySchema, type Action, type OkResponse } from '@agent/contracts';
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
