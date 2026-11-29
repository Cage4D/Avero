import type { RuleType } from '../../common/enums/rules-engine.js';

/** A rule as the guards see it: codes only. `trim` null means every trim. */
export interface GuardRule {
    id?: string;
    type: RuleType;
    option: string;
    target: string | null;
    trim: string | null;
}

export type RuleIssueKind =
    | 'duplicate'
    | 'selfReference'
    | 'defaultSameCategory'
    | 'requiresCycle'
    | 'includesCycle'
    | 'contradiction';

export interface RuleIssue {
    kind: RuleIssueKind;
    /** The codes involved; a cycle lists its path, first code repeated last. */
    codes: string[];
    /** Trim scope the issue was found in; null for the global rule set. */
    trim: string | null;
}

type Graph = Map<string, string[]>;

const edges = (rules: readonly GuardRule[], type: RuleType): Graph => {
    const graph: Graph = new Map();
    for (const rule of rules) {
        if (rule.type !== type || rule.target === null) continue;
        graph.set(rule.option, [
            ...(graph.get(rule.option) ?? []),
            rule.target,
        ]);
    }
    return graph;
};

/**
 * The cycle a new edge `from → to` would close: a path from `to` back to `from`
 * through `graph`, returned as `from → to → … → from`. Iterative DFS.
 */
const pathBack = (graph: Graph, from: string, to: string): string[] | null => {
    const seen = new Set<string>();
    const stack: string[][] = [[to]];
    for (let path = stack.pop(); path; path = stack.pop()) {
        const node = path[path.length - 1];
        if (node === from) return [from, ...path];
        if (seen.has(node)) continue;
        seen.add(node);
        for (const next of graph.get(node) ?? []) stack.push([...path, next]);
    }
    return null;
};

/** The rule sets the engine evaluates the candidate in: global, or global plus one trim's. */
const scopesOf = (
    rules: readonly GuardRule[],
    candidate: GuardRule,
): { trim: string | null; rules: GuardRule[] }[] => {
    const trims =
        candidate.trim === null
            ? [null, ...new Set(rules.flatMap((r) => (r.trim ? [r.trim] : [])))]
            : [candidate.trim];
    return trims.map((trim) => ({
        trim,
        rules: rules.filter((r) => r.trim === null || r.trim === trim),
    }));
};

const between = (rule: GuardRule, a: string, b: string): boolean =>
    (rule.option === a && rule.target === b) ||
    (rule.option === b && rule.target === a);

const OPPOSITE: Partial<Record<RuleType, RuleType>> = {
    requires: 'excludes',
    excludes: 'requires',
};

const CYCLE_KIND: Partial<Record<RuleType, RuleIssueKind>> = {
    requires: 'requiresCycle',
    includes: 'includesCycle',
};

/**
 * INV-04 and S-05 step 3 for one created or edited rule against the stored ones
 * (an edited rule replaces its stored self by `id`). `categoryOf` maps option
 * codes to category codes. Returns every issue; empty means the rule is safe.
 */
export const ruleIssues = (
    stored: readonly GuardRule[],
    candidate: GuardRule,
    categoryOf: ReadonlyMap<string, string>,
): RuleIssue[] => {
    const { option, target, type } = candidate;
    const others = stored.filter(
        (rule) => candidate.id === undefined || rule.id !== candidate.id,
    );
    // The unique index cannot see this when target or trim is null (NULLs are distinct).
    if (
        others.some(
            (r) =>
                r.type === type &&
                r.option === option &&
                r.target === target &&
                r.trim === candidate.trim,
        )
    )
        return [
            {
                kind: 'duplicate',
                codes: [option, ...(target ? [target] : [])],
                trim: candidate.trim,
            },
        ];
    if (target === null) return [];
    if (target === option)
        return [
            { kind: 'selfReference', codes: [option], trim: candidate.trim },
        ];
    if (type === 'default' && categoryOf.get(option) === categoryOf.get(target))
        return [
            {
                kind: 'defaultSameCategory',
                codes: [option, target],
                trim: candidate.trim,
            },
        ];

    const issues: RuleIssue[] = [];
    for (const scope of scopesOf(others, candidate)) {
        const cycleKind = CYCLE_KIND[type];
        if (cycleKind) {
            const path = pathBack(edges(scope.rules, type), option, target);
            if (path)
                issues.push({ kind: cycleKind, codes: path, trim: scope.trim });
        }
        const opposite = OPPOSITE[type];
        if (
            opposite &&
            scope.rules.some(
                (r) => r.type === opposite && between(r, option, target),
            )
        )
            issues.push({
                kind: 'contradiction',
                codes: [option, target],
                trim: scope.trim,
            });
    }
    return issues;
};
