import { HttpStatus } from '@nestjs/common';
import { ModelStatus } from '../../../../generated/prisma/enums.js';
import type { CatalogueRepo } from '../../../common/repos/catalogue.repo.js';
import { AppException } from '../../../common/errors/app.exception.js';
import { ErrorCode } from '../../../common/enums/error-codes.js';
import { NO_RULES_VERSION } from '../../../common/enums/catalogue.js';
import { testSnapshot } from '../../../lib/rules-engine/snapshot.fixture.js';
import { ConfiguratorSnapshotService } from './configurator-snapshot.service.js';

const setup = (model: unknown, rulesVersion: number | null = 3) => {
    const readConfiguratorSnapshot = jest.fn().mockResolvedValue({
        model,
        trimOptions: [],
        rules: [],
        rulesVersion,
    });
    const repo = { readConfiguratorSnapshot } as unknown as CatalogueRepo;
    return {
        service: new ConfiguratorSnapshotService(repo),
        readConfiguratorSnapshot,
    };
};

const live = {
    code: 'gt',
    status: ModelStatus.live,
    trims: [{ id: 't1', code: 'gt-launch', name: 'Launch', basePrice: 100 }],
};

const errorOf = (promise: Promise<unknown>) =>
    promise.then(
        () => undefined,
        (e: unknown) => e as AppException,
    );

describe('ConfiguratorSnapshotService.load', () => {
    it('reads everything for the model in one repo call', async () => {
        const { service, readConfiguratorSnapshot } = setup(live);

        await expect(service.load('gt')).resolves.toMatchObject({
            model: 'gt',
            rulesVersion: 3,
            trims: [{ code: 'gt-launch', name: 'Launch', basePrice: 100 }],
        });
        expect(readConfiguratorSnapshot).toHaveBeenCalledTimes(1);
        expect(readConfiguratorSnapshot).toHaveBeenCalledWith(
            expect.objectContaining({
                model: expect.objectContaining({
                    where: { code: 'gt' },
                }) as object,
                trimOptions: expect.objectContaining({
                    where: { trim: { model: { code: 'gt' } } },
                }) as object,
                rules: expect.objectContaining({
                    where: {
                        OR: [
                            { trimId: null },
                            { trim: { model: { code: 'gt' } } },
                        ],
                    },
                }) as object,
            }),
        );
    });

    it('reports rules version 0 before any revision exists', async () => {
        const { service } = setup(live, null);
        await expect(service.load('gt')).resolves.toMatchObject({
            rulesVersion: NO_RULES_VERSION,
        });
    });

    it('throws MODEL_NOT_FOUND (404) for an unknown code', async () => {
        const error = await errorOf(setup(null).service.load('nope'));
        expect(error).toBeInstanceOf(AppException);
        expect(error?.code).toBe(ErrorCode.MODEL_NOT_FOUND);
        expect(error?.getStatus()).toBe(HttpStatus.NOT_FOUND);
    });

    it('throws MODEL_NOT_CONFIGURABLE (409) for a teaser (A-02)', async () => {
        const teaser = { code: 'rs', status: ModelStatus.teaser, trims: [] };
        const error = await errorOf(setup(teaser).service.load('rs'));
        expect(error).toBeInstanceOf(AppException);
        expect(error?.code).toBe(ErrorCode.MODEL_NOT_CONFIGURABLE);
        expect(error?.getStatus()).toBe(HttpStatus.CONFLICT);
    });
});

describe('ConfiguratorSnapshotService.loadByTrim', () => {
    it('reads the model that owns the trim', async () => {
        const { service, readConfiguratorSnapshot } = setup(live);
        const byTrim = { trims: { some: { code: 'gt-launch' } } };

        await expect(service.loadByTrim('gt-launch')).resolves.toMatchObject({
            model: 'gt',
        });
        expect(readConfiguratorSnapshot).toHaveBeenCalledWith(
            expect.objectContaining({
                model: expect.objectContaining({ where: byTrim }) as object,
                trimOptions: expect.objectContaining({
                    where: { trim: { model: byTrim } },
                }) as object,
            }),
        );
    });

    it('throws TRIM_NOT_FOUND (404) for an unknown trim', async () => {
        const error = await errorOf(setup(null).service.loadByTrim('nope'));
        expect(error).toBeInstanceOf(AppException);
        expect(error?.code).toBe(ErrorCode.TRIM_NOT_FOUND);
        expect(error?.getStatus()).toBe(HttpStatus.NOT_FOUND);
    });

    it('throws MODEL_NOT_CONFIGURABLE (409) for a trim under a teaser', async () => {
        const teaser = { code: 'rs', status: ModelStatus.teaser, trims: [] };
        const error = await errorOf(setup(teaser).service.loadByTrim('rs-1'));
        expect(error?.code).toBe(ErrorCode.MODEL_NOT_CONFIGURABLE);
    });
});

describe('ConfiguratorSnapshotService.assertOffered', () => {
    const { service } = setup(live);
    const snapshot = testSnapshot();

    it('accepts offered codes and an empty selection', () => {
        expect(() =>
            service.assertOffered(snapshot, ['a2', 'm1']),
        ).not.toThrow();
        expect(() => service.assertOffered(snapshot, [])).not.toThrow();
    });

    it('lists the codes that are not offered, in request order (422)', () => {
        let error: unknown;
        try {
            service.assertOffered(snapshot, ['zz', 'a1', 'yy']);
        } catch (e) {
            error = e;
        }
        expect(error).toBeInstanceOf(AppException);
        expect(error).toMatchObject({
            code: ErrorCode.OPTION_NOT_AVAILABLE,
            details: { codes: ['zz', 'yy'] },
        });
        expect((error as AppException).getStatus()).toBe(
            HttpStatus.UNPROCESSABLE_ENTITY,
        );
    });
});
