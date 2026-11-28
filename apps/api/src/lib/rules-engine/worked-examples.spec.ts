import { Currency } from '../../common/enums/catalogue.js';
import { validateSelection } from './index.js';
import {
    EXCLUDES_MESSAGE,
    REQUIRES_MESSAGE,
    workedExampleSnapshot,
} from './worked-example.fixture.js';

const TRIM = 'gt-launch-edition';
const BASE = 18_950_000;
const RULES_VERSION = 3;

const price = (options: number) => ({
    base: BASE,
    options,
    total: BASE + options,
    currency: Currency.EUR,
});

const validate = (selected: string[]) =>
    validateSelection(workedExampleSnapshot(), selected);

// Q-RE-01: Phase 5 "S-01 Worked examples", reproduced exactly.
describe('S-01 worked examples (Q-RE-01)', () => {
    it('Example 1: the spec example, a requires conflict', () => {
        expect(
            validate([
                'paint-obsidian-black',
                'wheel-21-carbon',
                'trim-ivory-leather',
            ]),
        ).toEqual({
            trim: TRIM,
            valid: false,
            selected: [
                'paint-obsidian-black',
                'wheel-21-carbon',
                'trim-ivory-leather',
            ],
            included: [],
            conflicts: [
                {
                    type: 'requires',
                    option: 'wheel-21-carbon',
                    needs: 'pkg-performance',
                    message: REQUIRES_MESSAGE,
                    fix: { add: ['pkg-performance'], remove: [] },
                    fixPrice: 840_000,
                },
            ],
            price: price(1_200_000),
            rulesVersion: RULES_VERSION,
        });
    });

    it('Example 2: fix applied, includes adds the brakes at no cost', () => {
        expect(
            validate([
                'paint-obsidian-black',
                'wheel-21-carbon',
                'trim-ivory-leather',
                'pkg-performance',
            ]),
        ).toEqual({
            trim: TRIM,
            valid: true,
            selected: [
                'paint-obsidian-black',
                'wheel-21-carbon',
                'trim-ivory-leather',
                'pkg-performance',
            ],
            included: ['brakes-carbon-ceramic'],
            conflicts: [],
            price: price(2_040_000),
            rulesVersion: RULES_VERSION,
        });
    });

    it('Example 3: excludes', () => {
        expect(validate(['paint-ivory-pearl', 'trim-ivory-leather'])).toEqual({
            trim: TRIM,
            valid: false,
            selected: [
                'paint-ivory-pearl',
                'wheel-20-aero',
                'trim-ivory-leather',
            ],
            included: [],
            conflicts: [
                {
                    type: 'excludes',
                    option: 'trim-ivory-leather',
                    conflictsWith: 'paint-ivory-pearl',
                    message: EXCLUDES_MESSAGE,
                    fix: { add: [], remove: ['paint-ivory-pearl'] },
                    fixPrice: -450_000,
                },
            ],
            price: price(450_000),
            rulesVersion: RULES_VERSION,
        });
    });

    it('Example 4: single-select replacement, the last choice wins', () => {
        expect(
            validate(['paint-titanium-silver', 'paint-ivory-pearl']),
        ).toEqual({
            trim: TRIM,
            valid: true,
            selected: [
                'paint-ivory-pearl',
                'wheel-20-aero',
                'trim-onyx-alcantara',
            ],
            included: [],
            conflicts: [],
            price: price(450_000),
            rulesVersion: RULES_VERSION,
        });
    });

    it('Example 5: empty selection resolves to the defaults', () => {
        expect(validate([])).toEqual({
            trim: TRIM,
            valid: true,
            selected: [
                'paint-obsidian-black',
                'wheel-20-aero',
                'trim-onyx-alcantara',
            ],
            included: [],
            conflicts: [],
            price: price(0),
            rulesVersion: RULES_VERSION,
        });
    });

    it('Example 6: an included option selected explicitly is never charged twice', () => {
        expect(validate(['pkg-performance', 'brakes-carbon-ceramic'])).toEqual({
            trim: TRIM,
            valid: true,
            selected: [
                'paint-obsidian-black',
                'wheel-20-aero',
                'trim-onyx-alcantara',
                'pkg-performance',
            ],
            included: ['brakes-carbon-ceramic'],
            conflicts: [],
            price: price(840_000),
            rulesVersion: RULES_VERSION,
        });
    });
});
