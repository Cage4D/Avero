import {
    ArticleCategory,
    ArticleStatus,
    Prisma,
} from '../generated/prisma/client.js';

// Three V1 launch articles, one per category (Phase 3 §13). Bodies are TipTap
// documents using only BR-27's allow-listed nodes and marks. No `image` nodes:
// BR-27 requires a CDN URL issued by this system, and none exists yet.

type Mark =
    | { type: 'bold' }
    | { type: 'italic' }
    | { type: 'link'; attrs: { href: string } };
type Inline =
    { type: 'text'; text: string; marks?: Mark[] } | { type: 'hardBreak' };

const text = (value: string, ...marks: Mark[]): Inline =>
    marks.length
        ? { type: 'text', text: value, marks }
        : { type: 'text', text: value };
const bold: Mark = { type: 'bold' };
const italic: Mark = { type: 'italic' };

const p = (...content: Inline[]) => ({ type: 'paragraph', content });
const h = (level: 2 | 3 | 4, value: string) => ({
    type: 'heading',
    attrs: { level },
    content: [text(value)],
});
const bullets = (...items: string[]) => ({
    type: 'bulletList',
    content: items.map((item) => ({
        type: 'listItem',
        content: [p(text(item))],
    })),
});
const steps = (...items: string[]) => ({
    type: 'orderedList',
    content: items.map((item) => ({
        type: 'listItem',
        content: [p(text(item))],
    })),
});
const pullQuote = (quote: string, attribution: string) => ({
    type: 'pullQuote',
    attrs: { attribution },
    content: [text(quote)],
});
const specCallout = (label: string, value: string) => ({
    type: 'specCallout',
    attrs: { label, value },
});
const doc = (...content: object[]) => ({ type: 'doc', content });

const cover = (slug: string) =>
    `https://cdn.avero.example/journal/${slug}/cover.jpg`;

export const ARTICLES = [
    {
        slug: 'drawing-the-gt-silhouette',
        title: 'Drawing the GT silhouette',
        excerpt: 'How one unbroken line from nose to tail shaped the AVERO GT.',
        category: ArticleCategory.design,
        authorName: 'AVERO Design Studio',
        publishedAt: new Date('2026-11-02T09:00:00.000Z'),
        body: doc(
            p(
                text('The GT began as a single pencil line: '),
                text('one stroke from the nose to the tail', italic),
                text(', drawn before any package or powertrain was fixed.'),
            ),
            h(2, 'Proportion first'),
            p(
                text(
                    'A long dash-to-axle ratio and a low cowl set the stance. Every surface after that answers to the line.',
                ),
            ),
            pullQuote(
                'If the line is right, the car is already half finished.',
                'Head of Exterior Design',
            ),
            h(3, 'What the line decided'),
            bullets(
                'The roof peak sits behind the driver, not above them.',
                'The shoulder rises once, over the rear wheel.',
                'No crease is added unless it carries light.',
            ),
        ),
    },
    {
        slug: 'inside-the-gt-powertrain',
        title: 'Inside the GT powertrain',
        excerpt:
            'The numbers behind the Launch Edition, and the choices that produced them.',
        category: ArticleCategory.engineering,
        authorName: 'AVERO Engineering',
        publishedAt: new Date('2026-11-09T09:00:00.000Z'),
        body: doc(
            p(
                text('The Launch Edition delivers '),
                text('485 kW', bold),
                text(' and '),
                text('800 Nm', bold),
                text(' through all four wheels.'),
            ),
            specCallout('0–100 km/h', '3.4 s'),
            specCallout('Top speed', '315 km/h'),
            h(2, 'How we tuned it'),
            steps(
                'Set the torque curve for the first 50 metres, not the dyno peak.',
                'Balance the front and rear split for corner exit.',
                'Hold the weight to 1,790 kg with a carbon passenger cell.',
            ),
            p(
                text('Full figures are on the '),
                text('GT model page', {
                    type: 'link',
                    attrs: { href: '/models/gt' },
                }),
                text('.'),
            ),
        ),
    },
    {
        slug: 'avero-gt-launch-edition-announced',
        title: 'AVERO GT Launch Edition announced',
        excerpt:
            'The first AVERO opens for configuration, with RS and X to follow.',
        category: ArticleCategory.announcements,
        authorName: 'AVERO',
        publishedAt: new Date('2026-11-16T09:00:00.000Z'),
        body: doc(
            p(
                text(
                    'Today the AVERO GT Launch Edition opens for configuration.',
                ),
            ),
            h(2, 'What comes next'),
            bullets(
                'The GT Touring trim joins the Launch Edition.',
                'The RS and X are in development and appear in the lineup as previews.',
            ),
            p(
                text('Configure yours, save it as an AVERO Code,'),
                { type: 'hardBreak' },
                text('and book a test drive at one of our showrooms.'),
            ),
        ),
    },
];

/** Upserts the launch articles by slug; `adminId` is recorded as author of the edit. */
export async function seedJournal(
    tx: Prisma.TransactionClient,
    adminId: string,
): Promise<void> {
    for (const { slug, ...article } of ARTICLES) {
        const data = {
            ...article,
            coverImageUrl: cover(slug),
            status: ArticleStatus.published,
            updatedById: adminId,
        };
        await tx.article.upsert({
            where: { slug },
            create: { ...data, slug, createdById: adminId },
            update: data,
        });
    }
}
