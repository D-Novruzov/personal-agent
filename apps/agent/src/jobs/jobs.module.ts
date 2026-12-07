import { Module } from '@nestjs/common';
import { AgentModule } from '@agent/agent';
import { ApprovedActionSweep } from './approved-action-sweep';
import { ExecuteApprovedActionConsumer } from './execute-approved-action.consumer';
import { JobFailedConsumer } from './job-failed.consumer';
import { JobsController } from './jobs.controller';
import { JobsService } from './jobs.service';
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
    ApprovedActionSweep,
    JobsService,
  ],
})
export class JobsModule {}
