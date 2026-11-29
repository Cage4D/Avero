import {
    TIPTAP_MARKS,
    TIPTAP_MAX_BYTES,
    TIPTAP_MAX_DEPTH,
    TIPTAP_NODES,
    TIPTAP_ROOT,
    TIPTAP_TEXT,
} from '../common/enums/journal.js';
import {
    cleanAttrs,
    isObject,
    type TiptapMark,
    type TiptapNode,
    type TiptapPolicy,
    type TiptapResult,
    type WalkContext,
} from './tiptap-attrs.js';

export type {
    TiptapIssue,
    TiptapMark,
    TiptapNode,
    TiptapPolicy,
    TiptapResult,
} from './tiptap-attrs.js';

const issue = (
    ctx: WalkContext,
    path: string,
    rule: string,
    message: string,
) => {
    ctx.issues.push({ path, rule, message });
};

const cleanMarks = (raw: unknown, path: string, ctx: WalkContext) => {
    if (raw === undefined) return undefined;
    if (!Array.isArray(raw)) {
        issue(ctx, `${path}.marks`, 'isArray', 'marks must be a list');
        return undefined;
    }
    return raw.flatMap((mark: unknown, i): TiptapMark[] => {
        const at = `${path}.marks.${i}`;
        if (
            !isObject(mark) ||
            typeof mark.type !== 'string' ||
            !Object.hasOwn(TIPTAP_MARKS, mark.type)
        ) {
            issue(ctx, `${at}.type`, 'allowedMark', 'this mark is not allowed');
            return [];
        }
        const { type } = mark;
        const attrs = cleanAttrs(TIPTAP_MARKS[type], mark.attrs, at, ctx);
        return [attrs ? { type, attrs } : { type }];
    });
};

const cleanNode = (
    raw: unknown,
    path: string,
    depth: number,
    ctx: WalkContext,
): TiptapNode | null => {
    if (depth > TIPTAP_MAX_DEPTH) {
        issue(
            ctx,
            path,
            'maxDepth',
            `the body nests deeper than ${TIPTAP_MAX_DEPTH} levels`,
        );
        return null;
    }
    const type = isObject(raw) ? raw.type : undefined;
    const allowed =
        typeof type === 'string' &&
        Object.hasOwn(TIPTAP_NODES, type) &&
        (type === TIPTAP_ROOT) === (depth === 1);
    if (!isObject(raw) || !allowed) {
        issue(
            ctx,
            `${path}.type`,
            'allowedNode',
            'this node is not allowed here',
        );
        return null;
    }
    const node: TiptapNode = { type };
    const attrs = cleanAttrs(TIPTAP_NODES[type], raw.attrs, path, ctx);
    if (attrs) node.attrs = attrs;
    if (type === TIPTAP_TEXT) {
        if (typeof raw.text === 'string' && raw.text.length > 0)
            node.text = raw.text;
        else
            issue(
                ctx,
                `${path}.text`,
                'isString',
                'text must be a non-empty string',
            );
        const marks = cleanMarks(raw.marks, path, ctx);
        if (marks) node.marks = marks;
    }
    if (raw.content !== undefined) {
        if (!Array.isArray(raw.content))
            issue(ctx, `${path}.content`, 'isArray', 'content must be a list');
        else
            node.content = raw.content.flatMap((child: unknown, i) => {
                const cleaned = cleanNode(
                    child,
                    `${path}.content.${i}`,
                    depth + 1,
                    ctx,
                );
                return cleaned ? [cleaned] : [];
            });
    }
    return node;
};

/**
 * BR-27 / S-12: walk a TipTap document against E-23's allow-list. Unknown nodes and
 * marks, bad links, off-CDN images and over-deep or oversized bodies are issues;
 * unknown attributes and keys are dropped from the returned copy.
 */
export const sanitizeTiptap = (
    raw: unknown,
    policy: TiptapPolicy,
    path = 'body',
): TiptapResult => {
    const serialised = JSON.stringify(raw) ?? '';
    if (Buffer.byteLength(serialised) > TIPTAP_MAX_BYTES)
        return {
            ok: false,
            issues: [
                {
                    path,
                    rule: 'maxBytes',
                    message: `the body is over ${TIPTAP_MAX_BYTES} bytes`,
                },
            ],
        };
    const ctx: WalkContext = { policy, issues: [] };
    const doc = cleanNode(raw, path, 1, ctx);
    return doc && ctx.issues.length === 0
        ? { ok: true, doc }
        : { ok: false, issues: ctx.issues };
};
