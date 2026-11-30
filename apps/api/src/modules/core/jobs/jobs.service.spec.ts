import { recordSpans } from '../../../../test/fixtures/spans.js';
import { AlertSpan } from '../../../common/enums/observability.js';
import type { Clock } from '../../../common/clock/clock.js';
import type { JournalRevalidationService } from '../journal/journal-revalidation.service.js';
import type { RetentionService } from './retention.service.js';
import { JobsService } from './jobs.service.js';

describe('JobsService', () => {
    const now = new Date('2026-11-29T10:15:00.000Z');
    const clock: Clock = { now: () => now };

    it("E-38 passes the clock's now to the journal and returns its counts", async () => {
        const counts = { published: 1, revalidated: 2, failed: 0 };
        const publishDue = jest.fn().mockResolvedValue(counts);
        const service = new JobsService(
            { run: jest.fn() } as unknown as RetentionService,
            { publishDue } as unknown as JournalRevalidationService,
            clock,
        );
        await expect(service.publishDueArticles()).resolves.toBe(counts);
        expect(publishDue).toHaveBeenCalledWith(now);
    });

    it('E-37 returns the retention counts', async () => {
        const counts = { deletedEnquiries: 4, deletedSessions: 1 };
        const service = new JobsService(
            {
                run: jest.fn().mockResolvedValue(counts),
            } as unknown as RetentionService,
            { publishDue: jest.fn() } as unknown as JournalRevalidationService,
            clock,
        );
        await expect(service.runRetention()).resolves.toBe(counts);
    });

    it('E-37 records a completed-run span the missed-retention alert counts (I-13)', async () => {
        const recorder = recordSpans();
        const service = new JobsService(
            {
                run: jest.fn().mockResolvedValue({ deletedEnquiries: 0 }),
            } as unknown as RetentionService,
            { publishDue: jest.fn() } as unknown as JournalRevalidationService,
            clock,
        );
        await service.runRetention();
        expect(recorder.spans().map((s) => s.name)).toEqual([
            AlertSpan.RETENTION_COMPLETED,
        ]);
        await recorder.stop();
    });
});
