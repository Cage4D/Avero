import {
    HEADING_LEVEL_MAX,
    HEADING_LEVEL_MIN,
    TiptapAttrRule,
    type TiptapAttrSpec,
} from '../common/enums/journal.js';

/**
 * A TipTap (ProseMirror) JSON node, as stored in `Article.body`. Type aliases,
 * not interfaces, so a cleaned document is assignable to Prisma's JSON input.
 */
export type TiptapNode = {
    type: string;
    attrs?: { [name: string]: string | number | boolean };
    content?: TiptapNode[];
    marks?: TiptapMark[];
    text?: string;
};

export type TiptapMark = {
    type: string;
    attrs?: { [name: string]: string | number | boolean };
};

export interface TiptapPolicy {
    /** Image `src` must be `https://<cdnHost>/…`; unset rejects every image. */
    cdnHost?: string;
}

export interface TiptapIssue {
    path: string;
    rule: string;
    message: string;
}

export interface WalkContext {
    policy: TiptapPolicy;
    issues: TiptapIssue[];
}

export type TiptapResult =
    { ok: true; doc: TiptapNode } | { ok: false; issues: TiptapIssue[] };

export type Attrs = NonNullable<TiptapNode['attrs']>;

export const isObject = (value: unknown): value is { [key: string]: unknown } =>
    typeof value === 'object' && value !== null && !Array.isArray(value);

/** Browsers ignore ASCII whitespace and controls inside a scheme (`java\tscript:`). */
const scheme = (url: string): string | null => {
    const visible = [...url].filter((char) => char > ' ').join('');
    const match = /^([a-z][a-z0-9+.-]*):/i.exec(visible);
    return match ? match[1].toLowerCase() : null;
};

const validHref = (href: string): boolean => {
    const found = scheme(href);
    if (found !== null) return found === 'https';
    return !/^[\\/]{2}/.test(href.trimStart());
};

/** An `https:` URL on the configured CDN host; always false without one. */
export const validCdnUrl = (src: string, cdnHost?: string): boolean => {
    if (!cdnHost || !URL.canParse(src)) return false;
    const url = new URL(src);
    return (
        url.protocol === 'https:' && url.hostname === cdnHost && !url.username
    );
};

const checkAttr = (
    spec: TiptapAttrSpec,
    value: unknown,
    policy: TiptapPolicy,
): value is Attrs[string] => {
    switch (spec.rule) {
        case TiptapAttrRule.FLAG:
            return typeof value === 'boolean';
        case TiptapAttrRule.HEADING_LEVEL:
            return (
                Number.isInteger(value) &&
                Number(value) >= HEADING_LEVEL_MIN &&
                Number(value) <= HEADING_LEVEL_MAX
            );
        case TiptapAttrRule.CDN_URL:
            return (
                typeof value === 'string' && validCdnUrl(value, policy.cdnHost)
            );
        case TiptapAttrRule.HREF:
            return typeof value === 'string' && validHref(value);
        case TiptapAttrRule.TEXT:
            return typeof value === 'string';
    }
};

/** Keeps only allowed attributes; a missing required one or a bad value is an issue. */
export const cleanAttrs = (
    specs: Readonly<Record<string, TiptapAttrSpec>>,
    raw: unknown,
    path: string,
    ctx: WalkContext,
): Attrs | undefined => {
    const given = isObject(raw) ? raw : {};
    const kept: Attrs = {};
    for (const [name, spec] of Object.entries(specs)) {
        const value = given[name];
        if (value === undefined || value === null) {
            if (spec.required)
                ctx.issues.push({
                    path: `${path}.attrs.${name}`,
                    rule: 'required',
                    message: `${name} is required`,
                });
            continue;
        }
        if (checkAttr(spec, value, ctx.policy)) kept[name] = value;
        else
            ctx.issues.push({
                path: `${path}.attrs.${name}`,
                rule: spec.rule,
                message: `${name} is not allowed here`,
            });
    }
    return Object.keys(kept).length > 0 ? kept : undefined;
};
