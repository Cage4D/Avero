import { Currency } from '../../common/enums/catalogue.js';
import { PRICE_CEILING } from '../../common/enums/rules-engine.js';
import { PriceOverflowError, validateSelection } from './index.js';
import { BASE_PRICE, option, rule, testSnapshot } from './snapshot.fixture.js';

describe('fixPrice (Q-RE-13)', () => {
    it('an add fix costs the added option, with its includes free', () => {
        const rules = [
            rule('requires', 'm1', 'm2'),
            rule('includes', 'm2', 'm3'),
        ];

        expect(
            validateSelection(testSnapshot(rules), ['m1']).conflicts[0]
                .fixPrice,
        ).toBe(2_000);
    });

    it('an add into an occupied single category is priced as a replacement (ruling 5)', () => {
        const result = validateSelection(
            testSnapshot([rule('requires', 'm1', 'a3')]),
            ['a2', 'm1'],
        );

        expect(result.conflicts[0].fixPrice).toBe(300 - 100);
    });

    it('a remove fix gives back the removed price', () => {
        const result = validateSelection(
            testSnapshot([rule('excludes', 'm1', 'm3')]),
            ['m1', 'm3'],
        );

        expect(result.conflicts[0].fixPrice).toBe(-3_000);
    });

    it('removing a default does not bring the default back', () => {
        const snapshot = testSnapshot([rule('excludes', 'm1', 'a1')], {
            options: testSnapshot().options.map((o) =>
                o.code === 'a1' ? { ...o, price: 50 } : o,
            ),
        });
        const [conflict] = validateSelection(snapshot, ['m1']).conflicts;

        expect(conflict.fix.remove).toEqual(['a1']);
        expect(conflict.fixPrice).toBe(-50);
    });
});

describe('S-02 pricing', () => {
    it('never charges an included option, even when also selected (Q-RE-14)', () => {
        const result = validateSelection(
            testSnapshot([rule('includes', 'm1', 'm2')]),
            ['m2', 'm1'],
        );

        expect(result.included).toEqual(['m2']);
        expect(result.price.options).toBe(1_000);
    });

    it('is base plus the selected options, in integer cents (Q-RE-15)', () => {
        const { price } = validateSelection(testSnapshot(), [
            'a3',
            'b1',
            'm1',
            'm2',
        ]);

        expect(price).toEqual({
            base: BASE_PRICE,
            options: 300 + 10 + 1_000 + 2_000,
            total: BASE_PRICE + 3_310,
            currency: Currency.EUR,
        });
        expect(Number.isInteger(price.total)).toBe(true);
    });

    it('counts zero-price options as zero', () => {
        expect(validateSelection(testSnapshot(), []).price.options).toBe(0);
    });

    it('accepts a total just under the ceiling', () => {
        const snapshot = testSnapshot([], {
            trim: { code: 'test-trim', basePrice: PRICE_CEILING - 1 },
        });

        expect(validateSelection(snapshot, []).price.total).toBe(
            PRICE_CEILING - 1,
        );
    });

    it('refuses a total that reaches the 2³¹−1 ceiling (ruling 10)', () => {
        const snapshot = testSnapshot([], {
            trim: { code: 'test-trim', basePrice: PRICE_CEILING - 100 },
            options: [option('a1', 'a', 100, 1, true)],
        });

        expect(() => validateSelection(snapshot, [])).toThrow(
            PriceOverflowError,
        );
    });
});
