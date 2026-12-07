import { Module } from '@nestjs/common';
import { PushController } from './push.controller';

/** Web push endpoints. The NOTIFIER adapter itself is bound in AdaptersModule. */
@Module({ controllers: [PushController] })
export class PushModule {}
