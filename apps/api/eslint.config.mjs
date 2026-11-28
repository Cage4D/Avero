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

const noAuthModule = {
    regex: '(^|/)auth/',
    message:
        'Shared auth primitives live in common/security; never import from the auth module.',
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
    // Flat config replaces a rule's options instead of merging them, so each
    // file kind gets exactly one no-restricted-imports entry with all its limits.
    {
        files: ['src/modules/core/!(auth)/**/*.ts'],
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
        files: ['src/modules/core/auth/**/*.controller.ts'],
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
        files: ['src/modules/core/auth/**/*.service.ts'],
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
);
