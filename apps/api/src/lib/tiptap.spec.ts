import { TIPTAP_MAX_BYTES, TIPTAP_MAX_DEPTH } from '../common/enums/journal.js';
import { sanitizeTiptap, type TiptapResult } from './tiptap.js';

const CDN = 'cdn.avero.example';
const policy = { cdnHost: CDN };
const doc = (...content: unknown[]) => ({ type: 'doc', content });
const p = (...content: unknown[]) => ({ type: 'paragraph', content });
const text = (value: string, marks?: unknown[]) =>
    marks
        ? { type: 'text', text: value, marks }
        : { type: 'text', text: value };
const link = (href: string) => ({ type: 'link', attrs: { href } });
const image = (src: string) => ({
    type: 'image',
    attrs: { src, alt: 'The GT at dusk', fullBleed: true },
});

const issuesOf = (result: TiptapResult) => (result.ok ? [] : result.issues);
const rules = (raw: unknown) =>
    issuesOf(sanitizeTiptap(raw, policy)).map((i) => [i.path, i.rule]);

describe('sanitizeTiptap: accepted documents', () => {
    it('keeps every allow-listed node, mark and attribute unchanged', () => {
        const body = doc(
            { type: 'heading', attrs: { level: 2 }, content: [text('Title')] },
            p(text('Bold', [{ type: 'bold' }]), { type: 'hardBreak' }),
            p(
                text('Read more', [
                    { type: 'italic' },
                    link('https://avero.example/gt'),
                ]),
            ),
            p(text('Relative', [link('/journal/drawing-the-gt')])),
            {
                type: 'pullQuote',
                attrs: { attribution: 'Design lead' },
                content: [text('One line.')],
            },
            {
                type: 'specCallout',
                attrs: { label: 'Top speed', value: '315 km/h' },
            },
            image(`https://${CDN}/journal/2027/03/abc/original.jpg`),
            {
                type: 'bulletList',
                content: [{ type: 'listItem', content: [p(text('One'))] }],
            },
            {
                type: 'orderedList',
                content: [{ type: 'listItem', content: [p(text('Two'))] }],
            },
        );

        expect(sanitizeTiptap(body, policy)).toEqual({ ok: true, doc: body });
    });

    it('accepts an image without the optional fullBleed', () => {
        const plain = {
            type: 'image',
            attrs: { src: `https://${CDN}/a.jpg`, alt: 'GT' },
        };

        expect(sanitizeTiptap(doc(plain), policy)).toEqual({
            ok: true,
            doc: doc(plain),
        });
    });

    it('defaults to the body path and accepts an empty document', () => {
        expect(sanitizeTiptap(doc(), policy)).toEqual({ ok: true, doc: doc() });
    });
});

describe('sanitizeTiptap: dropped, not rejected (S-12)', () => {
    it('drops unknown and script-like attributes and unknown keys', () => {
        const result = sanitizeTiptap(
            {
                type: 'doc',
                extra: 'x',
                content: [
                    {
                        type: 'paragraph',
                        attrs: { onclick: 'alert(1)', style: 'color:red' },
                        content: [
                            text('Hi', [
                                {
                                    type: 'link',
                                    attrs: {
                                        href: '/a',
                                        target: '_blank',
                                        onmouseover: 'x',
                                    },
                                },
                            ]),
                        ],
                    },
                ],
            },
            policy,
        );

        expect(result).toEqual({
            ok: true,
            doc: doc(p(text('Hi', [link('/a')]))),
        });
    });
});

describe('sanitizeTiptap: rejected (Q-IV-08)', () => {
    it('rejects a mark that is not an object and a required attribute set to null', () => {
        expect(rules(doc(p(text('x', ['bold']))))).toEqual([
            ['body.content.0.content.0.marks.0.type', 'allowedMark'],
        ]);
        expect(
            rules(doc(p(text('x', [{ type: 'link', attrs: { href: null } }])))),
        ).toEqual([
            ['body.content.0.content.0.marks.0.attrs.href', 'required'],
        ]);
    });

    it('rejects unknown nodes and marks', () => {
        expect(rules(doc({ type: 'script', content: [] }))).toEqual([
            ['body.content.0.type', 'allowedNode'],
        ]);
        expect(rules(doc(p(text('x', [{ type: 'underline' }]))))).toEqual([
            ['body.content.0.content.0.marks.0.type', 'allowedMark'],
        ]);
    });

    it.each([
        'javascript:alert(1)',
        'JavaScript:alert(1)',
        'java\tscript:alert(1)',
        ' javascript:alert(1)',
        'data:text/html,<script>alert(1)</script>',
        'vbscript:msgbox',
        'http://avero.example',
        '//evil.example/x',
        '\\\\evil.example',
    ])('rejects the link %j', (href) => {
        expect(rules(doc(p(text('x', [link(href)]))))).toEqual([
            ['body.content.0.content.0.marks.0.attrs.href', 'href'],
        ]);
    });

    it.each([
        'https://evil.example/x.jpg',
        `http://${CDN}/x.jpg`,
        `https://user@${CDN}/x.jpg`,
        'not a url',
    ])('rejects the image src %j', (src) => {
        expect(rules(doc(image(src)))).toEqual([
            ['body.content.0.attrs.src', 'cdnUrl'],
        ]);
    });

    it('rejects every image when no CDN host is configured', () => {
        const result = sanitizeTiptap(doc(image(`https://${CDN}/x.jpg`)), {});

        expect(issuesOf(result).map((i) => i.rule)).toEqual(['cdnUrl']);
    });

    it('rejects headings outside levels 2–4 and missing required attributes', () => {
        expect(
            rules(doc({ type: 'heading', attrs: { level: 1 }, content: [] })),
        ).toEqual([['body.content.0.attrs.level', 'headingLevel']]);
        expect(rules(doc({ type: 'heading', content: [] }))).toEqual([
            ['body.content.0.attrs.level', 'required'],
        ]);
        expect(
            rules(
                doc({
                    type: 'image',
                    attrs: { src: `https://${CDN}/a.jpg`, fullBleed: 'yes' },
                }),
            ),
        ).toEqual([
            ['body.content.0.attrs.alt', 'required'],
            ['body.content.0.attrs.fullBleed', 'flag'],
        ]);
        expect(
            rules(
                doc({
                    type: 'pullQuote',
                    attrs: { attribution: 7 },
                    content: [],
                }),
            ),
        ).toEqual([['body.content.0.attrs.attribution', 'text']]);
    });

    it('rejects a root that is not doc, and doc anywhere else', () => {
        expect(rules(p(text('x')))).toEqual([['body.type', 'allowedNode']]);
        expect(rules(doc(doc()))).toEqual([
            ['body.content.0.type', 'allowedNode'],
        ]);
        expect(rules('not an object')).toEqual([['body.type', 'allowedNode']]);
    });

    it('rejects malformed structure', () => {
        expect(rules({ type: 'doc', content: 'x' })).toEqual([
            ['body.content', 'isArray'],
        ]);
        expect(rules(doc({ type: 'text', text: '' }))).toEqual([
            ['body.content.0.text', 'isString'],
        ]);
        expect(
            rules(doc(p({ type: 'text', text: 'x', marks: 'bold' }))),
        ).toEqual([['body.content.0.content.0.marks', 'isArray']]);
    });

    it(`rejects nesting deeper than ${TIPTAP_MAX_DEPTH}`, () => {
        let node: unknown = { type: 'paragraph' };
        for (let depth = 2; depth <= TIPTAP_MAX_DEPTH; depth++)
            node = { type: 'listItem', content: [node] };
        expect(sanitizeTiptap(doc(node), policy).ok).toBe(false);
        expect(rules(doc(node)).map(([, rule]) => rule)).toEqual(['maxDepth']);

        let shallow: unknown = { type: 'paragraph' };
        for (let depth = 3; depth <= TIPTAP_MAX_DEPTH; depth++)
            shallow = { type: 'listItem', content: [shallow] };
        expect(sanitizeTiptap(doc(shallow), policy).ok).toBe(true);
    });

    it(`rejects a body over ${TIPTAP_MAX_BYTES} bytes`, () => {
        const filler = 'x'.repeat(TIPTAP_MAX_BYTES);

        expect(rules(doc(p(text(filler))))).toEqual([['body', 'maxBytes']]);
        expect(rules(undefined)).toEqual([['body.type', 'allowedNode']]);
    });
});
