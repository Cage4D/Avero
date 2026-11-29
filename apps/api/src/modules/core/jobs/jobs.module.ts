import { Module } from '@nestjs/common';
import { CLOCK, systemClock } from '../../../common/clock/clock.js';
import { JournalModule } from '../journal/journal.module.js';
import { CronController } from './cron.controller.js';
import { JobsService } from './jobs.service.js';
import { RetentionService } from './retention.service.js';

@Module({
    imports: [JournalModule],
    controllers: [CronController],
    providers: [
        JobsService,
        RetentionService,
        { provide: CLOCK, useValue: systemClock },
    ],
})
export class JobsModule {}
