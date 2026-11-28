import {
    displacedByIncludeMessage,
    missingRequiredMessage,
} from '../../common/enums/rules-engine.js';
import { pairKey } from './order.js';
import type { Resolution } from './resolve.js';
import type { SnapshotIndex } from './snapshot-index.js';
import type { DraftConflict, ExcludesConflict } from './types.js';

type DraftExcludes = Omit<ExcludesConflict, 'fixPrice'>;

const excludesDraft = (
    option: string,
    conflictsWith: string,
    message: string,
    remove: string,
): DraftExcludes => ({
    type: 'excludes',
    option,
    conflictsWith,
    message,
    fix: { add: [], remove: [remove] },
});

/** Rulings 3 and 4: an include taking a visitor's slot, or two includes in one single slot. */
const slotConflicts = (
    index: SnapshotIndex,
    { included, displacements }: Resolution,
): DraftExcludes[] => {
    const drafts = displacements.map(({ included: by, displaced }) =>
        excludesDraft(
            by,
            displaced,
            displacedByIncludeMessage(by, displaced),
            displaced,
        ),
    );
    const holder = new Map<string, string>();
    for (const code of index.sorted(included)) {
        const { category } = index.option(code);
        if (index.category(category).selection !== 'single') continue;
        const first = holder.get(category);
        if (first === undefined) holder.set(category, code);
        else
            drafts.push(
                excludesDraft(
                    first,
                    code,
                    displacedByIncludeMessage(first, code),
                    code,
                ),
            );
    }
    return drafts;
};

/** Step 4: every requires rule from S ∪ I must find its target in S ∪ I. */
const requiresConflicts = (
    index: SnapshotIndex,
    members: Set<string>,
): DraftConflict[] =>
    index.sorted(members).flatMap((code) =>
        (index.requires.get(code) ?? [])
            .filter((rule) => !members.has(rule.target))
            .map((rule) => ({
                type: 'requires' as const,
                option: code,
                needs: rule.target,
                message: rule.message,
                fix: { add: [rule.target], remove: [] },
            })),
    );

/** Step 5: direction-independent; drop the selected end, never an included one. */
const excludesConflicts = (
    index: SnapshotIndex,
    members: Set<string>,
    included: Set<string>,
): DraftExcludes[] =>
    index.excludes
        .filter((rule) => members.has(rule.option) && members.has(rule.target))
        .map((rule) => {
            const remove = included.has(rule.target)
                ? rule.option
                : rule.target;
            return excludesDraft(
                rule.option,
                rule.target,
                rule.message,
                remove,
            );
        });

/** Step 6: a required category with nothing in S ∪ I. */
const missingConflicts = (
    index: SnapshotIndex,
    members: Set<string>,
): DraftConflict[] => {
    const filled = new Set([...members].map((m) => index.option(m).category));
    return index.categories
        .filter((c) => c.required && !filled.has(c.code))
        .map((c) => ({
            type: 'missing_required' as const,
            option: c.code,
            message: missingRequiredMessage(c.code),
            fix: {
                add: (index.optionsByCategory.get(c.code) ?? [])
                    .slice(0, 1)
                    .map((o) => o.code),
                remove: [],
            },
        }));
};

/** Steps 4–6, plus the slot conflicts from step 3. Mirrored excludes collapse (ruling 6). */
export const detectConflicts = (
    index: SnapshotIndex,
    resolution: Resolution,
): DraftConflict[] => {
    const members = new Set([...resolution.selected, ...resolution.included]);
    const seen = new Set<string>();
    const excludes = [
        ...slotConflicts(index, resolution),
        ...excludesConflicts(index, members, resolution.included),
    ].filter((draft) => {
        const key = pairKey(draft.option, draft.conflictsWith);
        if (seen.has(key)) return false;
        seen.add(key);
        return true;
    });
    return [
        ...requiresConflicts(index, members),
        ...excludes,
        ...missingConflicts(index, members),
    ];
};
