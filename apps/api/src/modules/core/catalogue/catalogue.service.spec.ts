import { HttpStatus } from '@nestjs/common';
import { ModelStatus } from '../../../../generated/prisma/enums.js';
import type { CatalogueRepo } from '../../../common/repos/catalogue.repo.js';
import type { EtagContext } from '../../../common/cache/etag-context.js';
import { catalogueEtag, configuratorEtag } from '../../../lib/etag.js';
import type { CatalogueSnapshot } from '../../../lib/configurator-snapshot.types.js';
import type { ConfiguratorSnapshotService } from './configurator-snapshot.service.js';
import { AppException } from '../../../common/errors/app.exception.js';
import { ErrorCode } from '../../../common/enums/error-codes.js';
import { Currency } from '../../../common/enums/catalogue.js';
import { CatalogueService } from './catalogue.service.js';

const specs = {
    powerKw: 485,
    torqueNm: 800,
    zeroTo100S: 3.4,
    topSpeedKmh: 315,
    weightKg: 1790,
    extras: {},
};

const trim = {
    code: 'gt-launch-edition',
    name: 'Launch Edition',
    basePrice: 18950000,
    specs,
};

const modelUpdatedAt = new Date('2026-11-28T10:00:00.000Z');
const trimUpdatedAt = new Date('2026-11-28T11:00:00.000Z');

const stampsFor = (rulesVersion: number | null) => ({
    rulesVersion,
    modelUpdatedAt,
    trimUpdatedAt,
});

const setup = (row: unknown, rulesVersion: number | null = 3) => {
    const readModelDetail = jest
        .fn()
        .mockResolvedValue({ model: row, stamps: stampsFor(rulesVersion) });
    const readLineup = jest.fn().mockResolvedValue({
        models: row,
        stamps: stampsFor(rulesVersion),
    });
    const repo = { readModelDetail, readLineup } as unknown as CatalogueRepo;
    const set = jest.fn();
    const etag = { set } as unknown as EtagContext;
    const load = jest.fn();
    const snapshots = { load } as unknown as ConfiguratorSnapshotService;
    return {
        service: new CatalogueService(repo, etag, snapshots),
        load,
        readModelDetail,
        readLineup,
        set,
    };
};

describe('CatalogueService.findLineup', () => {
    const lineup = [
        {
            code: 'gt',
            name: 'AVERO GT',
            tagline: 'Grand touring, redrawn.',
            status: ModelStatus.live,
            sortOrder: 0,
        },
        {
            code: 'rs',
            name: 'AVERO RS',
            tagline: null,
            status: ModelStatus.teaser,
            sortOrder: 1,
        },
    ];

    it('lists every model, teasers included, in lineup order', async () => {
        const { service, readLineup, set } = setup(lineup);

        await expect(service.findLineup()).resolves.toEqual({ items: lineup });
        expect(readLineup).toHaveBeenCalledWith(
            expect.objectContaining({
                orderBy: [{ sortOrder: 'asc' }, { code: 'asc' }],
            }),
        );
        expect(set).toHaveBeenCalledWith(
            catalogueEtag({ rulesVersion: 3, modelUpdatedAt, trimUpdatedAt }),
        );
    });

    it('tags an empty lineup with rules version 0', async () => {
        const { service, set } = setup([], null);

        await expect(service.findLineup()).resolves.toEqual({ items: [] });
        expect(set).toHaveBeenCalledWith(
            catalogueEtag({ rulesVersion: 0, modelUpdatedAt, trimUpdatedAt }),
        );
    });
});

describe('CatalogueService.findModel', () => {
    it('returns a live model with priced trims and parsed specs', async () => {
        const { service, readModelDetail, set } = setup({
            code: 'gt',
            name: 'AVERO GT',
            tagline: 'Grand touring, redrawn.',
            status: ModelStatus.live,
            trims: [trim],
        });

        await expect(service.findModel('gt')).resolves.toEqual({
            code: 'gt',
            name: 'AVERO GT',
            tagline: 'Grand touring, redrawn.',
            status: ModelStatus.live,
            trims: [{ ...trim, currency: Currency.EUR }],
        });
        expect(readModelDetail).toHaveBeenCalledWith(
            expect.objectContaining({ where: { code: 'gt' } }),
        );
        expect(set).toHaveBeenCalledWith(
            catalogueEtag({ rulesVersion: 3, modelUpdatedAt, trimUpdatedAt }),
        );
    });

    it('tags with rules version 0 before any revision exists', async () => {
        const { service, set } = setup(
            {
                code: 'gt',
                name: 'AVERO GT',
                tagline: null,
                status: ModelStatus.live,
                trims: [],
            },
            null,
        );

        await service.findModel('gt');
        expect(set).toHaveBeenCalledWith(
            catalogueEtag({ rulesVersion: 0, modelUpdatedAt, trimUpdatedAt }),
        );
    });

    it('returns no trims for a teaser even when rows exist (BR-05)', async () => {
        const { service } = setup({
            code: 'rs',
            name: 'AVERO RS',
            tagline: null,
            status: ModelStatus.teaser,
            trims: [trim],
        });

        await expect(service.findModel('rs')).resolves.toMatchObject({
            status: ModelStatus.teaser,
            trims: [],
        });
    });

    it('throws MODEL_NOT_FOUND for an unknown code', async () => {
        const { service, set } = setup(null);

        const error = await service.findModel('nope').catch((e: unknown) => e);
        expect(set).not.toHaveBeenCalled();
        expect(error).toBeInstanceOf(AppException);
        expect(error).toMatchObject({ code: ErrorCode.MODEL_NOT_FOUND });
        expect((error as AppException).getStatus()).toBe(HttpStatus.NOT_FOUND);
    });
});

describe('CatalogueService.findConfigurator', () => {
    const option = (
        code: string,
        category: string,
        sortOrder: number,
        prices: Record<string, number>,
        isDefault = false,
    ) => ({
        code,
        category,
        name: code,
        description: null,
        swatchHex: null,
        thumbnailUrl: null,
        isDefault,
        sortOrder,
        prices,
    });

    const snapshot: CatalogueSnapshot = {
        model: 'gt',
        rulesVersion: 3,
        trims: [
            { code: 'gt-launch', name: 'Launch', basePrice: 100 },
            { code: 'gt-sport', name: 'Sport', basePrice: 200 },
        ],
        categories: [
            {
                code: 'paint',
                name: 'Paint',
                selection: 'single',
                required: true,
                sortOrder: 0,
            },
            {
                code: 'packs',
                name: 'Packs',
                selection: 'multi',
                required: false,
                sortOrder: 1,
            },
            {
                code: 'brakes',
                name: 'Brakes',
                selection: 'single',
                required: false,
                sortOrder: 2,
            },
        ],
        options: [
            option('paint-black', 'paint', 0, { 'gt-launch': 0 }),
            option(
                'paint-red',
                'paint',
                1,
                { 'gt-launch': 50, 'gt-sport': 0 },
                true,
            ),
            option('pkg-performance', 'packs', 0, { 'gt-sport': 900 }, true),
            option('brakes-ceramic', 'brakes', 0, { 'gt-sport': 400 }),
        ],
        rules: [
            {
                type: 'includes',
                option: 'pkg-performance',
                target: 'brakes-ceramic',
                trim: null,
                message: 'Included with the Performance Package.',
            },
        ],
    };

    it('returns each trim with its S-01 defaults, included options left out', async () => {
        const { service, load } = setup(null);
        load.mockResolvedValue(snapshot);

        const result = await service.findConfigurator('gt');

        expect(load).toHaveBeenCalledWith('gt');
        expect(result.trims).toEqual([
            {
                code: 'gt-launch',
                name: 'Launch',
                basePrice: 100,
                defaults: ['paint-red'],
            },
            {
                code: 'gt-sport',
                name: 'Sport',
                basePrice: 200,
                defaults: ['paint-red', 'pkg-performance'],
            },
        ]);
    });

    it('nests options under categories with per-trim prices only where offered', async () => {
        const { service, load } = setup(null);
        load.mockResolvedValue(snapshot);

        const result = await service.findConfigurator('gt');

        expect(result).toMatchObject({
            model: 'gt',
            rulesVersion: 3,
            currency: Currency.EUR,
        });
        expect(
            result.categories.map((c) => [
                c.code,
                c.options.map((o) => o.code),
            ]),
        ).toEqual([
            ['paint', ['paint-black', 'paint-red']],
            ['packs', ['pkg-performance']],
            ['brakes', ['brakes-ceramic']],
        ]);
        expect(result.categories[0]).toEqual({
            code: 'paint',
            name: 'Paint',
            selection: 'single',
            required: true,
            options: [
                {
                    code: 'paint-black',
                    name: 'paint-black',
                    description: null,
                    swatchHex: null,
                    thumbnailUrl: null,
                    prices: { 'gt-launch': 0 },
                },
                expect.objectContaining({
                    code: 'paint-red',
                    prices: { 'gt-launch': 50, 'gt-sport': 0 },
                }),
            ],
        });
        expect(result.rules).toEqual(snapshot.rules);
    });

    it('tags the response with a digest of the payload', async () => {
        const { service, load, set } = setup(null);
        load.mockResolvedValue(snapshot);

        const result = await service.findConfigurator('gt');
        expect(set).toHaveBeenCalledWith(configuratorEtag(result));
    });

    it('lets S-03 errors through and sets no ETag', async () => {
        const { service, load, set } = setup(null);
        const teaser = new AppException(
            ErrorCode.MODEL_NOT_CONFIGURABLE,
            'teaser',
        );
        load.mockRejectedValue(teaser);

        await expect(service.findConfigurator('rs')).rejects.toBe(teaser);
        expect(set).not.toHaveBeenCalled();
    });
});
