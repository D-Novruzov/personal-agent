import { Module } from '@nestjs/common';
import { BriefController } from './brief.controller';

@Module({ controllers: [BriefController] })
export class BriefModule {}
