import { ENQUIRY_STATUSES, ENQUIRY_TYPES } from '../common/enums/enquiries.js';
import { canTransition } from './enquiry-status.js';

/** Written out independently of the implementation's table (Phase 3 §5). */
const ALLOWED = new Set([
    'general:new>contacted',
    'general:new>closed',
    'general:contacted>closed',
    'general:scheduled>closed',
    'vehicle:new>contacted',
    'vehicle:new>closed',
    'vehicle:contacted>closed',
    'vehicle:scheduled>closed',
    'test_drive:new>contacted',
    'test_drive:new>closed',
    'test_drive:contacted>scheduled',
    'test_drive:contacted>closed',
    'test_drive:scheduled>closed',
]);

const cases = ENQUIRY_TYPES.flatMap((type) =>
    ENQUIRY_STATUSES.flatMap((from) =>
        ENQUIRY_STATUSES.map((to) => {
            const key = `${type}:${from}>${to}`;
            return [key, type, from, to, ALLOWED.has(key)] as const;
        }),
    ),
);

describe('canTransition (S-09, Q-RE-23)', () => {
    it('covers 4 × 4 × 3 cases', () => {
        expect(cases).toHaveLength(48);
    });

    it.each(cases)('%s → %p', (_key, type, from, to, allowed) => {
        expect(canTransition(type, from, to)).toBe(allowed);
    });
});
