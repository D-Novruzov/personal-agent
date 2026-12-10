import { Module } from '@nestjs/common';
import { AgentModule } from '@agent/agent';
import { AlertEnricher } from './alert-enricher';
import { ApprovedActionSweep } from './approved-action-sweep';
import { ExecuteApprovedActionConsumer } from './execute-approved-action.consumer';
import { JobFailedConsumer } from './job-failed.consumer';
import { JobsController } from './jobs.controller';
import { JobNotifier } from './job-notifier';
import { JobsService } from './jobs.service';
import { NotifyFailureConsumer } from './notify-failure.consumer';
import { RunAlertsConsumer } from './run-alerts.consumer';
import { RunBriefConsumer } from './run-brief.consumer';

@Module({
  imports: [AgentModule],
  controllers: [JobsController],
  providers: [
    RunBriefConsumer,
    RunAlertsConsumer,
    ExecuteApprovedActionConsumer,
    JobFailedConsumer,
    NotifyFailureConsumer,
    JobNotifier,
    AlertEnricher,
    ApprovedActionSweep,
    JobsService,
  ],
})
export class JobsModule {}
