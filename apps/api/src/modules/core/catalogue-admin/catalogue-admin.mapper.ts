import type {
    AdminOptionDto,
    AdminRuleDto,
    AdminRuleRow,
    AdminOptionRow,
    AdminTrimOptionDto,
    AdminTrimOptionRow,
    AdminTrimDto,
    AdminTrimRow,
} from './dto/index.js';

/** Relations are reported by code, as the admin edits them. */
export const toAdminTrim = ({
    model,
    ...trim
}: AdminTrimRow): AdminTrimDto => ({
    ...trim,
    modelCode: model.code,
});

export const toAdminOption = ({
    category,
    ...option
}: AdminOptionRow): AdminOptionDto => ({
    ...option,
    categoryCode: category.code,
});

export const toAdminTrimOption = ({
    trimId,
    optionId,
    price,
    trim,
    option,
}: AdminTrimOptionRow): AdminTrimOptionDto => ({
    trimId,
    trimCode: trim.code,
    optionId,
    optionCode: option.code,
    price,
});

export const toAdminRule = ({
    option,
    targetOption,
    trim,
    ...rule
}: AdminRuleRow): AdminRuleDto => ({
    ...rule,
    optionCode: option.code,
    targetOptionCode: targetOption?.code ?? null,
    trimCode: trim?.code ?? null,
});

/** The revision label of a rule: `requires a → b (trim t)`. */
export const ruleLabel = (rule: AdminRuleDto): string =>
    `${rule.type} ${rule.optionCode} → ${rule.targetOptionCode ?? '∅'}${rule.trimCode ? ` (trim ${rule.trimCode})` : ''}`;
