import { Module } from '@nestjs/common';
import { SessionLifecycleService } from './session-lifecycle.service.js';

/** Generates class sessions from weekly schedules. Email delivery is not involved. */
@Module({
  providers: [SessionLifecycleService],
  exports: [SessionLifecycleService],
})
export class SessionsModule {}
