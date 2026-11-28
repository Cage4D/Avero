/**
 * Rules engine vocabulary (Phase 5 S-01). `src/lib` cannot import the Prisma enums, so the
 * values live here; the S-03 snapshot mapper asserts they match `RuleType` and `SelectionMode`.
 */
export const RULE_TYPES = [
    'requires',
    'excludes',
    'includes',
    'default',
] as const;
export type RuleType = (typeof RULE_TYPES)[number];

export const SELECTION_MODES = ['single', 'multi'] as const;
export type SelectionMode = (typeof SELECTION_MODES)[number];

/** Alphabetical, which is also the order conflicts are reported in (ruling 6). */
export const CONFLICT_TYPES = [
    'excludes',
    'missing_required',
    'requires',
] as const;
export type ConflictType = (typeof CONFLICT_TYPES)[number];

/** S-02 overflow guard: a total must stay strictly below 2³¹−1 cents (ruling 10). */
export const PRICE_CEILING = 2_147_483_647;

/** Message for an included option displacing a visitor's single-select choice (ruling 3). */
export const displacedByIncludeMessage = (
    included: string,
    displaced: string,
) => `${included} is included and replaces ${displaced}.`;

/** Message for a required category left empty (ruling 8). */
export const missingRequiredMessage = (category: string) =>
    `Choose a ${category} option.`;

/** S-01 performance budget: 200 options and 500 rules validate in under 1 ms. */
export const RULES_ENGINE_BUDGET_MS = 1;
export const RULES_ENGINE_BUDGET_OPTIONS = 200;
export const RULES_ENGINE_BUDGET_RULES = 500;
