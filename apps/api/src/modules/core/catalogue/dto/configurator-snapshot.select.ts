import { Prisma } from '../../../../../generated/prisma/client.js';
import type {
    RuleType as PrismaRuleType,
    SelectionMode as PrismaSelectionMode,
} from '../../../../../generated/prisma/enums.js';
import type {
    RuleType,
    SelectionMode,
} from '../../../../common/enums/rules-engine.js';

type Same<A, B> = [A] extends [B] ? ([B] extends [A] ? true : false) : false;
type Assert<T extends true> = T;

/** These fail to compile if the rules-engine vocabulary drifts from the schema enums. */
export type RuleTypeMatchesSchema = Assert<Same<PrismaRuleType, RuleType>>;
export type SelectionModeMatchesSchema = Assert<
    Same<PrismaSelectionMode, SelectionMode>
>;

/** S-03 reads: exactly the columns `buildCatalogueSnapshot` needs. */
export const snapshotModelSelect = {
    code: true,
    status: true,
    trims: {
        select: { id: true, code: true, name: true, basePrice: true },
        orderBy: [{ sortOrder: 'asc' }, { code: 'asc' }],
    },
} as const satisfies Prisma.ModelSelect;

export const snapshotTrimOptionSelect = {
    trimId: true,
    price: true,
    option: {
        select: {
            id: true,
            code: true,
            name: true,
            description: true,
            swatchHex: true,
            thumbnailUrl: true,
            isDefault: true,
            sortOrder: true,
            category: {
                select: {
                    code: true,
                    name: true,
                    selection: true,
                    required: true,
                    sortOrder: true,
                },
            },
        },
    },
} as const satisfies Prisma.TrimOptionSelect;

export const snapshotRuleSelect = {
    type: true,
    optionId: true,
    targetOptionId: true,
    trimId: true,
    message: true,
} as const satisfies Prisma.OptionRuleSelect;
