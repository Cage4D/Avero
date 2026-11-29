import type { Clock } from '../../../common/clock/clock.js';
import type { RetentionRepo } from '../../../common/repos/retention.repo.js';
import {
    ENQUIRY_RETENTION_MS,
    RETENTION_BATCH_SIZE,
    RETENTION_BUDGET_MS,
    SESSION_RETENTION_MS,
} from '../../../common/enums/jobs.js';
import { RetentionService } from './retention.service.js';

const NOW = new Date('2026-11-29T03:00:00.000Z');
const ids = (n: number) => Array.from({ length: n }, (_, i) => `e${i}`);

/** A clock that advances `stepMs` on every read after the first. */
const steppingClock = (stepMs: number): Clock => {
    let t = NOW.getTime();
    let first = true;
    return {
        now: () => {
            if (!first) t += stepMs;
            first = false;
            return new Date(t);
        },
    };
};

const setup = (batches: number[], clock: Clock = steppingClock(0)) => {
    const findEnquiryIdsBefore = jest.fn();
    for (const size of batches)
        findEnquiryIdsBefore.mockResolvedValueOnce(ids(size));
    const deleteEnquiries = jest.fn((batch: string[]) =>
        Promise.resolve(batch.length),
    );
    const deleteSessionsEndedBefore = jest.fn().mockResolvedValue(3);
    const repo = {
        findEnquiryIdsBefore,
        deleteEnquiries,
        deleteSessionsEndedBefore,
    } as unknown as RetentionRepo;
    return {
        service: new RetentionService(repo, clock),
        findEnquiryIdsBefore,
        deleteEnquiries,
        deleteSessionsEndedBefore,
    };
};

describe('RetentionService (S-10)', () => {
    it('deletes in batches until a short batch, then stale sessions, and counts both', async () => {
        const {
            service,
            findEnquiryIdsBefore,
            deleteEnquiries,
            deleteSessionsEndedBefore,
        } = setup([RETENTION_BATCH_SIZE, RETENTION_BATCH_SIZE, 12]);

        await expect(service.run()).resolves.toEqual({
            deletedEnquiries: 2 * RETENTION_BATCH_SIZE + 12,
            deletedSessions: 3,
        });
        expect(findEnquiryIdsBefore).toHaveBeenCalledTimes(3);
        expect(findEnquiryIdsBefore).toHaveBeenCalledWith(
            new Date(NOW.getTime() - ENQUIRY_RETENTION_MS),
            RETENTION_BATCH_SIZE,
        );
        expect(deleteEnquiries).toHaveBeenCalledTimes(3);
        expect(deleteSessionsEndedBefore).toHaveBeenCalledWith(
            new Date(NOW.getTime() - SESSION_RETENTION_MS),
        );
    });

    it('deletes nothing when nothing is old enough (a second run, Q-RL-05)', async () => {
        const { service, deleteEnquiries } = setup([0]);
        await expect(service.run()).resolves.toMatchObject({
            deletedEnquiries: 0,
        });
        expect(deleteEnquiries).not.toHaveBeenCalled();
    });

    it('stops starting batches once the time budget is spent', async () => {
        // Each clock read after the first moves 20 s: batches start at 0 s and 20 s; 40 s is under 50 s too.
        const { service, findEnquiryIdsBefore } = setup(
            Array<number>(10).fill(RETENTION_BATCH_SIZE),
            steppingClock(RETENTION_BUDGET_MS / 2.5),
        );
        const result = await service.run();
        expect(findEnquiryIdsBefore).toHaveBeenCalledTimes(2);
        expect(result.deletedEnquiries).toBe(2 * RETENTION_BATCH_SIZE);
    });
});
