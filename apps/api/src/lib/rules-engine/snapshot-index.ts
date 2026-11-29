import { compareCodes } from './order.js';
import type {
    RulesSnapshot,
    SnapshotCategory,
    SnapshotOption,
    SnapshotRule,
} from './types.js';

/** Thrown for a snapshot S-03 could never produce; the filter answers INTERNAL_ERROR. */
export class CorruptSnapshotError extends Error {
    constructor(detail: string) {
        super(`Corrupt rules snapshot: ${detail}`);
        this.name = CorruptSnapshotError.name;
    }
}

/** A rule whose target is known to be present (every type but a plain default). */
export type TargetedRule = Omit<SnapshotRule, 'target'> & { target: string };

/** Lookups built once per call, so every step costs its own size, not the catalogue's. */
export interface SnapshotIndex {
    snapshot: RulesSnapshot;
    /** Categories in display order. */
    categories: SnapshotCategory[];
    optionsByCategory: Map<string, SnapshotOption[]>;
    requires: Map<string, TargetedRule[]>;
    /** Every excludes rule, sorted by option then target. */
    excludes: TargetedRule[];
    /** Category → its unconditional defaults (isDefault or a target-less rule), in display order. */
    defaults: Map<string, string[]>;
    /** Option → targets that become defaults while the option is chosen (ruling 1). */
    targetedDefaults: Map<string, string[]>;
    /** Everything `code` includes, transitively; memoised for the call (cycles are safe). */
    includesClosure(code: string): ReadonlySet<string>;
    option(code: string): SnapshotOption;
    category(code: string): SnapshotCategory;
    /** Category sortOrder, then option sortOrder, then code. */
    sorted(codes: Iterable<string>): string[];
}

const assertCents = (value: number, what: string) => {
    if (!Number.isSafeInteger(value) || value < 0)
        throw new CorruptSnapshotError(`${what} is not integer cents`);
};

const push = <V>(map: Map<string, V[]>, key: string, value: V) => {
    const list = map.get(key);
    if (list) list.push(value);
    else map.set(key, [value]);
};

const hasTarget = (rule: SnapshotRule): rule is TargetedRule =>
    rule.target !== null;

/** An option with its position in display order. */
type RankedOption = SnapshotOption & { rank: number };

const buildIndex = (snapshot: RulesSnapshot): SnapshotIndex => {
    assertCents(snapshot.trim.basePrice, 'trim base price');
    const categoryMap = new Map(snapshot.categories.map((c) => [c.code, c]));
    const category = (code: string) => {
        const found = categoryMap.get(code);
        if (!found) throw new CorruptSnapshotError(`unknown category ${code}`);
        return found;
    };

    // Display order computed once; every later sort compares precomputed ranks.
    const categories = [...snapshot.categories].sort(
        (a, b) => a.sortOrder - b.sortOrder || compareCodes(a.code, b.code),
    );
    const categoryRank = new Map(categories.map((c, i) => [c.code, i]));
    const keyed = snapshot.options.map((o) => {
        assertCents(o.price, `price of ${o.code}`);
        return { o, categoryRank: categoryRank.get(category(o.category).code) };
    });
    keyed.sort(
        (a, b) =>
            Number(a.categoryRank) - Number(b.categoryRank) ||
            a.o.sortOrder - b.o.sortOrder ||
            compareCodes(a.o.code, b.o.code),
    );
    const optionMap = new Map<string, RankedOption>();
    const optionsByCategory = new Map<string, SnapshotOption[]>();
    keyed.forEach(({ o }, rank) => {
        optionMap.set(o.code, { ...o, rank });
        push(optionsByCategory, o.category, o);
    });
    const option = (code: string): RankedOption => {
        const found = optionMap.get(code);
        if (!found) throw new CorruptSnapshotError(`unknown option ${code}`);
        return found;
    };

    // Only excludes need an order (which mirrored rule's message wins); the rest are sets.
    const requires = new Map<string, TargetedRule[]>();
    const includes = new Map<string, string[]>();
    const excludes: TargetedRule[] = [];
    const plainDefaults = new Set<string>();
    const targetedDefaults = new Map<string, string[]>();
    for (const rule of snapshot.rules) {
        option(rule.option);
        if (hasTarget(rule)) {
            option(rule.target);
            if (rule.type === 'requires') push(requires, rule.option, rule);
            else if (rule.type === 'includes')
                push(includes, rule.option, rule.target);
            else if (rule.type === 'excludes') excludes.push(rule);
            else push(targetedDefaults, rule.option, rule.target);
        } else if (rule.type === 'default') plainDefaults.add(rule.option);
        else throw new CorruptSnapshotError(`${rule.type} rule without target`);
    }
    const defaults = new Map<string, string[]>();
    for (const { o } of keyed)
        if (o.isDefault || plainDefaults.has(o.code))
            push(defaults, o.category, o.code);
    excludes.sort(
        (a, b) =>
            compareCodes(a.option, b.option) ||
            compareCodes(a.target, b.target),
    );

    const closures = new Map<string, Set<string>>();
    const includesClosure = (code: string) => {
        const known = closures.get(code);
        if (known) return known;
        const reached = new Set<string>();
        const queue = [code];
        for (let i = 0; i < queue.length; i++)
            for (const target of includes.get(queue[i]) ?? []) {
                if (reached.has(target)) continue;
                reached.add(target);
                queue.push(target);
            }
        closures.set(code, reached);
        return reached;
    };

    return {
        snapshot,
        categories,
        optionsByCategory,
        requires,
        excludes,
        defaults,
        targetedDefaults,
        includesClosure,
        option,
        category,
        sorted: (codes) =>
            [...codes]
                .map(option)
                .sort((a, b) => a.rank - b.rank)
                .map((o) => o.code),
    };
};

const indexes = new WeakMap<RulesSnapshot, SnapshotIndex>();

/**
 * The index for `snapshot`, built once per snapshot object. S-03 reuses one snapshot per
 * rulesVersion, so repeat validations skip the build. Snapshots are treated as immutable:
 * a caller that mutated one in place would get a stale index.
 */
export const indexSnapshot = (snapshot: RulesSnapshot): SnapshotIndex => {
    const known = indexes.get(snapshot);
    if (known) return known;
    const built = buildIndex(snapshot);
    indexes.set(snapshot, built);
    return built;
};
