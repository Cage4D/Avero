import type { Type } from '@nestjs/common';
import { CATALOGUE_VERSION_BUMPS } from '../../../common/enums/catalogue-admin.js';
import type { AssetRepo } from '../../../common/repos/asset.repo.js';
import type { CatalogueAdminRepo } from '../../../common/repos/catalogue-admin.repo.js';
import { bumpsVersion } from '../../../lib/catalogue-guards/index.js';
import {
    fakeTx,
    outcomeOf,
    passThroughWrites,
    USER,
} from './catalogue-admin.fixture.js';
import { CategoriesAdminService } from './categories-admin.service.js';
import { CatalogueWarningsService } from './catalogue-warnings.service.js';
import {
    UpdateCategoryDto,
    UpdateModelDto,
    UpdateOptionDto,
    UpdateTrimDto,
} from './dto/index.js';

/** Where @nestjs/swagger keeps a DTO's documented property names (`:name`). */
const SWAGGER_PROPERTIES = 'swagger/apiModelPropertiesArray';
const fieldsOf = (dto: Type): string[] =>
    (
        (Reflect.getMetadata(SWAGGER_PROPERTIES, dto.prototype as object) ??
            []) as string[]
    ).map((name) => name.replace(/^:/, ''));

describe('CATALOGUE_VERSION_BUMPS is the one source (E-27–E-30)', () => {
    it.each([
        ['models', UpdateModelDto],
        ['trims', UpdateTrimDto],
        ['categories', UpdateCategoryDto],
        ['options', UpdateOptionDto],
    ] as const)(
        'every %s update field either bumps or is listed quiet, never both',
        (resource, dto) => {
            const { fields, quiet } = CATALOGUE_VERSION_BUMPS[resource];
            const bumping = fields === 'all' ? [] : fields;
            expect(bumping.filter((f) => quiet.includes(f))).toEqual([]);
            expect([...bumping, ...quiet].sort()).toEqual(fieldsOf(dto).sort());
        },
    );

    it('rendersIn3d is quiet: it changes what E-34 expects, not the rules', () => {
        expect(
            bumpsVersion('categories', 'updated', [
                { field: 'rendersIn3d', from: false, to: true },
            ]),
        ).toBe(false);
    });
});

describe('CategoriesAdminService rendersIn3d (E-29, F-15)', () => {
    const before = (rendersIn3d: boolean) => ({
        id: 'c1',
        code: 'package',
        rendersIn3d,
        _count: { options: 2 },
    });
    const setup = (from: boolean, to: boolean) => {
        const { tx, queries } = fakeTx();
        const writes = passThroughWrites(queries);
        tx.options.findCategory.mockResolvedValue(before(from));
        tx.options.updateCategory.mockResolvedValue({
            code: 'package',
            rendersIn3d: to,
        });
        tx.rules.findManyTrimOptions.mockResolvedValue([
            { trim: { modelId: 'm1' } },
            { trim: { modelId: 'm2' } },
        ]);
        return {
            tx,
            writes,
            service: new CategoriesAdminService(writes.service),
        };
    };

    it('turning it on warns for the models that sell the category’s options', async () => {
        const { tx, writes, service } = setup(false, true);
        await service.update('c1', { rendersIn3d: true }, USER);
        const outcome = await outcomeOf(writes.write);
        expect(outcome.warnModelIds).toEqual(['m1', 'm2']);
        expect(outcome.changes).toEqual([
            { field: 'rendersIn3d', from: false, to: true },
        ]);
        const [args] = tx.rules.findManyTrimOptions.mock.calls[0] as [
            { where: unknown },
        ];
        expect(args.where).toEqual({ option: { categoryId: 'c1' } });
    });

    it.each([
        [true, false],
        [true, true],
    ])('from %s to %s warns about nothing', async (from, to) => {
        const { tx, writes, service } = setup(from, to);
        await service.update('c1', { rendersIn3d: to }, USER);
        expect((await outcomeOf(writes.write)).warnModelIds).toEqual([]);
        expect(tx.rules.findManyTrimOptions).not.toHaveBeenCalled();
    });
});

describe('CatalogueWarningsService only checks codes E-34 expects', () => {
    it('reads offers in rendersIn3d categories only', async () => {
        const offered = jest.fn().mockResolvedValue([]);
        const service = new CatalogueWarningsService(
            {
                rules: { findManyTrimOptions: offered },
            } as unknown as CatalogueAdminRepo,
            {
                findMany: jest.fn().mockResolvedValue([]),
            } as unknown as AssetRepo,
        );
        await service.forModels(['m1']);
        const [args] = offered.mock.calls[0] as [{ where: unknown }];
        expect(args.where).toEqual({
            trim: { modelId: { in: ['m1'] } },
            option: { category: { rendersIn3d: true } },
        });
    });
});
