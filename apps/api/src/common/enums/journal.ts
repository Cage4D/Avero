/** Journal policy (Phase 4 E-06–E-07, E-21–E-25; Phase 5 S-11, S-12, S-14). */

export const ARTICLE_NOT_FOUND = 'Article not found';

export const ARTICLE_SLUG_TAKEN =
    'This slug is already used by another article.';

export const ARTICLE_CHANGED =
    'The article changed since you loaded it. Reload and try again.';

/** D-10: kebab case (CATALOGUE_CODE_PATTERN), at most 96 characters (ruling 8). */
export const ARTICLE_SLUG_MAX_LENGTH = 96;

/** BR-29: the metaTitle fallback is `title + suffix`. */
export const SEO_TITLE_SUFFIX = ' · AVERO';

/** BR-27 / S-12 body limits. 200 KB is read as 200 × 1024 bytes of serialised JSON. */
export const TIPTAP_MAX_DEPTH = 20;
export const TIPTAP_MAX_BYTES = 200 * 1024;

/** How an allowed attribute's value is checked. */
export enum TiptapAttrRule {
    TEXT = 'text',
    FLAG = 'flag',
    HEADING_LEVEL = 'headingLevel',
    CDN_URL = 'cdnUrl',
    HREF = 'href',
}

export interface TiptapAttrSpec {
    rule: TiptapAttrRule;
    required: boolean;
}

const attr = (rule: TiptapAttrRule, required = true): TiptapAttrSpec => ({
    rule,
    required,
});

/** E-23's node allow-list with each node's allowed attributes (rulings 1 and 2). */
export const TIPTAP_NODES: Readonly<
    Record<string, Readonly<Record<string, TiptapAttrSpec>>>
> = {
    doc: {},
    paragraph: {},
    heading: { level: attr(TiptapAttrRule.HEADING_LEVEL) },
    text: {},
    pullQuote: { attribution: attr(TiptapAttrRule.TEXT) },
    image: {
        src: attr(TiptapAttrRule.CDN_URL),
        alt: attr(TiptapAttrRule.TEXT),
        fullBleed: attr(TiptapAttrRule.FLAG, false),
    },
    specCallout: {
        label: attr(TiptapAttrRule.TEXT),
        value: attr(TiptapAttrRule.TEXT),
    },
    bulletList: {},
    orderedList: {},
    listItem: {},
    hardBreak: {},
};

/** E-23's mark allow-list. */
export const TIPTAP_MARKS: Readonly<
    Record<string, Readonly<Record<string, TiptapAttrSpec>>>
> = {
    bold: {},
    italic: {},
    link: { href: attr(TiptapAttrRule.HREF) },
};

export const TIPTAP_ROOT = 'doc';
export const TIPTAP_TEXT = 'text';
export const HEADING_LEVEL_MIN = 2;
export const HEADING_LEVEL_MAX = 4;

/** I-08 / S-14: one POST, 3 s timeout, one retry. */
export const REVALIDATE_TIMEOUT_MS = 3_000;
export const REVALIDATE_ATTEMPTS = 2;

/** I-08 tag and path contract with the frontend. */
export const JOURNAL_TAG = 'journal';
export const JOURNAL_PATH = '/journal';
export const articleTag = (slug: string) => `article:${slug}`;
export const articlePath = (slug: string) => `${JOURNAL_PATH}/${slug}`;

/**
 * D-10 statuses, restated because `src/lib` cannot import Prisma. The editor passes
 * Prisma's `ArticleStatus` into the lifecycle and its result back to Prisma, so the
 * compiler fails if the two sets ever differ.
 */
export const ARTICLE_STATUSES = ['draft', 'scheduled', 'published'] as const;
export type ArticleStatusValue = (typeof ARTICLE_STATUSES)[number];

/**
 * S-11 visibility (BR-28, A-07), as data so it is defined once: an article is public
 * when its status is in `always`, or in `whenDue` with `publishedAt <= now`.
 */
export const ARTICLE_VISIBILITY = {
    always: ['published'],
    whenDue: ['scheduled'],
} as const satisfies Record<string, readonly ArticleStatusValue[]>;

/** Phase 3 Article lifecycle: allowed status changes on update (creation allows any). */
export const ARTICLE_TRANSITIONS: Readonly<
    Record<ArticleStatusValue, readonly ArticleStatusValue[]>
> = {
    draft: ['draft', 'scheduled', 'published'],
    scheduled: ['scheduled', 'published', 'draft'],
    published: ['published', 'draft'],
};

export const INVALID_ARTICLE_TRANSITION = 'This status change is not allowed.';
export const SCHEDULED_NEEDS_FUTURE_DATE =
    'A scheduled article needs a publishedAt in the future.';
export const PUBLISHED_NEEDS_PAST_DATE =
    'A published article cannot have a publishedAt in the future.';

/** Text limits D-10 leaves open; generous for editorial copy, bounded for storage. */
export const ARTICLE_TITLE_MAX_LENGTH = 200;
export const ARTICLE_EXCERPT_MAX_LENGTH = 500;
export const ARTICLE_AUTHOR_MAX_LENGTH = 120;
export const ARTICLE_META_TITLE_MAX_LENGTH = 200;
export const ARTICLE_META_DESCRIPTION_MAX_LENGTH = 500;
export const ARTICLE_URL_MAX_LENGTH = 2048;

/** D-10: coverImageUrl and ogImageUrl must be CDN URLs, like body images. */
export const ARTICLE_IMAGE_NOT_ON_CDN = 'must be an https URL on the CDN host';

/** Article ids are cuids. */
export const ARTICLE_ID_PATTERN = /^[a-z0-9]+$/;

/** Dates in E-23/E-24 bodies: a full ISO 8601 date-time with a zone, never a bare year or date. */
export const DATE_TIME_PATTERN =
    /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(:\d{2}(\.\d{1,3})?)?(Z|[+-]\d{2}:\d{2})$/;
