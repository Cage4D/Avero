import type { ConfigService } from '@nestjs/config';
import { ErrorCode } from '../../../common/enums/error-codes.js';
import type { CatalogueAdminRepo } from '../../../common/repos/catalogue-admin.repo.js';
import {
    cursorKey,
    decodeRankCursor,
    encodeCursor,
    encodeRankCursor,
} from '../../../lib/cursor.js';
import { errorCode, fakeTx } from './catalogue-admin.fixture.js';
import { CataloguePager } from './catalogue-pager.js';
import { ModelReadsService } from './model-reads.service.js';
import { OptionReadsService } from './option-reads.service.js';

const SECRET = 'reads-secret';
const KEY = cursorKey(SECRET);

const setup = () => {
    const { tx, queries } = fakeTx();
    const pager = new CataloguePager({
        getOrThrow: () => SECRET,
    } as unknown as ConfigService);
    const repo = queries as unknown as CatalogueAdminRepo;
    return {
        tx,
        models: new ModelReadsService(repo, pager),
        options: new OptionReadsService(repo, pager),
    };
};

const ranked = (n: number) =>
    Array.from({ length: n }, (_, i) => ({
        id: `id${i}`,
        sortOrder: i,
        code: `c${i}`,
    }));

describe('catalogue admin lists', () => {
    it('pages models by (sortOrder, id) with a signed rank cursor', async () => {
        const { tx, models } = setup();
        tx.models.findManyModels.mockResolvedValue(ranked(3));
        const page = await models.listModels({ limit: 2 });
        expect(page.items).toHaveLength(2);
        expect(decodeRankCursor(page.nextCursor ?? '', KEY)).toEqual({
            rank: 1,
            id: 'id1',
        });
        expect(tx.models.findManyModels).toHaveBeenCalledWith(
            expect.objectContaining({
                take: 3,
                orderBy: [{ sortOrder: 'asc' }, { id: 'asc' }],
                where: {},
            }),
        );
    });

    it('continues after a cursor and filters trims by model', async () => {
        const { tx, models } = setup();
        tx.models.findManyTrims.mockResolvedValue([]);
        await models.listTrims({
            limit: 2,
            modelCode: 'gt',
            cursor: encodeRankCursor({ rank: 4, id: 'x' }, KEY),
        });
        expect(tx.models.findManyTrims).toHaveBeenCalledWith(
            expect.objectContaining({
                where: {
                    AND: [
                        { model: { code: 'gt' } },
                        {
                            OR: [
                                { sortOrder: { gt: 4 } },
                                { sortOrder: 4, id: { gt: 'x' } },
                            ],
                        },
                    ],
                },
            }),
        );
    });

    it('rejects a time cursor where a rank cursor is expected', async () => {
        const { models } = setup();
        const wrong = encodeCursor({ at: new Date(0), id: 'x' }, KEY);
        expect(
            await errorCode(models.listModels({ limit: 2, cursor: wrong })),
        ).toBe(ErrorCode.VALIDATION_FAILED);
    });

    it('lists a trim’s options in option order, or 404 for an unknown trim', async () => {
        const { tx, models } = setup();
        tx.models.findTrim
            .mockResolvedValueOnce({ id: 't1' })
            .mockResolvedValueOnce(null);
        tx.rules.findManyTrimOptions.mockResolvedValue([
            {
                trimId: 't1',
                optionId: 'o1',
                price: 5,
                trim: { code: 'gt' },
                option: { code: 'p', sortOrder: 1 },
            },
        ]);
        await expect(
            models.listTrimOptions('t1', {
                limit: 5,
                cursor: encodeRankCursor({ rank: 0, id: 'o0' }, KEY),
            }),
        ).resolves.toEqual({
            items: [
                {
                    trimId: 't1',
                    trimCode: 'gt',
                    optionId: 'o1',
                    optionCode: 'p',
                    price: 5,
                },
            ],
            nextCursor: null,
        });
        expect(
            await errorCode(models.listTrimOptions('t9', { limit: 5 })),
        ).toBe(ErrorCode.RESOURCE_NOT_FOUND);
    });

    it('lists rules oldest first, filtered by type and trim, after a time cursor', async () => {
        const { tx, options } = setup();
        tx.rules.findManyRules.mockResolvedValue([]);
        const at = new Date('2027-01-01T00:00:00.000Z');
        await options.listRules({
            limit: 5,
            type: 'requires',
            trimCode: 'gt',
            cursor: encodeCursor({ at, id: 'r1' }, KEY),
        });
        expect(tx.rules.findManyRules).toHaveBeenCalledWith(
            expect.objectContaining({
                orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
                where: {
                    AND: [
                        { type: 'requires' },
                        { trim: { code: 'gt' } },
                        {
                            OR: [
                                { createdAt: { gt: at } },
                                { createdAt: at, id: { gt: 'r1' } },
                            ],
                        },
                    ],
                },
            }),
        );
    });

    it.each([
        ['getModel', 'models', 'findModel'],
        ['getTrim', 'models', 'findTrim'],
    ] as const)(
        '%s is RESOURCE_NOT_FOUND for an unknown id',
        async (method, group, query) => {
            const { tx, models } = setup();
            tx[group][query].mockResolvedValue(null);
            expect(await errorCode(models[method]('x'))).toBe(
                ErrorCode.RESOURCE_NOT_FOUND,
            );
        },
    );

    it('getCategory, getOption and getRule are RESOURCE_NOT_FOUND for an unknown id', async () => {
        const { tx, options } = setup();
        tx.options.findCategory.mockResolvedValue(null);
        tx.options.findOption.mockResolvedValue(null);
        tx.rules.findRule.mockResolvedValue(null);
        for (const call of [
            () => options.getCategory('x'),
            () => options.getOption('x'),
            () => options.getRule('x'),
        ])
            expect(await errorCode(call)).toBe(ErrorCode.RESOURCE_NOT_FOUND);
    });

    it('lists categories and options in sort order', async () => {
        const { tx, options } = setup();
        tx.options.findManyCategories.mockResolvedValue(ranked(1));
        tx.options.findManyOptions.mockResolvedValue([]);
        await expect(
            options.listCategories({ limit: 5 }),
        ).resolves.toMatchObject({ nextCursor: null });
        await options.listOptions({ limit: 5, categoryCode: 'paint' });
        expect(tx.options.findManyOptions).toHaveBeenCalledWith(
            expect.objectContaining({
                where: { AND: [{ category: { code: 'paint' } }, {}] },
            }),
        );
    });
});
