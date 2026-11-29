import {
    AVERO_CODE_ALPHABET,
    AVERO_CODE_PATTERN,
} from '../common/enums/builds.js';
import {
    ACCEPT_BELOW,
    cryptoRandomSource,
    generateAveroCode,
    parseAveroCode,
    type RandomSource,
} from './avero-code.js';

/** Replays `bytes` in order, then repeats the last one. */
const fixed =
    (bytes: number[]): RandomSource =>
    (size) => {
        const out = bytes.splice(0, size);
        while (out.length < size) out.push(bytes.at(-1) ?? 0);
        return Uint8Array.from(out);
    };

const DRAWS = 100_000;

describe('AVERO Code generator (S-06)', () => {
    it('Q-DI-04: 100k crypto draws are well formed and unique', () => {
        const seen = new Set<string>();
        const counts = new Map<string, number>();
        const malformed: string[] = [];
        for (let i = 0; i < DRAWS; i++) {
            const code = generateAveroCode(cryptoRandomSource);
            // One assertion after the loop keeps 100k draws well under a second.
            if (!AVERO_CODE_PATTERN.test(code)) malformed.push(code);
            seen.add(code);
            for (const symbol of code.slice(3)) {
                counts.set(symbol, (counts.get(symbol) ?? 0) + 1);
            }
        }
        expect(malformed).toEqual([]);
        expect(seen.size).toBe(DRAWS);

        // 800k symbols over 31: ≈ 25,806 each (σ ≈ 0.6%). Without rejection
        // the first 8 symbols would land ~12% high; ±3% (≈ 5σ) catches that
        // and never flakes.
        const expected = (DRAWS * 8) / AVERO_CODE_ALPHABET.length;
        expect([...counts.keys()].sort().join('')).toBe(
            [...AVERO_CODE_ALPHABET].sort().join(''),
        );
        for (const count of counts.values()) {
            expect(Math.abs(count - expected) / expected).toBeLessThan(0.03);
        }
    });

    it('maps accepted bytes with mod 31 and skips bytes of 248 and above', () => {
        expect(ACCEPT_BELOW).toBe(248);
        const random = fixed([248, 255, 0, 1, 30, 31, 247, 249, 62, 100, 5]);
        // 0→2, 1→3, 30→Z, 31→2, 247→Z (247 mod 31 = 30), 62→2, 100→9, 5→7.
        expect(generateAveroCode(random)).toBe('AV-23Z2Z297');
    });

    it('is deterministic for a fixed source', () => {
        const bytes = Array.from({ length: 8 }, (_, i) => i * 3);
        expect(generateAveroCode(fixed([...bytes]))).toBe(
            generateAveroCode(fixed([...bytes])),
        );
    });
});

describe('AVERO Code parser (S-06)', () => {
    it.each([
        ['AV-7KQ2M9XD', 'AV-7KQ2M9XD'],
        ['av-7kq2m9xd', 'AV-7KQ2M9XD'],
        ['7kq2m9xd', 'AV-7KQ2M9XD'],
        [' AV-7KQ2 M9XD\n', 'AV-7KQ2M9XD'],
    ])('normalises %j to %s', (input, code) => {
        expect(parseAveroCode(input)).toBe(code);
    });

    it.each([
        ['a lookalike 0', 'AV-7KQ2M9X0'],
        ['a lookalike O', 'AV-7KQ2M9XO'],
        ['a lookalike 1', 'AV-7KQ2M9X1'],
        ['a lookalike I', 'AV-7KQ2M9XI'],
        ['a lookalike L', 'AV-7KQ2M9XL'],
        ['too short', 'AV-7KQ2M9X'],
        ['too long', 'AV-7KQ2M9XDD'],
        ['punctuation', 'AV-7KQ2-M9X'],
        ['empty', ''],
        ['a doubled prefix', 'AV-AV-7KQ2M9'],
    ])('rejects %s', (_, input) => {
        expect(parseAveroCode(input)).toBeNull();
    });
});
