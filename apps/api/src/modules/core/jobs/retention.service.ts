import { Inject, Injectable, Logger } from '@nestjs/common';
import { CLOCK, type Clock } from '../../../common/clock/clock.js';
import { RetentionRepo } from '../../../common/repos/retention.repo.js';
import {
    ENQUIRY_RETENTION_MS,
    RETENTION_BATCH_SIZE,
    RETENTION_BUDGET_MS,
    SESSION_RETENTION_MS,
} from '../../../common/enums/jobs.js';
import type { RetentionResultDto } from './dto/index.js';

/**
 * S-10: deletes enquiries past 90 days in batches until none remain or the
 * time budget is spent, then admin sessions that ended over 30 days ago.
 * Every delete is by cutoff, so a repeated or overlapping run deletes nothing
 * new (idempotent, I-06).
 */
@Injectable()
export class RetentionService {
    private readonly logger = new Logger(RetentionService.name);

    constructor(
        private readonly retentionRepo: RetentionRepo,
        @Inject(CLOCK) private readonly clock: Clock,
    ) {}

    async run(): Promise<RetentionResultDto> {
        const startedAt = this.clock.now();
        const enquiryCutoff = new Date(
            startedAt.getTime() - ENQUIRY_RETENTION_MS,
        );
        const sessionCutoff = new Date(
            startedAt.getTime() - SESSION_RETENTION_MS,
        );

        let deletedEnquiries = 0;
        let finished = false;
        while (
            this.clock.now().getTime() - startedAt.getTime() <
            RETENTION_BUDGET_MS
        ) {
            const ids = await this.retentionRepo.findEnquiryIdsBefore(
                enquiryCutoff,
                RETENTION_BATCH_SIZE,
            );
            if (ids.length > 0) {
                deletedEnquiries +=
                    await this.retentionRepo.deleteEnquiries(ids);
            }
            if (ids.length < RETENTION_BATCH_SIZE) {
                finished = true;
                break;
            }
        }
        if (!finished) {
            this.logger.warn(
                `Retention budget spent after ${deletedEnquiries} enquiries; the rest goes next run`,
            );
        }

        const deletedSessions =
            await this.retentionRepo.deleteSessionsEndedBefore(sessionCutoff);
        this.logger.log(
            `Retention deleted ${deletedEnquiries} enquiries and ${deletedSessions} admin sessions`,
        );
        return { deletedEnquiries, deletedSessions };
    }
}
