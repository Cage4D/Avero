import { isReplay, type Registration } from './asset-replay.js';

const STORED: Registration = {
    environmentUrl: 'https://h/gt/2027.01.3/gt-environment.hdr',
    files: [
        {
            tier: 'desktop',
            url: 'https://h/gt/2027.01.3/gt-desktop.glb',
            bytes: 10,
        },
        {
            tier: 'mobile',
            url: 'https://h/gt/2027.01.3/gt-mobile.glb',
            bytes: 5,
        },
    ],
};

describe('isReplay (S-16 step 2)', () => {
    it('matches the same files in any order', () => {
        expect(
            isReplay(STORED, { ...STORED, files: [...STORED.files].reverse() }),
        ).toBe(true);
    });

    it.each([
        [
            'another environment URL',
            { ...STORED, environmentUrl: 'https://h/x.hdr' },
        ],
        [
            'another size',
            {
                ...STORED,
                files: [{ ...STORED.files[0], bytes: 11 }, STORED.files[1]],
            },
        ],
        [
            'an added poster',
            {
                ...STORED,
                files: [
                    ...STORED.files,
                    { tier: 'poster', url: 'https://h/p.webp', bytes: 1 },
                ],
            },
        ],
        ['a dropped file', { ...STORED, files: [STORED.files[0]] }],
    ])('is not a replay with %s', (_, request) => {
        expect(isReplay(STORED, request)).toBe(false);
    });
});
