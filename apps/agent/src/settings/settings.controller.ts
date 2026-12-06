import { BadRequestException, Body, Controller, Get, Put } from '@nestjs/common';
import { settingsSchema, type Settings } from '@agent/contracts';
import { SettingsService } from './settings.service';

@Controller('settings')
export class SettingsController {
  constructor(private readonly settings: SettingsService) {}

  @Get()
  get(): Promise<Settings> {
    return this.settings.get();
  }

  @Put()
  update(@Body() body: unknown): Promise<Settings> {
    const parsed = settingsSchema.safeParse(body);
    if (!parsed.success) throw new BadRequestException(parsed.error.flatten());
    return this.settings.update(parsed.data);
  }
}
