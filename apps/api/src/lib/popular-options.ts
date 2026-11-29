import { z } from 'zod';
import { SHARE_DECIMALS } from '../common/enums/build-analytics.js';

/** One row of `BuildRepo.countPopularOptions`; option columns are null when nothing matched. */
const popularRow = z.object({
    total: z.number().int().nonnegative(),
    category: z.string().nullable(),
    code: z.string().nullable(),
    name: z.string().nullable(),
    count: z.number().int().positive().nullable(),
});

export interface PopularOption {
    code: string;
    name: string;
    count: number;
    share: number;
}

export interface PopularCategory {
    category: string;
    options: PopularOption[];
}

export interface PopularOptionsSummary {
    totalBuilds: number;
    categories: PopularCategory[];
}

const SCALE = 10 ** SHARE_DECIMALS;

/** `count / total`, rounded to SHARE_DECIMALS; 0 with no builds. */
export const shareOf = (count: number, total: number): number =>
    total === 0 ? 0 : Math.round((count / total) * SCALE) / SCALE;

/**
 * S-21: checks the raw rows and groups them per requested category, in the
 * order requested; a category with no picks gets an empty list.
 */
export const summarisePopularOptions = (
    rows: readonly unknown[],
    categories: readonly string[],
): PopularOptionsSummary => {
    const parsed = z.array(popularRow).parse(rows);
    const totalBuilds = parsed[0]?.total ?? 0;
    const byCategory = new Map<string, PopularOption[]>(
        categories.map((category) => [category, []]),
    );
    for (const row of parsed) {
        if (
            row.category === null ||
            row.code === null ||
            row.name === null ||
            row.count === null
        ) {
            continue;
        }
        byCategory.get(row.category)?.push({
            code: row.code,
            name: row.name,
            count: row.count,
            share: shareOf(row.count, totalBuilds),
        });
    }
    return {
        totalBuilds,
        categories: [...byCategory].map(([category, options]) => ({
            category,
            options,
        })),
    };
};
