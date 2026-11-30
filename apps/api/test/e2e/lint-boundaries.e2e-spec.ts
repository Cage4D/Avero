import { spawnSync } from 'node:child_process';
import { join } from 'node:path';

const API_ROOT = join(__dirname, '..', '..');
const LINT_TIMEOUT_MS = 120_000;

const PRISMA_IMPORT =
    "import { PrismaService } from '../../../common/database/prisma.service.js';\nexport const x = PrismaService;\n";
const MODULE_IMPORT =
    "import { CatalogueModule } from '../../modules/core/catalogue/catalogue.module.js';\nexport const x = CatalogueModule;\n";
const code = (n: number) =>
    Array.from({ length: n }, (_, i) => `export const v${i} = ${i};`);

/** [label, file, text, expected no-restricted-imports message or null]. */
const IMPORT_CASES: [string, string, string, string | null][] = [
    [
        'rejects a mapper importing Prisma',
        'src/modules/core/catalogue-admin/catalogue-admin.mapper.ts',
        PRISMA_IMPORT,
        'common/repos',
    ],
    [
        'rejects an admin-auth helper importing Prisma',
        'src/modules/core/admin-auth/admin-cookies.ts',
        PRISMA_IMPORT,
        'common/repos',
    ],
    [
        'rejects common/ importing a module',
        'src/common/security/origin.guard.ts',
        MODULE_IMPORT,
        'never import from src/modules',
    ],
    [
        'rejects a repo importing a module',
        'src/common/repos/catalogue.repo.ts',
        MODULE_IMPORT,
        'never import from src/modules',
    ],
    [
        'rejects an enum importing outside common/enums',
        'src/common/enums/cache.ts',
        "import { AppException } from '../errors/app.exception.js';\nexport const x = AppException;\n",
        'plain constants',
    ],
    [
        'allows a repo to import Prisma',
        'src/common/repos/catalogue.repo.ts',
        "import { PrismaService } from '../database/prisma.service.js';\nexport const x = PrismaService;\n",
        null,
    ],
    [
        'allows an enum to import another enum',
        'src/common/enums/cache.ts',
        "import { AppEnv } from './env.js';\nexport const x = AppEnv;\n",
        null,
    ],
];
const LINES_FILE = 'src/lib/period.ts';
const MAX_LINES_CASES = [
    // 150 code lines under 60 comment lines: at the limit, so allowed.
    [...Array.from({ length: 60 }, () => '// documented'), ...code(150)],
    code(151),
].map((lines) => ({ file: LINES_FILE, text: lines.join('\n') }));

/**
 * Q-DX-03 / Q-DX-04: each rule is proved to fire, not just to pass on today's
 * code. Text is linted as if it were the named file, so the file-kind globs in
 * eslint.config.mjs decide which rule applies. ESLint loads its config through
 * a dynamic import that Jest blocks, so one child process lints every case.
 */
describe('Lint boundaries (Q-DX-03, Q-DX-04)', () => {
    let hits: string[][] = [];

    beforeAll(() => {
        const input = [
            ...IMPORT_CASES.map(([, file, text]) => ({ file, text })),
            ...MAX_LINES_CASES,
        ];
        const run = spawnSync(
            process.execPath,
            [join(API_ROOT, 'test/support/lint-cases.mjs')],
            { cwd: API_ROOT, input: JSON.stringify(input), encoding: 'utf8' },
        );
        if (run.status !== 0) throw new Error(run.stderr);
        hits = JSON.parse(run.stdout) as string[][];
    }, LINT_TIMEOUT_MS);

    it.each(IMPORT_CASES.map((c, i) => [c[0], i, c[3]] as const))(
        '%s',
        (_label, index, message) => {
            const restricted = hits[index].filter((h) =>
                h.startsWith('no-restricted-imports'),
            );
            expect(restricted).toEqual(
                message ? [expect.stringContaining(message)] : [],
            );
        },
    );

    it('max-lines counts code, not comments, and stops at 150', () => {
        const maxLines = (i: number) =>
            hits[IMPORT_CASES.length + i].filter((h) =>
                h.startsWith('max-lines'),
            );
        expect(maxLines(0)).toEqual([]);
        expect(maxLines(1)).toHaveLength(1);
    });
});
