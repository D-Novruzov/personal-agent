import { BadRequestException, Body, Controller, Get, Put } from '@nestjs/common';
import { settingsUpdateSchema, type Settings } from '@agent/contracts';
import { SettingsService } from './settings.service';

@Controller('settings')
export class SettingsController {
  constructor(private readonly settings: SettingsService) {}

  @Get()
  get(): Promise<Settings> {
    return this.settings.get();
  }

  /** PUT /api/settings: any subset of the settings; returns all of them. */
  @Put()
  update(@Body() body: unknown): Promise<Settings> {
    const parsed = settingsUpdateSchema.safeParse(body);
    if (!parsed.success) throw new BadRequestException(parsed.error.flatten());
    return this.settings.update(parsed.data);
  }
}
