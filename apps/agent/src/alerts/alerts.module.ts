import { Module } from '@nestjs/common';
import { AlertsController } from './alerts.controller';

/** "Run alerts now". DailyAlertsJob comes from the global TicksModule. */
@Module({ controllers: [AlertsController] })
export class AlertsModule {}
