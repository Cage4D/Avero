// Canonical option-category codes (Phase 3 §8, Phase 6 I-01). Fixed set in V1.
export const CATEGORY_CODES = ['paint', 'wheels', 'interior', 'package'] as const;

export type CategoryCode = (typeof CATEGORY_CODES)[number];
