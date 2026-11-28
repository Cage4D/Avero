import type { SnapshotIndex } from './snapshot-index.js';

/** An included option that took a single-select slot from a visitor's choice (ruling 3). */
export interface Displacement {
    included: string;
    displaced: string;
}

/** Output of steps 1–3: the resolved sets S and I. */
export interface Resolution {
    selected: Set<string>;
    included: Set<string>;
    displacements: Displacement[];
}

/** Step 1 (BR-09): later choices replace earlier ones in single categories. */
const applySelections = (index: SnapshotIndex, input: readonly string[]) => {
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

const append = (map: Map<string, string[]>, key: string, value: string) => {
    const list = map.get(key);
    if (list) list.push(value);
    else map.set(key, [value]);
};

/** Step 2 (BR-08): defaults fill only empty categories; `barred` codes never qualify. */
const addDefaults = (
    index: SnapshotIndex,
    chosen: Set<string>,
    barred: ReadonlySet<string>,
) => {
    // Ruling 1: a targeted default counts only while its rule's option is chosen.
    const conditional = new Map<string, string[]>();
    for (const code of chosen)
        for (const target of index.targetedDefaults.get(code) ?? [])
            append(conditional, index.option(target).category, target);
    const selected = new Set(chosen);
    const filled = new Set<string>();
    for (const code of chosen) filled.add(index.option(code).category);
    for (const category of index.categories) {
        if (filled.has(category.code)) continue;
        const unconditional = index.defaults.get(category.code) ?? [];
        const extra = conditional.get(category.code);
        // `defaults` is already in display order; re-sort only when conditional ones join.
        const candidates = extra
            ? index.sorted([...unconditional, ...extra])
            : unconditional;
        if (category.selection === 'single') {
            const first = candidates.find((code) => !barred.has(code));
            if (first !== undefined) selected.add(first);
        } else
            for (const code of candidates)
                if (!barred.has(code)) selected.add(code);
    }
    return selected;
};

/** Step 3 (BR-12): the union of each member's transitive includes. */
const closeIncludes = (index: SnapshotIndex, selected: Set<string>) => {
    const included = new Set<string>();
    for (const code of selected)
        for (const target of index.includesClosure(code)) included.add(target);
    for (const code of included) selected.delete(code);
    return included;
};

/** Rulings 2 and 3: an included option takes its single-select slot. */
const displace = (
    index: SnapshotIndex,
    chosen: Set<string>,
    selected: Set<string>,
    included: Set<string>,
): Displacement[] => {
    const byCategory = new Map<string, string[]>();
    for (const code of selected) {
        const { category } = index.option(code);
        append(byCategory, category, code);
    }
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
    return displacements;
};

export const resolve = (
    index: SnapshotIndex,
    input: readonly string[],
    barred: ReadonlySet<string> = new Set(),
): Resolution => {
    const chosen = applySelections(index, input);
    const selected = addDefaults(index, chosen, barred);
    const included = closeIncludes(index, selected);
    const displacements = displace(index, chosen, selected, included);
    return { selected, included, displacements };
};
