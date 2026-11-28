import { setTimeout as sleep } from 'node:timers/promises';
import { ETAG_OUTSIDE_REQUEST } from '../enums/cache.js';
import { EtagContext, type EtagSlot } from './etag-context.js';

describe('EtagContext', () => {
    const context = new EtagContext();

    it('stores the tag in the slot of the surrounding run', () => {
        const slot: EtagSlot = {};
        EtagContext.run(slot, () => context.set('W/"a"'));
        expect(slot.tag).toBe('W/"a"');
    });

    it('returns what the callback returns', () => {
        expect(EtagContext.run({}, () => 42)).toBe(42);
    });

    it('rejects a set outside any run', () => {
        expect(() => context.set('W/"a"')).toThrow(ETAG_OUTSIDE_REQUEST);
    });

    it('keeps concurrent requests apart across awaits', async () => {
        const request = async (tag: string, delayMs: number) => {
            const slot: EtagSlot = {};
            await EtagContext.run(slot, async () => {
                await sleep(delayMs);
                context.set(tag);
                await sleep(delayMs);
            });
            return slot.tag;
        };

        const tags = await Promise.all([
            request('W/"slow"', 20),
            request('W/"fast"', 1),
            request('W/"mid"', 10),
        ]);

        expect(tags).toEqual(['W/"slow"', 'W/"fast"', 'W/"mid"']);
    });
});
