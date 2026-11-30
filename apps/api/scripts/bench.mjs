import { generateKeyPairSync } from 'node:crypto';
import { performance } from 'node:perf_hooks';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);

const percentile = (sorted, p) =>
    sorted[Math.min(sorted.length - 1, Math.floor(sorted.length * p))];

async function measure(url, headers, total, concurrency) {
    const latencies = [];
    const started = performance.now();
    let issued = 0;

    const worker = async () => {
        while (issued < total) {
            issued++;
            const t0 = performance.now();
            const res = await fetch(url, { headers });
            await res.arrayBuffer();
            latencies.push(performance.now() - t0);
        }
    };

    await Promise.all(Array.from({ length: concurrency }, () => worker()));
    const elapsedSec = (performance.now() - started) / 1000;
    latencies.sort((a, b) => a - b);

    return {
        rps: Math.round(total / elapsedSec),
        p50Ms: Number(percentile(latencies, 0.5).toFixed(2)),
        p95Ms: Number(percentile(latencies, 0.95).toFixed(2)),
        p99Ms: Number(percentile(latencies, 0.99).toFixed(2)),
    };
}

async function main() {
    const { privateKey, publicKey } = generateKeyPairSync('rsa', {
        modulusLength: 2048,
        publicKeyEncoding: { type: 'spki', format: 'pem' },
        privateKeyEncoding: { type: 'pkcs8', format: 'pem' },
    });

    process.env.NODE_ENV = 'test';
    process.env.APP_ENV = 'local';
    process.env.DATABASE_URL = 'postgresql://bench:bench@localhost:5432/bench';
    process.env.JWT_PRIVATE_KEY = Buffer.from(privateKey).toString('base64');
    process.env.JWT_PUBLIC_KEY = Buffer.from(publicKey).toString('base64');
    process.env.CORS_ORIGINS = 'http://localhost:3000';
    process.env.THROTTLE_LIMIT = '100000';

    const { Test } = require('@nestjs/testing');
    const { ModelStatus } = require('../dist/generated/prisma/client');
    const {
        PrismaService,
    } = require('../dist/src/common/database/prisma.service');
    const {
        CatalogueRepo,
    } = require('../dist/src/common/repos/catalogue.repo');
    const { AppModule } = require('../dist/src/app.module');
    const { configureApp } = require('../dist/src/app.setup');
    const { API_PREFIX } = require('../dist/src/openapi');

    const now = new Date();
    const gt = {
        code: 'gt',
        name: 'AVERO GT',
        tagline: 'Grand touring, redrawn.',
        status: ModelStatus.live,
        trims: [
            {
                code: 'gt-launch-edition',
                name: 'Launch Edition',
                basePrice: 18950000,
                specs: {
                    powerKw: 485,
                    torqueNm: 800,
                    zeroTo100S: 3.4,
                    topSpeedKmh: 315,
                    weightKg: 1790,
                    extras: {},
                },
            },
        ],
    };

    const fakeCatalogueRepo = {
        findModel: ({ where }) =>
            Promise.resolve(where.code === gt.code ? gt : null),
        aggregateRevisions: () => Promise.resolve({ _max: { version: 1 } }),
        aggregateModels: () => Promise.resolve({ _max: { updatedAt: now } }),
        aggregateTrims: () => Promise.resolve({ _max: { updatedAt: now } }),
    };

    const moduleRef = await Test.createTestingModule({ imports: [AppModule] })
        .overrideProvider(PrismaService)
        .useValue({
            $connect: () => Promise.resolve(),
            $disconnect: () => Promise.resolve(),
            $queryRaw: () => Promise.resolve([1]),
        })
        .overrideProvider(CatalogueRepo)
        .useValue(fakeCatalogueRepo)
        .compile();

    const app = moduleRef.createNestApplication();
    configureApp(app);
    await app.listen(0);

    const { port } = app.getHttpServer().address();
    const base = `http://127.0.0.1:${port}/${API_PREFIX}`;

    const health = await measure(`${base}/health`, {}, 1000, 20);
    const modelGt = await measure(`${base}/models/gt`, {}, 1000, 20);

    // S-01: the pure engine on the budget case, against its 1 ms median budget.
    const {
        measureBudgetCase,
    } = require('../dist/src/lib/rules-engine/budget-snapshot.fixture');
    const { validateSelection } = require('../dist/src/lib/rules-engine/index');
    const {
        RULES_ENGINE_BUDGET_MS,
    } = require('../dist/src/common/enums/rules-engine');
    const engine = measureBudgetCase(validateSelection);
    const rulesEngine = {
        medianMs: Number(engine.medianMs.toFixed(3)),
        p95Ms: Number(engine.p95Ms.toFixed(3)),
        budgetMs: RULES_ENGINE_BUDGET_MS,
        withinBudget: engine.medianMs < RULES_ENGINE_BUDGET_MS,
    };

    process.stdout.write(
        `${JSON.stringify({ health, modelGt, rulesEngine }, null, 2)}\n`,
    );

    await app.close();
}

void main();
