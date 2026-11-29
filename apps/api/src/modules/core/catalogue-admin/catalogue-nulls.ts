import { validationFailed } from '../../../common/errors/validation.js';

/**
 * `PartialType` marks every field `@IsOptional()`, which admits `null` as well
 * as absence. A null on a required column would reach the database as a 500,
 * so it is VALIDATION_FAILED here. `nullable` lists the fields that may be null.
 */
export const rejectNulls = <T extends object>(
    dto: T,
    nullable: readonly (keyof T)[] = [],
): void => {
    const nulled = Object.entries(dto)
        .filter(
            ([field, value]) =>
                value === null && !nullable.some((n) => n === field),
        )
        .map(([field]) => field);
    if (nulled.length > 0) {
        throw validationFailed(
            nulled.map((path) => ({
                path,
                rule: 'isNotNull',
                message: `${path} cannot be null`,
            })),
        );
    }
};

/** Keyset condition for an ascending `(sortOrder, id)` list. */
export const afterRank = (after: { rank: number; id: string } | undefined) =>
    after
        ? {
              OR: [
                  { sortOrder: { gt: after.rank } },
                  { sortOrder: after.rank, id: { gt: after.id } },
              ],
          }
        : {};

export const RANK_ORDER = [{ sortOrder: 'asc' }, { id: 'asc' }] as const;
