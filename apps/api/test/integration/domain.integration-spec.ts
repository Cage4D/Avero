import { execFileSync } from 'node:child_process';
import { PrismaPg } from '@prisma/adapter-pg';
import {
    PostgreSqlContainer,
    type StartedPostgreSqlContainer,
} from '@testcontainers/postgresql';
import {
    ArticleCategory,
    ArticleStatus,
    AssetStatus,
    Prisma,
    PrismaClient,
} from '../../generated/prisma/client.js';

// BR-27 allow-list for article bodies.
const NODES = new Set([
    'doc',
    'paragraph',
    'heading',
    'text',
    'pullQuote',
    'image',
    'specCallout',
    'bulletList',
    'orderedList',
    'listItem',
    'hardBreak',
]);
const MARKS = new Set(['bold', 'italic', 'link']);

interface TipTapNode {
    type: string;
    attrs?: { level?: number; href?: string };
    marks?: { type: string; attrs?: { href?: string } }[];
    content?: TipTapNode[];
}

/** Every node, mark and heading level that breaks BR-27. */
const violations = (node: TipTapNode): string[] => [
    ...(NODES.has(node.type) ? [] : [`node ${node.type}`]),
    ...(node.type === 'heading' &&
    !(node.attrs?.level && node.attrs.level >= 2 && node.attrs.level <= 4)
        ? [`heading level ${node.attrs?.level}`]
        : []),
    ...(node.marks ?? []).flatMap((mark) => [
        ...(MARKS.has(mark.type) ? [] : [`mark ${mark.type}`]),
        ...(mark.type === 'link' &&
        !/^(https:\/\/|\/)/.test(mark.attrs?.href ?? '')
            ? [`link ${mark.attrs?.href}`]
            : []),
    ]),
    ...(node.content ?? []).flatMap(violations),
];

describe('Domain schema and seed against Postgres (integration)', () => {
    let pgContainer: StartedPostgreSqlContainer;
    let prisma: PrismaClient;
    let databaseUrl: string;

    const seed = () =>
        execFileSync('pnpm', ['exec', 'prisma', 'db', 'seed'], {
            env: {
                ...process.env,
                APP_ENV: 'local',
                SEED_DEMO: 'true',
                DATABASE_URL: databaseUrl,
                DIRECT_URL: databaseUrl,
            },
            stdio: 'pipe',
            shell: process.platform === 'win32',
        });

    const countRows = async () => ({
        admins: await prisma.adminUser.count(),
        articles: await prisma.article.count(),
        builds: await prisma.build.count(),
        enquiries: await prisma.enquiry.count(),
        revisions: await prisma.catalogueRevision.count(),
    });

    beforeAll(async () => {
        pgContainer = await new PostgreSqlContainer(
            'postgres:17-alpine',
        ).start();
        databaseUrl = pgContainer.getConnectionUri();
        execFileSync('pnpm', ['exec', 'prisma', 'migrate', 'deploy'], {
            env: {
                ...process.env,
                DATABASE_URL: databaseUrl,
                DIRECT_URL: databaseUrl,
            },
            stdio: 'pipe',
            shell: process.platform === 'win32',
        });
        seed();
        prisma = new PrismaClient({
            adapter: new PrismaPg({ connectionString: databaseUrl }),
        });
    });

    afterAll(async () => {
        await prisma?.$disconnect();
        await pgContainer?.stop();
    });

    it('seeds three published articles, one per category, by the seed admin', async () => {
        const articles = await prisma.article.findMany({
            select: {
                category: true,
                status: true,
                publishedAt: true,
                createdById: true,
            },
        });
        const admin = await prisma.adminUser.findFirstOrThrow({
            select: { id: true },
        });

        expect(articles.map((a) => a.category).sort()).toEqual(
            Object.values(ArticleCategory).sort(),
        );
        for (const article of articles) {
            expect(article.status).toBe(ArticleStatus.published);
            expect(article.publishedAt).toBeInstanceOf(Date);
            expect(article.createdById).toBe(admin.id);
        }
    });

    it('keeps every article body inside the BR-27 allow-list', async () => {
        const articles = await prisma.article.findMany({
            select: { slug: true, body: true },
        });
        for (const { slug, body } of articles) {
            expect({
                slug,
                violations: violations(body as unknown as TipTapNode),
            }).toEqual({ slug, violations: [] });
        }
    });

    it('snapshots demo build prices from the catalogue (INV-05)', async () => {
        const builds = await prisma.build.findMany();
        expect(builds).toHaveLength(3);
        for (const build of builds) {
            expect(build.totalPrice).toBe(build.basePrice + build.optionsPrice);
            expect(build.rulesVersion).toBe(1);
        }
        const withPackage = builds.find((b) =>
            b.selectedOptionCodes.includes('pkg-performance'),
        );
        expect(withPackage?.includedOptionCodes).toEqual([
            'brakes-carbon-ceramic',
        ]);
    });

    it('allows at most one live asset version per model (INV-08)', async () => {
        const model = await prisma.model.findUniqueOrThrow({
            where: { code: 'gt' },
            select: { id: true },
        });
        const admin = await prisma.adminUser.findFirstOrThrow({
            select: { id: true },
        });
        const version = (label: string, isLive: boolean) =>
            prisma.assetVersion.create({
                data: {
                    modelId: model.id,
                    version: label,
                    environmentUrl: 'https://cdn.avero.example/env.hdr',
                    status: AssetStatus.verified,
                    isLive,
                    createdById: admin.id,
                },
            });

        await version('2027.01.1', true);
        await version('2027.01.2', false);
        await expect(version('2027.01.3', true)).rejects.toMatchObject({
            code: 'P2002',
        } satisfies Partial<Prisma.PrismaClientKnownRequestError>);
    });

    it('leaves row counts unchanged when the seed runs again', async () => {
        const before = await countRows();
        seed();
        expect(await countRows()).toEqual(before);
    });
});
