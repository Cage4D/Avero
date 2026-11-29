import { ErrorCode } from '../../../common/enums/error-codes.js';
import type { AssetRepo } from '../../../common/repos/asset.repo.js';
import type { CatalogueAdminRepo } from '../../../common/repos/catalogue-admin.repo.js';
import { errorCode, fakeTx } from './catalogue-admin.fixture.js';
import { CatalogueInvariantService } from './catalogue-invariant.service.js';
import { CatalogueWarningsService } from './catalogue-warnings.service.js';

const category = (code: string, selection: 'single' | 'multi') => ({
    code,
    name: code,
    selection,
    required: true,
    sortOrder: 1,
});
const offer = (
    trimId: string,
    id: string,
    code: string,
    isDefault: boolean,
) => ({
    trimId,
    price: 0,
    option: {
        id,
        code,
        name: code,
        description: null,
        swatchHex: null,
        thumbnailUrl: null,
        isDefault,
        sortOrder: 0,
        category: category('paint', 'single'),
    },
});
const MODEL = {
    id: 'm1',
    code: 'gt',
    status: 'live',
    trims: [{ id: 't1', code: 'gt-launch', name: 'Launch', basePrice: 1 }],
};

describe('CatalogueInvariantService (INV-02, S-05 step 4)', () => {
    const service = new CatalogueInvariantService();

    it('passes a configurable live catalogue', async () => {
        const { tx, queries } = fakeTx();
        tx.guards.readSnapshotRows.mockResolvedValue({
            models: [MODEL],
            trimOptions: [
                offer('t1', 'o1', 'paint-black', true),
                offer('t1', 'o2', 'paint-red', false),
            ],
            rules: [],
        });
        await expect(service.assert(queries)).resolves.toBeUndefined();
    });

    it('reports each broken trim of a live model as CATALOGUE_INVARIANT', async () => {
        const { tx, queries } = fakeTx();
        tx.guards.readSnapshotRows.mockResolvedValue({
            models: [MODEL],
            trimOptions: [
                offer('t1', 'o1', 'paint-black', false),
                offer('other-trim', 'o9', 'x', true),
            ],
            rules: [
                {
                    type: 'default',
                    optionId: 'o9',
                    targetOptionId: null,
                    trimId: 'other-trim',
                    message: 'm',
                },
            ],
        });
        const promise = service.assert(queries);
        expect(await errorCode(promise)).toBe(ErrorCode.CATALOGUE_INVARIANT);
        await promise.catch((error: { details?: unknown }) =>
            expect(error.details).toEqual({
                issues: [
                    {
                        model: 'gt',
                        kind: 'defaultCount',
                        trim: 'gt-launch',
                        category: 'paint',
                        codes: [],
                    },
                ],
            }),
        );
    });

    it('reads only live models, inside the given transaction', async () => {
        const { tx, queries } = fakeTx();
        await service.assert(queries);
        const [args] = tx.guards.readSnapshotRows.mock.calls[0] as [
            { models: { where: unknown } },
        ];
        expect(args.models.where).toEqual({ status: 'live' });
    });
});

describe('CatalogueWarningsService (F-15)', () => {
    const setup = () => {
        const assets = { findMany: jest.fn() };
        const offered = jest.fn();
        const service = new CatalogueWarningsService(
            {
                rules: { findManyTrimOptions: offered },
            } as unknown as CatalogueAdminRepo,
            assets as unknown as AssetRepo,
        );
        return { service, assets, offered };
    };

    it('skips the reads when no model changed', async () => {
        const { service, assets } = setup();
        await expect(service.forModels([])).resolves.toEqual([]);
        expect(assets.findMany).not.toHaveBeenCalled();
    });

    it('warns on every offered code missing from the live variants, sorted and once', async () => {
        const { service, assets, offered } = setup();
        assets.findMany.mockResolvedValue([
            {
                modelId: 'm1',
                version: '2027.01.3',
                variants: ['paint-black'],
                model: { code: 'gt' },
            },
        ]);
        offered.mockResolvedValue([
            { option: { code: 'paint-red' }, trim: { modelId: 'm1' } },
            { option: { code: 'paint-black' }, trim: { modelId: 'm1' } },
            { option: { code: 'paint-red' }, trim: { modelId: 'm1' } },
            { option: { code: 'paint-blue' }, trim: { modelId: 'm1' } },
            { option: { code: 'elsewhere' }, trim: { modelId: 'm2' } },
        ]);
        await expect(service.forModels(['m1', 'm1'])).resolves.toEqual([
            {
                code: 'OPTION_NOT_IN_LIVE_ASSET',
                optionCode: 'paint-blue',
                modelCode: 'gt',
                assetVersion: '2027.01.3',
            },
            {
                code: 'OPTION_NOT_IN_LIVE_ASSET',
                optionCode: 'paint-red',
                modelCode: 'gt',
                assetVersion: '2027.01.3',
            },
        ]);
        expect(assets.findMany).toHaveBeenCalledWith(
            expect.objectContaining({
                where: { modelId: { in: ['m1'] }, isLive: true },
            }),
        );
    });

    it('warns about nothing when the model has no live asset', async () => {
        const { service, assets, offered } = setup();
        assets.findMany.mockResolvedValue([]);
        offered.mockResolvedValue([
            { option: { code: 'x' }, trim: { modelId: 'm1' } },
        ]);
        await expect(service.forModels(['m1'])).resolves.toEqual([]);
    });
});
