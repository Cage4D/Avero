import type { RuleType } from '../../../../generated/prisma/enums.js';
import {
    RULE_CONFLICT_MESSAGE,
    RULE_TARGET_REQUIRED,
} from '../../../common/enums/catalogue-admin.js';
import { ErrorCode } from '../../../common/enums/error-codes.js';
import { AppException } from '../../../common/errors/app.exception.js';
import { validationFailed } from '../../../common/errors/validation.js';
import type { CatalogueAdminQueries } from '../../../common/repos/catalogue-admin.repo.js';
import {
    ruleIssues,
    type GuardRule,
} from '../../../lib/catalogue-guards/index.js';
import { unknownReference } from './catalogue-errors.js';

/** A rule by codes, as requested (create) or as it will be after the edit (update). */
export interface RuleCodes {
    type: RuleType;
    optionCode: string;
    targetOptionCode: string | null;
    trimCode: string | null;
}

export interface ResolvedRule {
    optionId: string;
    targetOptionId: string | null;
    trimId: string | null;
}

const OPTION = { select: { id: true, category: { select: { code: true } } } };

/**
 * S-05 step 1 and 3 for E-32: resolve the codes (unknown → VALIDATION_FAILED on
 * the field), then check the rule against every stored one (INV-04, ruling 1,
 * duplicates). Any rule issue is RULE_CONFLICT with the issues in `details`.
 */
export const checkRule = async (
    tx: CatalogueAdminQueries,
    rule: RuleCodes,
    id?: string,
): Promise<ResolvedRule> => {
    if (rule.type !== 'default' && rule.targetOptionCode === null)
        throw validationFailed([
            {
                path: 'targetOptionCode',
                rule: 'isDefined',
                message: RULE_TARGET_REQUIRED,
            },
        ]);

    const option = await tx.options.findOption({
        where: { code: rule.optionCode },
        ...OPTION,
    });
    if (!option) throw unknownReference('optionCode');
    const target =
        rule.targetOptionCode === null
            ? null
            : await tx.options.findOption({
                  where: { code: rule.targetOptionCode },
                  ...OPTION,
              });
    if (rule.targetOptionCode !== null && target === null)
        throw unknownReference('targetOptionCode');
    const trim =
        rule.trimCode === null
            ? null
            : await tx.models.findTrim({
                  where: { code: rule.trimCode },
                  select: { id: true },
              });
    if (rule.trimCode !== null && !trim) throw unknownReference('trimCode');

    const stored = await tx.rules.findManyRules({
        select: {
            id: true,
            type: true,
            option: { select: { code: true } },
            targetOption: { select: { code: true } },
            trim: { select: { code: true } },
        },
    });
    const guardRules: GuardRule[] = stored.map((r) => ({
        id: r.id,
        type: r.type,
        option: r.option.code,
        target: r.targetOption?.code ?? null,
        trim: r.trim?.code ?? null,
    }));
    const categoryOf = new Map([
        [rule.optionCode, option.category.code],
        ...(target && rule.targetOptionCode
            ? [[rule.targetOptionCode, target.category.code] as const]
            : []),
    ]);
    const issues = ruleIssues(
        guardRules,
        {
            id,
            type: rule.type,
            option: rule.optionCode,
            target: rule.targetOptionCode,
            trim: rule.trimCode,
        },
        categoryOf,
    );
    if (issues.length > 0)
        throw new AppException(ErrorCode.RULE_CONFLICT, RULE_CONFLICT_MESSAGE, {
            issues,
        });

    return {
        optionId: option.id,
        targetOptionId: target?.id ?? null,
        trimId: trim?.id ?? null,
    };
};
