import {
    CATALOGUE_VERSION_BUMPS,
    REVISION_SUMMARY_MAX_LENGTH,
    type CatalogueResource,
    type CatalogueWriteOp,
} from '../../common/enums/catalogue-admin.js';

export type FieldValue = string | number | boolean | null;

export interface FieldChange {
    field: string;
    from: FieldValue;
    to: FieldValue;
}

/** Comparable form of a column value: dates as ISO, JSON as its text. */
const scalar = (value: unknown): FieldValue => {
    if (value === null || value === undefined) return null;
    if (
        typeof value === 'string' ||
        typeof value === 'number' ||
        typeof value === 'boolean'
    )
        return value;
    if (value instanceof Date) return value.toISOString();
    return JSON.stringify(value);
};

/**
 * Fields of `after` (the request) whose value differs from `before` (the stored
 * row). Undefined in `after` means "not sent" and is skipped.
 */
export const changedFields = (
    before: Readonly<Record<string, unknown>>,
    after: Readonly<Record<string, unknown>>,
): FieldChange[] =>
    Object.keys(after)
        .filter((field) => after[field] !== undefined)
        .map((field) => ({
            field,
            from: scalar(before[field]),
            to: scalar(after[field]),
        }))
        .filter((change) => change.from !== change.to)
        .sort((a, b) => a.field.localeCompare(b.field));

/** S-05 step 5: whether this write records a new CatalogueRevision (Phase 4 §9 table). */
export const bumpsVersion = (
    resource: CatalogueResource,
    op: CatalogueWriteOp,
    changes: readonly FieldChange[],
): boolean => {
    const rule = CATALOGUE_VERSION_BUMPS[resource];
    if (op === 'created') return rule.create;
    if (op === 'deleted') return rule.delete;
    if (changes.length === 0) return false;
    if (rule.fields === 'all') return true;
    const fields = rule.fields;
    return changes.some((change) => fields.includes(change.field));
};

const show = (value: FieldValue): string =>
    value === null ? '∅' : String(value);

/**
 * The revision's `summary`: `<resource> <op> <label>`, plus the changed
 * version-relevant fields on an update, e.g.
 * `trims updated gt-launch-edition: basePrice 9850000 → 9900000`.
 */
export const revisionSummary = (
    resource: CatalogueResource,
    op: CatalogueWriteOp,
    label: string,
    changes: readonly FieldChange[] = [],
): string => {
    const rule = CATALOGUE_VERSION_BUMPS[resource];
    const relevant =
        rule.fields === 'all'
            ? changes
            : changes.filter((c) => rule.fields.includes(c.field));
    const detail = relevant
        .map((c) => `${c.field} ${show(c.from)} → ${show(c.to)}`)
        .join(', ');
    const text = `${resource} ${op} ${label}${detail ? `: ${detail}` : ''}`;
    return text.length > REVISION_SUMMARY_MAX_LENGTH
        ? `${text.slice(0, REVISION_SUMMARY_MAX_LENGTH - 1)}…`
        : text;
};
