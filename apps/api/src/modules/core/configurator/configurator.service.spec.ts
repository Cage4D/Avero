import { HttpStatus } from '@nestjs/common';
import type { CatalogueRepo } from '../../../common/repos/catalogue.repo.js';
import { AppException } from '../../../common/errors/app.exception.js';
import { ErrorCode } from '../../../common/enums/error-codes.js';
import type { CatalogueSnapshot } from '../../../lib/configurator-snapshot.types.js';
import { ConfiguratorSnapshotService } from '../catalogue/configurator-snapshot.service.js';
import { ConfiguratorService } from './configurator.service.js';

const REQUIRES = 'Carbon wheels need the Performance Package.';

const optionOf = (
    code: string,
    category: string,
    price: number,
    sortOrder: number,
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
    prices: { 'gt-launch': price },
});

const catalogue = (): CatalogueSnapshot => ({
    model: 'gt',
    rulesVersion: 4,
    trims: [{ code: 'gt-launch', name: 'Launch', basePrice: 1_000 }],
    categories: [
        {
            code: 'wheels',
            name: 'Wheels',
            selection: 'single',
            required: true,
            sortOrder: 1,
        },
        {
            code: 'packs',
            name: 'Packs',
            selection: 'multi',
            required: false,
            sortOrder: 2,
        },
    ],
    options: [
        optionOf('alloy', 'wheels', 0, 1, true),
        optionOf('carbon', 'wheels', 500, 2),
        optionOf('performance', 'packs', 300, 1),
    ],
    rules: [
        {
            type: 'requires',
            option: 'carbon',
            target: 'performance',
            trim: null,
            message: REQUIRES,
        },
    ],
});

const setup = (snapshot: CatalogueSnapshot | Error = catalogue()) => {
    const snapshots = new ConfiguratorSnapshotService(
        {} as unknown as CatalogueRepo,
    );
    const loadByTrim = jest.spyOn(snapshots, 'loadByTrim');
    if (snapshot instanceof Error) loadByTrim.mockRejectedValue(snapshot);
    else loadByTrim.mockResolvedValue(snapshot);
    return { service: new ConfiguratorService(snapshots), loadByTrim };
};

const errorOf = (promise: Promise<unknown>) =>
    promise.then(
        () => undefined,
        (e: unknown) => e as AppException,
    );

describe('ConfiguratorService.validate', () => {
    it('returns a valid result for a valid selection', async () => {
        const { service, loadByTrim } = setup();
        const result = await service.validate({
            trim: 'gt-launch',
            selected: ['carbon', 'performance'],
        });
        expect(loadByTrim).toHaveBeenCalledWith('gt-launch');
        expect(result).toMatchObject({
            valid: true,
            conflicts: [],
            rulesVersion: 4,
        });
    });

    it('returns conflicts, not an error, for an invalid selection', async () => {
        const result = await setup().service.validate({
            trim: 'gt-launch',
            selected: ['carbon'],
        });
        expect(result.valid).toBe(false);
        expect(result.conflicts).toEqual([
            expect.objectContaining({
                type: 'requires',
                option: 'carbon',
                needs: 'performance',
                message: REQUIRES,
                fix: { add: ['performance'], remove: [] },
            }),
        ]);
    });

    it('rejects codes the trim does not offer, in request order (422)', async () => {
        const error = await errorOf(
            setup().service.validate({
                trim: 'gt-launch',
                selected: ['nope', 'carbon', 'ghost'],
            }),
        );
        expect(error).toBeInstanceOf(AppException);
        expect(error?.code).toBe(ErrorCode.OPTION_NOT_AVAILABLE);
        expect(error?.getStatus()).toBe(HttpStatus.UNPROCESSABLE_ENTITY);
        expect(error?.details).toEqual({ codes: ['nope', 'ghost'] });
    });

    it('passes snapshot errors through', async () => {
        const notFound = new AppException(ErrorCode.TRIM_NOT_FOUND, 'x');
        await expect(
            setup(notFound).service.validate({ trim: 'zz', selected: [] }),
        ).rejects.toBe(notFound);
    });

    it('throws TRIM_NOT_FOUND if the snapshot lacks the trim', async () => {
        const error = await errorOf(
            setup({ ...catalogue(), trims: [] }).service.validate({
                trim: 'gt-launch',
                selected: [],
            }),
        );
        expect(error?.code).toBe(ErrorCode.TRIM_NOT_FOUND);
        expect(error?.getStatus()).toBe(HttpStatus.NOT_FOUND);
    });
});
