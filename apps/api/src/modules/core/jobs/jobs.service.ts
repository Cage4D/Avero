import { Inject, Injectable } from '@nestjs/common';
import { CLOCK, type Clock } from '../../../common/clock/clock.js';
import { AlertSpan } from '../../../common/enums/observability.js';
import { recordAlertSpan } from '../../../common/observability/span-errors.js';
import {
    JournalRevalidationService,
    type PublishDueResult,
} from '../journal/journal-revalidation.service.js';
import { RetentionService } from './retention.service.js';
import type { RetentionResultDto } from './dto/index.js';

/** The two Vercel Cron jobs (Phase 7 §13). Publishing logic stays in the journal (S-12). */
@Injectable()
export class JobsService {
    constructor(
        private readonly retention: RetentionService,
        private readonly journal: JournalRevalidationService,
        @Inject(CLOCK) private readonly clock: Clock,
    ) {}

    /** E-37 (I-06). The span marks a completed run; Grafana alerts when none lands in 2 days (I-13). */
    async runRetention(): Promise<RetentionResultDto> {
        const result = await this.retention.run();
        recordAlertSpan(AlertSpan.RETENTION_COMPLETED);
        return result;
    }

    /** E-38 (I-07): publish due articles and retry stale revalidations. */
    publishDueArticles(): Promise<PublishDueResult> {
        return this.journal.publishDue(this.clock.now());
    }
}
