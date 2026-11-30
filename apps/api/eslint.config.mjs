// @ts-check
import eslint from '@eslint/js';
import eslintPluginPrettierRecommended from 'eslint-plugin-prettier/recommended';
import globals from 'globals';
import tseslint from 'typescript-eslint';

const controllerDataAccess = {
    regex: '/common/(repos|database)/',
    message:
        'Controllers must call services, never repositories or Prisma directly.',
};

const serviceDataAccess = {
    regex: '/common/database/',
    message:
        'Services must access data through common/repos, never Prisma directly.',
};

const serviceExpress = {
    name: 'express',
    message: 'Services must not depend on Express HTTP types.',
};

// Q-DX-04: Prisma only in common/repos (CLAUDE.md rule 2), for every file kind.
const moduleDataAccess = {
    regex: '/common/database/',
    message:
        'Prisma is reached only through common/repos; helpers, mappers and DTOs never import common/database.',
};

const commonToModules = {
    regex: '(^|/)modules/',
    message:
        'common/ is shared by every module; it must never import from src/modules.',
};

const enumsPure = {
    regex: '^\\.\\./|/generated/',
    message:
        'common/enums holds plain constants (src/lib imports them): only other enums and @nestjs/common.',
};

const noAuthModule = {
    regex: '(^|/)admin-auth/',
    message:
        'Shared auth primitives live in common/security; never import from the admin-auth module.',
};

// Q-DI-03 / INV-06: builds are immutable. No code path may change or remove
// one, through any Prisma client or transaction (`*.build.update(...)`).
const buildMutation = {
    selector:
        "CallExpression[callee.object.property.name='build'][callee.property.name=/^(update|updateMany|updateManyAndReturn|upsert|delete|deleteMany)$/]",
    message:
        'Builds are immutable (INV-06): never update, upsert or delete one.',
};

export default tseslint.config(
    {
        ignores: ['eslint.config.mjs'],
    },
    eslint.configs.recommended,
    ...tseslint.configs.recommendedTypeChecked,
    eslintPluginPrettierRecommended,
    {
        languageOptions: {
            globals: {
                ...globals.node,
                ...globals.jest,
            },
            sourceType: 'commonjs',
            parserOptions: {
                projectService: true,
                tsconfigRootDir: import.meta.dirname,
            },
        },
    },
    {
        rules: {
            '@typescript-eslint/no-explicit-any': 'error',
            '@typescript-eslint/no-floating-promises': 'error',
            '@typescript-eslint/no-unsafe-argument': 'error',
            'prettier/prettier': ['error', { endOfLine: 'auto' }],
        },
    },
    {
        files: ['src/**/*.ts'],
        rules: {
            'no-console': 'error',
        },
    },
    // The only no-restricted-syntax entry: flat config would replace, not
    // merge, its options if another block set it.
    {
        files: ['**/*.ts'],
        rules: {
            'no-restricted-syntax': ['error', buildMutation],
        },
    },
    // Flat config replaces a rule's options instead of merging them, so each
    // file kind gets exactly one no-restricted-imports entry with all its limits.
    {
        files: ['src/modules/core/!(admin-auth)/**/*.ts'],
        rules: {
            'no-restricted-imports': ['error', { patterns: [noAuthModule] }],
        },
    },
    {
        files: ['src/modules/**/*.controller.ts'],
        rules: {
            'no-restricted-imports': [
                'error',
                { patterns: [controllerDataAccess, noAuthModule] },
            ],
        },
    },
    {
        files: ['src/modules/core/admin-auth/**/*.controller.ts'],
        rules: {
            'no-restricted-imports': [
                'error',
                { patterns: [controllerDataAccess] },
            ],
        },
    },
    {
        files: ['src/modules/**/*.service.ts'],
        rules: {
            'no-restricted-imports': [
                'error',
                {
                    paths: [serviceExpress],
                    patterns: [serviceDataAccess, noAuthModule],
                },
            ],
        },
    },
    {
        files: ['src/modules/core/admin-auth/**/*.service.ts'],
        rules: {
            'no-restricted-imports': [
                'error',
                { paths: [serviceExpress], patterns: [serviceDataAccess] },
            ],
        },
    },
    {
        files: ['src/lib/**/*.ts'],
        rules: {
            'no-restricted-imports': [
                'error',
                {
                    patterns: [
                        {
                            regex: '^@nestjs/|/common/(?!enums/)|/modules/|/generated/',
                            message:
                                'src/lib must remain pure helpers (only common/enums allowed, no framework or module dependencies).',
                        },
                    ],
                },
            ],
        },
    },
    // Q-DX-04: module helpers, mappers and DTOs (services and controllers have
    // their own entries above). Specs may wire across layers.
    {
        files: ['src/modules/core/!(admin-auth)/**/*.ts'],
        ignores: ['**/*.service.ts', '**/*.controller.ts', '**/*.spec.ts'],
        rules: {
            'no-restricted-imports': [
                'error',
                { patterns: [moduleDataAccess, noAuthModule] },
            ],
        },
    },
    {
        files: ['src/modules/core/admin-auth/**/*.ts'],
        ignores: ['**/*.service.ts', '**/*.controller.ts', '**/*.spec.ts'],
        rules: {
            'no-restricted-imports': [
                'error',
                { patterns: [moduleDataAccess] },
            ],
        },
    },
    // Q-DX-04: common/ never depends on modules; only repos, the database
    // module and the readiness ping touch Prisma.
    {
        files: ['src/common/**/*.ts'],
        ignores: [
            'src/common/repos/**',
            'src/common/database/**',
            'src/common/observability/readiness.service.ts',
            'src/common/enums/**',
            '**/*.spec.ts',
        ],
        rules: {
            'no-restricted-imports': [
                'error',
                { patterns: [commonToModules, moduleDataAccess] },
            ],
        },
    },
    {
        files: [
            'src/common/repos/**/*.ts',
            'src/common/database/**/*.ts',
            'src/common/observability/readiness.service.ts',
        ],
        ignores: ['**/*.spec.ts'],
        rules: {
            'no-restricted-imports': ['error', { patterns: [commonToModules] }],
        },
    },
    {
        files: ['src/common/enums/**/*.ts'],
        ignores: ['**/*.spec.ts'],
        rules: {
            'no-restricted-imports': ['error', { patterns: [enumsPure] }],
        },
    },
    // Q-DX-03: one job per file. Code lines only, so doc comments never count
    // against it. Specs, fixtures and test/ are exempt; prisma seeds are data
    // and sit outside the lint glob.
    {
        files: ['src/**/*.ts', 'scripts/**/*.ts'],
        ignores: ['**/*.spec.ts', '**/*.fixture.ts'],
        rules: {
            'max-lines': [
                'error',
                { max: 150, skipBlankLines: true, skipComments: true },
            ],
        },
    },
);
