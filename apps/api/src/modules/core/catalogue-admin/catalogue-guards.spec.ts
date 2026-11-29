import { ErrorCode } from '../../../common/enums/error-codes.js';
import { errorCode, fakeTx } from './catalogue-admin.fixture.js';
import {
    assertCodeFree,
    assertDefaultsCrossCategories,
    categoryId,
} from './option-guards.js';
import { checkRule, type RuleCodes } from './rule-guards.js';

const option = (id: string, category: string) => ({
    id,
    category: { code: category },
});
const stored = (
    id: string,
    type: string,
    o: string,
    target: string | null,
    trim: string | null = null,
) => ({
    id,
    type,
    option: { code: o },
    targetOption: target ? { code: target } : null,
    trim: trim ? { code: trim } : null,
});
const RULE: RuleCodes = {
    type: 'requires',
    optionCode: 'seat-sport',
    targetOptionCode: 'pkg-perf',
    trimCode: null,
};

const withOptions = () => {
    const { tx, queries } = fakeTx();
    tx.options.findOption.mockImplementation(
        ({ where }: { where: { code: string } }) =>
            Promise.resolve(
                (
                    {
                        'seat-sport': option('o1', 'interior'),
                        'pkg-perf': option('o2', 'package'),
                        'pkg-b': option('o3', 'package'),
                    } as Record<string, unknown>
                )[where.code] ?? null,
            ),
    );
    tx.models.findTrim.mockImplementation(
        ({ where }: { where: { code: string } }) =>
            Promise.resolve(where.code === 'gt-launch' ? { id: 't1' } : null),
    );
    return { tx, queries };
};

describe('checkRule (E-32 guards)', () => {
    it('resolves codes to ids for a safe rule', async () => {
        const { queries } = withOptions();
        await expect(
            checkRule(queries, { ...RULE, trimCode: 'gt-launch' }),
        ).resolves.toEqual({
            optionId: 'o1',
            targetOptionId: 'o2',
            trimId: 't1',
        });
    });

    it('accepts a plain default rule without a target', async () => {
        const { queries } = withOptions();
        await expect(
            checkRule(queries, {
                type: 'default',
                optionCode: 'seat-sport',
                targetOptionCode: null,
                trimCode: null,
            }),
        ).resolves.toEqual({
            optionId: 'o1',
            targetOptionId: null,
            trimId: null,
        });
    });

    it('requires a target on every other rule type', async () => {
        const { queries } = withOptions();
        expect(
            await errorCode(
                checkRule(queries, { ...RULE, targetOptionCode: null }),
            ),
        ).toBe(ErrorCode.VALIDATION_FAILED);
    });

    it.each([
        ['optionCode', { optionCode: 'nope' }],
        ['targetOptionCode', { targetOptionCode: 'nope' }],
        ['trimCode', { trimCode: 'nope' }],
    ])(
        'reports an unknown %s as VALIDATION_FAILED on that field',
        async (path, change) => {
            const { queries } = withOptions();
            const promise = checkRule(queries, { ...RULE, ...change });
            await promise.catch(
                (error: {
                    code: string;
                    details: { fields: { path: string }[] };
                }) => {
                    expect(error.code).toBe(ErrorCode.VALIDATION_FAILED);
                    expect(error.details.fields[0].path).toBe(path);
                },
            );
            expect(await errorCode(promise)).toBe(ErrorCode.VALIDATION_FAILED);
        },
    );

    it('rejects a cycle with RULE_CONFLICT and the issue path', async () => {
        const { tx, queries } = withOptions();
        tx.rules.findManyRules.mockResolvedValue([
            stored('r1', 'requires', 'pkg-perf', 'seat-sport'),
        ]);
        const promise = checkRule(queries, RULE);
        expect(await errorCode(promise)).toBe(ErrorCode.RULE_CONFLICT);
        await promise.catch((error: { details: unknown }) =>
            expect(error.details).toEqual({
                issues: [
                    {
                        kind: 'requiresCycle',
                        codes: ['seat-sport', 'pkg-perf', 'seat-sport'],
                        trim: null,
                    },
                ],
            }),
        );
    });

    it('rejects a targeted default in the same category', async () => {
        const { queries } = withOptions();
        expect(
            await errorCode(
                checkRule(queries, {
                    type: 'default',
                    optionCode: 'pkg-perf',
                    targetOptionCode: 'pkg-b',
                    trimCode: null,
                }),
            ),
        ).toBe(ErrorCode.RULE_CONFLICT);
    });

    it('lets an edit replace its own stored rule', async () => {
        const { tx, queries } = withOptions();
        tx.rules.findManyRules.mockResolvedValue([
            stored('r1', 'excludes', 'seat-sport', 'pkg-perf'),
        ]);
        await expect(checkRule(queries, RULE, 'r1')).resolves.toMatchObject({
            optionId: 'o1',
        });
        expect(await errorCode(checkRule(queries, RULE))).toBe(
            ErrorCode.RULE_CONFLICT,
        );
    });
});

describe('option guards', () => {
    it.each([
        [{ builds: true, assets: false }, 'builds'],
        [{ builds: false, assets: true }, 'assets'],
    ])('INV-07: a code used by %j is CODE_IN_USE', async (use) => {
        const { tx, queries } = fakeTx();
        tx.guards.optionCodeUse.mockResolvedValue(use);
        expect(await errorCode(assertCodeFree(queries, 'paint-black'))).toBe(
            ErrorCode.CODE_IN_USE,
        );
    });

    it('lets an unused code change', async () => {
        const { queries } = fakeTx();
        await expect(
            assertCodeFree(queries, 'paint-new'),
        ).resolves.toBeUndefined();
    });

    it('resolves a category code, or reports it unknown', async () => {
        const { tx, queries } = fakeTx();
        tx.options.findCategory
            .mockResolvedValueOnce({ id: 'c1' })
            .mockResolvedValueOnce(null);
        await expect(categoryId(queries, 'paint')).resolves.toBe('c1');
        expect(await errorCode(categoryId(queries, 'nope'))).toBe(
            ErrorCode.VALIDATION_FAILED,
        );
    });

    it('refuses to move an option into the category of its targeted default (ruling 1)', async () => {
        const { tx, queries } = fakeTx();
        const end = (id: string, code: string, category: string) => ({
            id,
            code,
            category: { code: category },
        });
        tx.rules.findManyRules.mockResolvedValue([
            {
                option: end('o1', 'pkg-a', 'package'),
                targetOption: end('o2', 'wheel-21', 'wheels'),
            },
        ]);
        expect(
            await errorCode(
                assertDefaultsCrossCategories(queries, 'o1', 'wheels'),
            ),
        ).toBe(ErrorCode.RULE_CONFLICT);
        expect(
            await errorCode(
                assertDefaultsCrossCategories(queries, 'o2', 'package'),
            ),
        ).toBe(ErrorCode.RULE_CONFLICT);
        await expect(
            assertDefaultsCrossCategories(queries, 'o1', 'interior'),
        ).resolves.toBeUndefined();
    });
});
