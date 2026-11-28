import {
    buildCatalogueSnapshot,
    rulesSnapshotFor,
} from './configurator-snapshot.js';
import type { SnapshotRows } from './configurator-snapshot.types.js';

const category = (code: string, sortOrder: number, required = false) => ({
    code,
    name: code.toUpperCase(),
    selection: 'single' as const,
    required,
    sortOrder,
});

const PAINT = category('paint', 0, true);
const WHEELS = category('wheels', 1);

const option = (
    id: string,
    cat: ReturnType<typeof category>,
    sortOrder: number,
    isDefault = false,
) => ({
    id,
    code: id,
    name: `Name ${id}`,
    description: null,
    swatchHex: null,
    thumbnailUrl: null,
    isDefault,
    sortOrder,
    category: cat,
});

const BLACK = option('paint-black', PAINT, 0, true);
const SILVER = option('paint-silver', PAINT, 1);
const AERO = option('wheel-aero', WHEELS, 0, true);
const CARBON = option('wheel-carbon', WHEELS, 1);
/** Offered on no trim: rules that touch it must disappear. */
const ORPHAN = 'paint-orphan';

const rule = (
    type: SnapshotRows['rules'][number]['type'],
    optionId: string,
    targetOptionId: string | null,
    trimId: string | null = null,
) => ({
    type,
    optionId,
    targetOptionId,
    trimId,
    message: `${type} ${optionId}`,
});

const rows = (): SnapshotRows => ({
    model: {
        code: 'gt',
        trims: [
            {
                id: 't-launch',
                code: 'gt-launch',
                name: 'Launch',
                basePrice: 100,
            },
            { id: 't-sport', code: 'gt-sport', name: 'Sport', basePrice: 200 },
        ],
    },
    // Deliberately out of order: the output must not depend on row order.
    trimOptions: [
        { trimId: 't-sport', price: 30, option: CARBON },
        { trimId: 't-launch', price: 0, option: AERO },
        { trimId: 't-sport', price: 0, option: AERO },
        { trimId: 't-launch', price: 5, option: SILVER },
        { trimId: 't-sport', price: 0, option: BLACK },
        { trimId: 't-launch', price: 0, option: BLACK },
    ],
    rules: [
        rule('requires', 'wheel-carbon', 'paint-black'),
        rule('excludes', 'paint-silver', 'wheel-carbon'),
        rule('default', 'wheel-aero', null, 't-launch'),
        rule('requires', 'paint-silver', ORPHAN),
        rule('includes', ORPHAN, 'paint-black'),
    ],
    rulesVersion: 7,
});

describe('buildCatalogueSnapshot', () => {
    const snapshot = buildCatalogueSnapshot(rows());

    it('keeps model, version and trim order', () => {
        expect(snapshot.model).toBe('gt');
        expect(snapshot.rulesVersion).toBe(7);
        expect(snapshot.trims.map((t) => t.code)).toEqual([
            'gt-launch',
            'gt-sport',
        ]);
    });

    it('orders categories, then options by category and sort order', () => {
        expect(snapshot.categories.map((c) => c.code)).toEqual([
            'paint',
            'wheels',
        ]);
        expect(snapshot.options.map((o) => o.code)).toEqual([
            'paint-black',
            'paint-silver',
            'wheel-aero',
            'wheel-carbon',
        ]);
    });

    it('prices each option only on the trims that offer it, in trim order', () => {
        const prices = Object.fromEntries(
            snapshot.options.map((o) => [o.code, o.prices]),
        );
        expect(prices).toEqual({
            'paint-black': { 'gt-launch': 0, 'gt-sport': 0 },
            'paint-silver': { 'gt-launch': 5 },
            'wheel-aero': { 'gt-launch': 0, 'gt-sport': 0 },
            'wheel-carbon': { 'gt-sport': 30 },
        });
        expect(Object.keys(prices['paint-black'])).toEqual([
            'gt-launch',
            'gt-sport',
        ]);
    });

    it('drops rules touching an option offered nowhere, and maps ids to codes', () => {
        expect(snapshot.rules).toEqual([
            {
                type: 'default',
                option: 'wheel-aero',
                target: null,
                trim: 'gt-launch',
                message: 'default wheel-aero',
            },
            {
                type: 'excludes',
                option: 'paint-silver',
                target: 'wheel-carbon',
                trim: null,
                message: 'excludes paint-silver',
            },
            {
                type: 'requires',
                option: 'wheel-carbon',
                target: 'paint-black',
                trim: null,
                message: 'requires wheel-carbon',
            },
        ]);
    });

    it('drops rules scoped to a trim of another model', () => {
        const input = rows();
        input.rules.push(
            rule('requires', 'paint-black', 'wheel-aero', 't-other'),
        );
        expect(buildCatalogueSnapshot(input).rules).toHaveLength(3);
    });

    it('breaks ties by category code, then rule target and trim', () => {
        const input = rows();
        const brakes = category('brakes', 1); // same sortOrder as wheels
        input.trimOptions.push(
            {
                trimId: 't-launch',
                price: 0,
                option: option('brake-ceramic', brakes, 0),
            },
            // Same category and sortOrder as paint-silver: code decides.
            {
                trimId: 't-launch',
                price: 0,
                option: option('paint-ash', PAINT, 1),
            },
        );
        input.rules.push(
            rule('requires', 'paint-black', 'wheel-aero', 't-launch'),
            rule('requires', 'paint-black', 'wheel-aero'),
            rule('requires', 'paint-black', 'brake-ceramic'),
            // A targeted default next to the seeded plain one (S-05 allows both).
            rule('default', 'wheel-aero', 'paint-black'),
        );
        const snapshot = buildCatalogueSnapshot(input);

        expect(snapshot.categories.map((c) => c.code)).toEqual([
            'paint',
            'brakes',
            'wheels',
        ]);
        expect(snapshot.options.map((o) => o.code)).toEqual([
            'paint-black',
            'paint-ash',
            'paint-silver',
            'brake-ceramic',
            'wheel-aero',
            'wheel-carbon',
        ]);
        expect(
            snapshot.rules
                .filter((r) => r.option === 'paint-black')
                .map((r) => [r.target, r.trim]),
        ).toEqual([
            ['brake-ceramic', null],
            ['wheel-aero', null],
            ['wheel-aero', 'gt-launch'],
        ]);
        expect(
            snapshot.rules
                .filter((r) => r.type === 'default')
                .map((r) => [r.target, r.trim]),
        ).toEqual([
            [null, 'gt-launch'],
            ['paint-black', null],
        ]);
    });

    it('is independent of row order', () => {
        const reversed = rows();
        reversed.trimOptions.reverse();
        reversed.rules.reverse();
        expect(buildCatalogueSnapshot(reversed)).toEqual(snapshot);
    });
});

describe('rulesSnapshotFor', () => {
    const snapshot = buildCatalogueSnapshot(rows());

    it('returns undefined for a trim the model does not have', () => {
        expect(rulesSnapshotFor(snapshot, 'rs-base')).toBeUndefined();
    });

    it('builds S-01 input for one trim: its offers, prices and rules', () => {
        expect(rulesSnapshotFor(snapshot, 'gt-launch')).toEqual({
            trim: { code: 'gt-launch', basePrice: 100 },
            rulesVersion: 7,
            categories: [
                {
                    code: 'paint',
                    selection: 'single',
                    required: true,
                    sortOrder: 0,
                },
                {
                    code: 'wheels',
                    selection: 'single',
                    required: false,
                    sortOrder: 1,
                },
            ],
            options: [
                {
                    code: 'paint-black',
                    category: 'paint',
                    price: 0,
                    isDefault: true,
                    sortOrder: 0,
                },
                {
                    code: 'paint-silver',
                    category: 'paint',
                    price: 5,
                    isDefault: false,
                    sortOrder: 1,
                },
                {
                    code: 'wheel-aero',
                    category: 'wheels',
                    price: 0,
                    isDefault: true,
                    sortOrder: 0,
                },
            ],
            // Carbon is not offered on Launch, so both carbon rules drop out.
            rules: [
                {
                    type: 'default',
                    option: 'wheel-aero',
                    target: null,
                    message: 'default wheel-aero',
                },
            ],
        });
    });

    it('omits rules scoped to another trim and categories with no offer', () => {
        const sport = rulesSnapshotFor(snapshot, 'gt-sport');
        expect(sport?.rules.map((r) => `${r.type}:${r.option}`)).toEqual([
            'requires:wheel-carbon',
        ]);
        expect(sport?.options.map((o) => o.code)).toEqual([
            'paint-black',
            'wheel-aero',
            'wheel-carbon',
        ]);

        const onlyWheels = rows();
        onlyWheels.trimOptions = onlyWheels.trimOptions.filter(
            (o) => o.option.category.code === 'wheels',
        );
        expect(
            rulesSnapshotFor(
                buildCatalogueSnapshot(onlyWheels),
                'gt-sport',
            )?.categories.map((c) => c.code),
        ).toEqual(['wheels']);
    });
});
