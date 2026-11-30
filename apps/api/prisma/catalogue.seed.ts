import {
    ModelStatus,
    Prisma,
    RuleType,
    SelectionMode,
} from '../generated/prisma/client.js';
import { parseTrimSpecs } from '../src/lib/trim-specs.js';

// Catalogue seed (Phase 3 §13). Category and option codes must match
// OPTION_CODES and CATEGORY_CODES in @avero/contract; the catalogue
// integration test fails when they drift.

const MODELS = [
    {
        code: 'gt',
        name: 'AVERO GT',
        tagline: 'Grand touring, redrawn.',
        status: ModelStatus.live,
    },
    { code: 'rs', name: 'AVERO RS', tagline: null, status: ModelStatus.teaser },
    { code: 'x', name: 'AVERO X', tagline: null, status: ModelStatus.teaser },
];

const GT_DIMENSIONS = {
    lengthMm: 4820,
    widthMm: 1990,
    heightMm: 1290,
    wheelbaseMm: 2850,
};

const TRIMS = [
    {
        code: 'gt-launch-edition',
        model: 'gt',
        name: 'Launch Edition',
        basePrice: 18950000,
        specs: {
            powerKw: 485,
            torqueNm: 800,
            zeroTo100S: 3.4,
            topSpeedKmh: 315,
            weightKg: 1790,
            extras: {
                drivetrain: 'All-wheel drive',
                seats: 4,
                ...GT_DIMENSIONS,
            },
        },
    },
    {
        code: 'gt-touring',
        model: 'gt',
        name: 'Touring',
        basePrice: 16450000,
        specs: {
            powerKw: 420,
            torqueNm: 720,
            zeroTo100S: 3.9,
            topSpeedKmh: 300,
            weightKg: 1760,
            extras: {
                drivetrain: 'All-wheel drive',
                seats: 4,
                ...GT_DIMENSIONS,
            },
        },
    },
];

const CATEGORIES = [
    {
        code: 'paint',
        name: 'Paint',
        selection: SelectionMode.single,
        required: true,
    },
    {
        code: 'wheels',
        name: 'Wheels',
        selection: SelectionMode.single,
        required: true,
    },
    {
        code: 'interior',
        name: 'Interior',
        selection: SelectionMode.single,
        required: false,
    },
    {
        code: 'package',
        name: 'Packages',
        selection: SelectionMode.multi,
        required: false,
        rendersIn3d: false,
    },
];

/** `price` is the same on every GT trim, in EUR cents. */
const OPTIONS = [
    {
        code: 'paint-obsidian-black',
        category: 'paint',
        name: 'Obsidian Black',
        swatchHex: '#0B0B0D',
        isDefault: true,
        price: 0,
    },
    {
        code: 'paint-titanium-silver',
        category: 'paint',
        name: 'Titanium Silver',
        swatchHex: '#A7A9AC',
        isDefault: false,
        price: 450000,
    },
    {
        code: 'paint-ivory-pearl',
        category: 'paint',
        name: 'Ivory Pearl',
        swatchHex: '#EDE6D6',
        isDefault: false,
        price: 850000,
    },
    {
        code: 'wheel-21-forged-graphite',
        category: 'wheels',
        name: '21" Forged Graphite',
        swatchHex: null,
        isDefault: true,
        price: 0,
    },
    {
        code: 'wheel-21-carbon',
        category: 'wheels',
        name: '21" Carbon',
        swatchHex: null,
        isDefault: false,
        price: 1200000,
    },
    {
        code: 'trim-ivory-leather',
        category: 'interior',
        name: 'Ivory Leather',
        swatchHex: '#E8DFCC',
        isDefault: false,
        price: 650000,
    },
    {
        code: 'pkg-performance',
        category: 'package',
        name: 'Performance Package',
        swatchHex: null,
        isDefault: false,
        price: 1500000,
    },
    {
        code: 'brakes-carbon-ceramic',
        category: 'package',
        name: 'Carbon-Ceramic Brakes',
        swatchHex: null,
        isDefault: false,
        price: 950000,
    },
];

const RULES = [
    {
        type: RuleType.requires,
        option: 'wheel-21-carbon',
        target: 'pkg-performance',
        message: 'The 21" Carbon wheels require the Performance Package.',
    },
    {
        type: RuleType.excludes,
        option: 'trim-ivory-leather',
        target: 'paint-ivory-pearl',
        message: 'Ivory Leather is not available with Ivory Pearl paint.',
    },
    {
        type: RuleType.includes,
        option: 'pkg-performance',
        target: 'brakes-carbon-ceramic',
        message: 'The Performance Package includes Carbon-Ceramic Brakes.',
    },
    {
        type: RuleType.default,
        option: 'paint-obsidian-black',
        target: null,
        message: 'Obsidian Black is the standard paint.',
    },
];

export const CATALOGUE_REVISION = {
    version: 1,
    summary: 'Initial catalogue seed',
};

/** Upserts the whole catalogue by code, so running it twice changes nothing. */
export async function seedCatalogue(
    tx: Prisma.TransactionClient,
): Promise<void> {
    const modelIds = new Map<string, string>();
    for (const [sortOrder, model] of MODELS.entries()) {
        const row = await tx.model.upsert({
            where: { code: model.code },
            create: { ...model, sortOrder },
            update: { ...model, sortOrder },
            select: { id: true },
        });
        modelIds.set(model.code, row.id);
    }

    const trimIds: string[] = [];
    for (const [sortOrder, { model, specs, ...trim }] of TRIMS.entries()) {
        const data = {
            ...trim,
            modelId: lookup(modelIds, model),
            specs: parseTrimSpecs(specs),
            sortOrder,
        };
        const row = await tx.trim.upsert({
            where: { code: trim.code },
            create: data,
            update: data,
            select: { id: true },
        });
        trimIds.push(row.id);
    }

    const categoryIds = new Map<string, string>();
    for (const [sortOrder, category] of CATEGORIES.entries()) {
        const row = await tx.optionCategory.upsert({
            where: { code: category.code },
            create: { ...category, sortOrder },
            update: { ...category, sortOrder },
            select: { id: true },
        });
        categoryIds.set(category.code, row.id);
    }

    const optionIds = new Map<string, string>();
    for (const [
        sortOrder,
        { category, price, ...option },
    ] of OPTIONS.entries()) {
        const data = {
            ...option,
            categoryId: lookup(categoryIds, category),
            sortOrder,
        };
        const row = await tx.option.upsert({
            where: { code: option.code },
            create: data,
            update: data,
            select: { id: true },
        });
        optionIds.set(option.code, row.id);
        for (const trimId of trimIds) {
            await tx.trimOption.upsert({
                where: { trimId_optionId: { trimId, optionId: row.id } },
                create: { trimId, optionId: row.id, price },
                update: { price },
            });
        }
    }

    // Postgres treats NULLs as distinct in the unique index, and every seed
    // rule has trimId null, so rules are matched with findFirst, not upsert.
    for (const rule of RULES) {
        const key = {
            type: rule.type,
            optionId: lookup(optionIds, rule.option),
            targetOptionId: rule.target ? lookup(optionIds, rule.target) : null,
            trimId: null,
        };
        const existing = await tx.optionRule.findFirst({
            where: key,
            select: { id: true },
        });
        if (existing) {
            await tx.optionRule.update({
                where: { id: existing.id },
                data: { message: rule.message },
            });
        } else {
            await tx.optionRule.create({
                data: { ...key, message: rule.message },
            });
        }
    }

    await tx.catalogueRevision.upsert({
        where: { version: CATALOGUE_REVISION.version },
        create: CATALOGUE_REVISION,
        update: {},
    });
}

function lookup(ids: Map<string, string>, code: string): string {
    const id = ids.get(code);
    if (!id) throw new Error(`Seed references unknown code "${code}"`);
    return id;
}
