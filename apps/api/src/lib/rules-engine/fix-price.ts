import { totalWithinCeiling } from './pricing.js';
import { applySelections, fillDefaults, type Resolution } from './resolve.js';
import type { SnapshotIndex } from './snapshot-index.js';
import type { Fix, Price } from './types.js';

/** The base resolution grouped by category, built once per call and shared by every fix. */
export interface FixContext {
    index: SnapshotIndex;
    input: readonly string[];
    base: Resolution;
    current: Price;
    membersByCategory: Map<string, string[]>;
    includedByCategory: Map<string, string[]>;
}

const group = (index: SnapshotIndex, codes: Iterable<string>) => {
    const groups = new Map<string, string[]>();
    for (const code of codes) {
        const { category } = index.option(code);
        const list = groups.get(category);
        if (list) list.push(code);
        else groups.set(category, [code]);
    }
    return groups;
};

export const fixContext = (
    index: SnapshotIndex,
    input: readonly string[],
    base: Resolution,
    current: Price,
): FixContext => ({
    index,
    input,
    base,
    current,
    membersByCategory: group(index, base.members),
    includedByCategory: group(index, base.includeCounts.keys()),
});

/**
 * Step 7 (ruling 5): the change in total from applying `fix` to the visitor's input and
 * re-running steps 1–3. Only codes whose status can change are re-examined: members of
 * the categories the fix touches, options whose include count moves, and members of the
 * single categories those options sit in. properties.spec proves it equals a full re-run.
 */
export const fixPrice = (ctx: FixContext, fix: Fix): number => {
    const { index, base } = ctx;
    const categoryOf = (code: string) => index.option(code).category;
    const removed = new Set(fix.remove);
    const chosen = applySelections(index, [
        ...ctx.input.filter((code) => !removed.has(code)),
        ...fix.add,
    ]);

    // Categories whose step-2 outcome can differ from the base.
    const affected = new Set<string>();
    const touch = (code: string) => {
        affected.add(categoryOf(code));
        for (const target of index.targetedDefaults.get(code) ?? [])
            affected.add(categoryOf(target));
    };
    for (const code of chosen) if (!base.chosen.has(code)) touch(code);
    for (const code of base.chosen) if (!chosen.has(code)) touch(code);
    for (const code of removed) affected.add(categoryOf(code));

    const fresh = new Set<string>();
    for (const code of chosen)
        if (affected.has(categoryOf(code))) fresh.add(code);
    const affectedCategories = index.categories.filter((c) =>
        affected.has(c.code),
    );
    fillDefaults(index, chosen, removed, affectedCategories, fresh);
    const stale = [...affected].flatMap(
        (c) => ctx.membersByCategory.get(c) ?? [],
    );
    const isMember = (code: string) =>
        affected.has(categoryOf(code))
            ? fresh.has(code)
            : base.members.has(code);

    const delta = new Map<string, number>();
    const shift = (code: string, by: number) => {
        for (const target of index.includesClosure(code))
            delta.set(target, (delta.get(target) ?? 0) + by);
    };
    for (const code of stale) if (!fresh.has(code)) shift(code, -1);
    for (const code of fresh) if (!base.members.has(code)) shift(code, 1);
    const isIncluded = (code: string) =>
        (base.includeCounts.get(code) ?? 0) + (delta.get(code) ?? 0) > 0;

    // Every category where membership, inclusion or a single slot can have changed.
    const moved = group(index, delta.keys());
    const freshByCategory = group(index, fresh);
    const changed = new Set([...affected, ...moved.keys()]);
    const taken = (category: string) =>
        index.category(category).selection === 'single' &&
        ((ctx.includedByCategory.get(category) ?? []).some(isIncluded) ||
            (moved.get(category) ?? []).some(isIncluded));

    let difference = 0;
    const seen = new Set<string>();
    for (const category of changed) {
        const slotTaken = taken(category);
        for (const list of [
            ctx.membersByCategory.get(category),
            freshByCategory.get(category),
            moved.get(category),
        ])
            for (const code of list ?? []) {
                if (seen.has(code)) continue;
                seen.add(code);
                const now =
                    isMember(code) &&
                    !isIncluded(code) &&
                    (chosen.has(code) || !slotTaken);
                if (now !== base.selected.has(code))
                    difference += (now ? 1 : -1) * index.option(code).price;
            }
    }
    totalWithinCeiling(ctx.current.total + difference);
    return difference;
};
