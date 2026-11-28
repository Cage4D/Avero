import { createHash } from 'node:crypto';

/** A value that can feed an ETag. `null` stands for "no rows yet". */
export type EtagPart = string | number | Date | null;

type QueryValue = string | number | undefined;

const canonical = (part: EtagPart): string | number | null =>
    part instanceof Date ? part.toISOString() : part;

/**
 * Weak ETag (`W/"…"`) over the ordered parts. JSON keeps `1` and `"1"` apart,
 * and hashing keeps the header short and free of quotes.
 */
export const weakEtag = (...parts: readonly EtagPart[]): string => {
    const digest = createHash('sha256')
        .update(JSON.stringify(parts.map(canonical)))
        .digest('base64url');
    return `W/"${digest}"`;
};

/** Query entries in a stable order, dropping absent values. */
const canonicalQuery = (query: Readonly<Record<string, QueryValue>>): string =>
    JSON.stringify(
        Object.entries(query)
            .filter(([, value]) => value !== undefined)
            .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0)),
    );

/** E-01, E-02: rules version and the latest model and trim edits. */
export const catalogueEtag = (input: {
    rulesVersion: number;
    modelUpdatedAt: Date | null;
    trimUpdatedAt: Date | null;
}): string =>
    weakEtag(input.rulesVersion, input.modelUpdatedAt, input.trimUpdatedAt);

/** E-03: rules version and model code. */
export const configuratorEtag = (input: {
    rulesVersion: number;
    model: string;
}): string => weakEtag(input.rulesVersion, input.model);

/** E-04: model code and its live asset version. */
export const manifestEtag = (input: {
    model: string;
    version: string;
}): string => weakEtag(input.model, input.version);

/** E-06: the first page's `(id, updatedAt)` pairs plus the query. */
export const journalListEtag = (input: {
    items: readonly { id: string; updatedAt: Date }[];
    query: Readonly<Record<string, QueryValue>>;
}): string =>
    weakEtag(
        ...input.items.flatMap((item) => [item.id, item.updatedAt]),
        canonicalQuery(input.query),
    );

/** E-07: article id and its last edit. */
export const articleEtag = (input: { id: string; updatedAt: Date }): string =>
    weakEtag(input.id, input.updatedAt);
