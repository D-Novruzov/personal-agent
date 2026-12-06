import { Module } from '@nestjs/common';
import { AgentModule } from '@agent/agent';
import { ExecuteApprovedActionConsumer } from './execute-approved-action.consumer';
import { JobsService } from './jobs.service';
import { RunAlertsConsumer } from './run-alerts.consumer';
import { RunBriefConsumer } from './run-brief.consumer';

@Module({
  imports: [AgentModule],
  providers: [RunBriefConsumer, RunAlertsConsumer, ExecuteApprovedActionConsumer, JobsService],
})
export class JobsModule {}
