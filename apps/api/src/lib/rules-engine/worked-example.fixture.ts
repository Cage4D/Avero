import type { RulesSnapshot } from './types.js';

export const REQUIRES_MESSAGE = 'Carbon wheels need the Performance Package.';
export const EXCLUDES_MESSAGE =
    'Ivory leather is not available with Ivory Pearl paint.';
export const INCLUDES_MESSAGE =
    'The Performance Package includes carbon-ceramic brakes.';

/** The shared snapshot from Phase 5 "S-01 Worked examples" (trim gt-launch-edition). */
export const workedExampleSnapshot = (): RulesSnapshot => ({
    trim: { code: 'gt-launch-edition', basePrice: 18_950_000 },
    rulesVersion: 3,
    categories: [
        { code: 'paint', selection: 'single', required: true, sortOrder: 1 },
        { code: 'wheels', selection: 'single', required: true, sortOrder: 2 },
        { code: 'interior', selection: 'single', required: true, sortOrder: 3 },
        { code: 'package', selection: 'multi', required: false, sortOrder: 4 },
    ],
    options: [
        {
            code: 'paint-obsidian-black',
            category: 'paint',
            price: 0,
            isDefault: true,
            sortOrder: 1,
        },
        {
            code: 'paint-titanium-silver',
            category: 'paint',
            price: 290_000,
            isDefault: false,
            sortOrder: 2,
        },
        {
            code: 'paint-ivory-pearl',
            category: 'paint',
            price: 450_000,
            isDefault: false,
            sortOrder: 3,
        },
        {
            code: 'wheel-20-aero',
            category: 'wheels',
            price: 0,
            isDefault: true,
            sortOrder: 1,
        },
        {
            code: 'wheel-21-carbon',
            category: 'wheels',
            price: 1_200_000,
            isDefault: false,
            sortOrder: 2,
        },
        {
            code: 'trim-ivory-leather',
            category: 'interior',
            price: 0,
            isDefault: false,
            sortOrder: 1,
        },
        {
            code: 'trim-onyx-alcantara',
            category: 'interior',
            price: 0,
            isDefault: true,
            sortOrder: 2,
        },
        {
            code: 'pkg-performance',
            category: 'package',
            price: 840_000,
            isDefault: false,
            sortOrder: 1,
        },
        {
            code: 'brakes-carbon-ceramic',
            category: 'package',
            price: 650_000,
            isDefault: false,
            sortOrder: 2,
        },
    ],
    rules: [
        {
            type: 'requires',
            option: 'wheel-21-carbon',
            target: 'pkg-performance',
            message: REQUIRES_MESSAGE,
        },
        {
            type: 'excludes',
            option: 'trim-ivory-leather',
            target: 'paint-ivory-pearl',
            message: EXCLUDES_MESSAGE,
        },
        {
            type: 'includes',
            option: 'pkg-performance',
            target: 'brakes-carbon-ceramic',
            message: INCLUDES_MESSAGE,
        },
    ],
});
