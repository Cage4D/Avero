import type { SnapshotIndex } from './snapshot-index.js';
import type { SnapshotCategory } from './types.js';

/** An included option that took a single-select slot from a visitor's choice (ruling 3). */
export interface Displacement {
    included: string;
    displaced: string;
}

/** Steps 1–3 for one input, kept whole so fix pricing can update it incrementally. */
export interface Resolution {
    /** Step 1: the visitor's choices after replacement. */
    chosen: Set<string>;
    /** Step 2: choices plus defaults, before includes. */
    members: Set<string>;
    /** Step 3: for each included option, how many members include it. */
    includeCounts: Map<string, number>;
    /** S: members minus included, minus defaults an include displaced. */
    selected: Set<string>;
    /** I */
    included: Set<string>;
    displacements: Displacement[];
}

const NOTHING_BARRED: ReadonlySet<string> = new Set();

const append = (map: Map<string, string[]>, key: string, value: string) => {
    const list = map.get(key);
    if (list) list.push(value);
    else map.set(key, [value]);
};

/** Step 1 (BR-09): later choices replace earlier ones in single categories. */
export const applySelections = (
    index: SnapshotIndex,
    input: readonly string[],
): Set<string> => {
    const singles = new Map<string, string>();
    const multis = new Set<string>();
    for (const code of input) {
        const { category } = index.option(code);
        if (index.category(category).selection === 'single')
            singles.set(category, code);
        else multis.add(code);
    }
    return new Set([...singles.values(), ...multis]);
};

/**
 * Step 2 (BR-08) for `categories`: fill each one `chosen` leaves empty, adding to `into`.
 * `barred` codes never qualify, so a fix that removes a default really removes it.
 */
export const fillDefaults = (
    index: SnapshotIndex,
    chosen: Set<string>,
    barred: ReadonlySet<string>,
    categories: readonly SnapshotCategory[],
    into: Set<string>,
): void => {
    // Ruling 1: a targeted default counts only while its rule's option is chosen.
    const conditional = new Map<string, string[]>();
    const filled = new Set<string>();
    for (const code of chosen) {
        filled.add(index.option(code).category);
        for (const target of index.targetedDefaults.get(code) ?? [])
            append(conditional, index.option(target).category, target);
    }
    for (const category of categories) {
        if (filled.has(category.code)) continue;
        const unconditional = index.defaults.get(category.code) ?? [];
        const extra = conditional.get(category.code);
        // `defaults` is already in display order; re-sort only when conditional ones join.
        const candidates = extra
            ? index.sorted([...unconditional, ...extra])
            : unconditional;
        if (category.selection === 'single') {
            const first = candidates.find((code) => !barred.has(code));
            if (first !== undefined) into.add(first);
        } else
            for (const code of candidates)
                if (!barred.has(code)) into.add(code);
    }
};

/** Step 3 (BR-12): how many members include each option, transitively. */
export const countIncludes = (
    index: SnapshotIndex,
    members: Iterable<string>,
): Map<string, number> => {
    const counts = new Map<string, number>();
    for (const code of members)
        for (const target of index.includesClosure(code))
            counts.set(target, (counts.get(target) ?? 0) + 1);
    return counts;
};

/** Steps 3 and rulings 2–3: split members into S and I; includes take single slots. */
export const settle = (
    index: SnapshotIndex,
    chosen: Set<string>,
    members: Set<string>,
    includeCounts: Map<string, number>,
): Pick<Resolution, 'selected' | 'included' | 'displacements'> => {
    const included = new Set(includeCounts.keys());
    const byCategory = new Map<string, string[]>();
    for (const code of members)
        if (!included.has(code))
            append(byCategory, index.option(code).category, code);
    const selected = new Set([...byCategory.values()].flat());
    const displacements: Displacement[] = [];
    for (const code of included) {
        const { category } = index.option(code);
        if (index.category(category).selection !== 'single') continue;
        for (const other of byCategory.get(category) ?? []) {
            if (chosen.has(other))
                displacements.push({ included: code, displaced: other });
            else selected.delete(other);
        }
    }
    return { selected, included, displacements };
};

/** Steps 1–3 for the visitor's input. */
export const resolve = (
    index: SnapshotIndex,
    input: readonly string[],
): Resolution => {
    const chosen = applySelections(index, input);
    const members = new Set(chosen);
    fillDefaults(index, chosen, NOTHING_BARRED, index.categories, members);
    const includeCounts = countIncludes(index, members);
    return {
        chosen,
        members,
        includeCounts,
        ...settle(index, chosen, members, includeCounts),
    };
};
