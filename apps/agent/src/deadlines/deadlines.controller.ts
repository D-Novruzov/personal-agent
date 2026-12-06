import {
  BadRequestException,
  Body,
  Controller,
  Get,
  Param,
  ParseUUIDPipe,
  Patch,
} from '@nestjs/common';
import {
  updateDeadlineRequestSchema,
  type Deadline,
} from '@agent/contracts';
import { DeadlinesService } from './deadlines.service';

@Controller('deadlines')
export class DeadlinesController {
  constructor(private readonly deadlines: DeadlinesService) {}

  @Get()
  list(): Promise<Deadline[]> {
    return this.deadlines.list();
  }

  @Patch(':id')
  async update(@Param('id', ParseUUIDPipe) id: string, @Body() body: unknown): Promise<Deadline> {
    const parsed = updateDeadlineRequestSchema.safeParse(body);
    if (!parsed.success) throw new BadRequestException(parsed.error.flatten());
    return this.deadlines.update(id, parsed.data);
  }
}
