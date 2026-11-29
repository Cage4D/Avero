import type { RulesSnapshot } from '../rules-engine/types.js';

export type InvariantIssueKind =
    'missingRequired' | 'defaultCount' | 'includesClash' | 'includesExcluded';

export interface InvariantIssue {
    kind: InvariantIssueKind;
    trim: string;
    category?: string;
    codes: string[];
}

/** Transitive `includes` closure of `start`, excluding `start` unless a cycle returns to it. */
const includedBy = (
    start: string,
    includes: ReadonlyMap<string, string[]>,
): Set<string> => {
    const found = new Set<string>();
    const stack = [...(includes.get(start) ?? [])];
    for (let code = stack.pop(); code !== undefined; code = stack.pop()) {
        if (found.has(code)) continue;
        found.add(code);
        stack.push(...(includes.get(code) ?? []));
    }
    return found;
};

const defaultsIn = (snapshot: RulesSnapshot): Set<string> =>
    new Set([
        ...snapshot.options.filter((o) => o.isDefault).map((o) => o.code),
        // Ruling 1: a default rule without a target makes its option a default.
        ...snapshot.rules
            .filter((r) => r.type === 'default' && r.target === null)
            .map((r) => r.option),
    ]);

/**
 * INV-02 for one trim of a live model, on the S-01 snapshot (offered categories,
 * options and in-scope rules only):
 * - every required category it offers has an option;
 * - every required single-select category it offers has exactly one default,
 *   and an optional one at most one (read with the seed, which leaves the
 *   optional `interior` without a default);
 * - ruling 4, statically: no option's includes put two options in one
 *   single-select category, or two options that exclude each other.
 */
export const invariantIssues = (snapshot: RulesSnapshot): InvariantIssue[] => {
    const trim = snapshot.trim.code;
    const issues: InvariantIssue[] = [];
    const categoryOf = new Map(
        snapshot.options.map((o) => [o.code, o.category]),
    );
    const single = new Set(
        snapshot.categories
            .filter((c) => c.selection === 'single')
            .map((c) => c.code),
    );
    const defaults = defaultsIn(snapshot);

    for (const category of snapshot.categories) {
        const options = snapshot.options.filter(
            (o) => o.category === category.code,
        );
        if (category.required && options.length === 0)
            issues.push({
                kind: 'missingRequired',
                trim,
                category: category.code,
                codes: [],
            });
        const chosen = options
            .filter((o) => defaults.has(o.code))
            .map((o) => o.code);
        // A required single-select category needs its one default; an optional
        // one may have none (the seed's `interior`), but never two.
        const allowed = category.required
            ? chosen.length === 1
            : chosen.length <= 1;
        if (category.selection === 'single' && !allowed)
            issues.push({
                kind: 'defaultCount',
                trim,
                category: category.code,
                codes: chosen,
            });
    }

    const includes = new Map<string, string[]>();
    for (const r of snapshot.rules)
        if (r.type === 'includes' && r.target !== null)
            includes.set(r.option, [
                ...(includes.get(r.option) ?? []),
                r.target,
            ]);
    const excludes = snapshot.rules.filter(
        (r) => r.type === 'excludes' && r.target !== null,
    );

    for (const option of [...includes.keys()].sort()) {
        const included = includedBy(option, includes);
        const perCategory = new Map<string, string[]>();
        for (const code of [...included].sort()) {
            const category = categoryOf.get(code);
            if (category && single.has(category))
                perCategory.set(category, [
                    ...(perCategory.get(category) ?? []),
                    code,
                ]);
        }
        for (const [category, codes] of perCategory)
            if (codes.length > 1)
                issues.push({
                    kind: 'includesClash',
                    trim,
                    category,
                    codes: [option, ...codes],
                });
        for (const r of excludes)
            if (
                included.has(r.option) &&
                r.target !== null &&
                included.has(r.target)
            )
                issues.push({
                    kind: 'includesExcluded',
                    trim,
                    codes: [option, r.option, r.target],
                });
    }
    return issues;
};
