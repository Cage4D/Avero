import { RuleType } from '../../../../generated/prisma/enums.js';
import {
    CODE_IN_USE_BY_ASSETS,
    CODE_IN_USE_BY_BUILDS,
    RULE_CONFLICT_MESSAGE,
} from '../../../common/enums/catalogue-admin.js';
import { ErrorCode } from '../../../common/enums/error-codes.js';
import { AppException } from '../../../common/errors/app.exception.js';
import type { CatalogueAdminQueries } from '../../../common/repos/catalogue-admin.repo.js';
import { codeInUse, unknownReference } from './catalogue-errors.js';

/** INV-07: a code in a saved build or an asset version's variants never changes. */
export const assertCodeFree = async (
    tx: CatalogueAdminQueries,
    code: string,
): Promise<void> => {
    const use = await tx.guards.optionCodeUse(code);
    if (use.builds) throw codeInUse(CODE_IN_USE_BY_BUILDS, { ...use });
    if (use.assets) throw codeInUse(CODE_IN_USE_BY_ASSETS, { ...use });
};

export const categoryId = async (
    tx: CatalogueAdminQueries,
    code: string,
): Promise<string> => {
    const category = await tx.options.findCategory({
        where: { code },
        select: { id: true },
    });
    if (!category) throw unknownReference('categoryCode');
    return category.id;
};

/** S-01 ruling 1 stays true when an option moves: a targeted default must cross categories. */
export const assertDefaultsCrossCategories = async (
    tx: CatalogueAdminQueries,
    optionId: string,
    newCategory: string,
): Promise<void> => {
    const end = {
        select: { id: true, code: true, category: { select: { code: true } } },
    };
    const rules = await tx.rules.findManyRules({
        where: {
            type: RuleType.default,
            targetOptionId: { not: null },
            OR: [{ optionId }, { targetOptionId: optionId }],
        },
        select: { option: end, targetOption: end },
    });
    const clashes = rules.flatMap(({ option, targetOption }) => {
        const other = option.id === optionId ? targetOption : option;
        return other && other.category.code === newCategory
            ? [
                  {
                      kind: 'defaultSameCategory',
                      codes: [option.code, targetOption?.code],
                      trim: null,
                  },
              ]
            : [];
    });
    if (clashes.length > 0)
        throw new AppException(ErrorCode.RULE_CONFLICT, RULE_CONFLICT_MESSAGE, {
            issues: clashes,
        });
};
