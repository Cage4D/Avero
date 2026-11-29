import { ErrorCode } from '../../../common/enums/error-codes.js';
import { UNIQUE_VIOLATION } from '../../../common/enums/prisma.js';
import { AppException } from '../../../common/errors/app.exception.js';
import type { CatalogueAdminRepo } from '../../../common/repos/catalogue-admin.repo.js';
import {
    errorCode,
    fakeTx,
    prismaError,
    USER,
} from './catalogue-admin.fixture.js';
import { CODE_TAKEN } from './catalogue-errors.js';
import type { CatalogueInvariantService } from './catalogue-invariant.service.js';
import type { CatalogueWarningsService } from './catalogue-warnings.service.js';
import { CatalogueWriteService } from './catalogue-write.service.js';

const WARNING = {
    code: 'OPTION_NOT_IN_LIVE_ASSET',
    optionCode: 'x',
    modelCode: 'gt',
    assetVersion: '1',
};

const setup = () => {
    const { tx, queries } = fakeTx();
    const order: string[] = [];
    tx.guards.lock.mockImplementation(() => order.push('lock'));
    const repo = {
        transaction: jest.fn((fn: (q: typeof queries) => Promise<unknown>) =>
            fn(queries),
        ),
    };
    const invariants = { assert: jest.fn(() => order.push('invariant')) };
    const warnings = { forModels: jest.fn().mockResolvedValue([]) };
    const service = new CatalogueWriteService(
        repo as unknown as CatalogueAdminRepo,
        invariants as unknown as CatalogueInvariantService,
        warnings as unknown as CatalogueWarningsService,
    );
    return { service, tx, invariants, warnings, order };
};

describe('CatalogueWriteService (S-05 steps 2–6)', () => {
    it('locks, runs the step, checks INV-02, then records a revision for a bumping change', async () => {
        const { service, tx, order } = setup();
        const result = await service.write({
            resource: 'trims',
            op: 'updated',
            user: USER,
            run: () => {
                order.push('run');
                return Promise.resolve({
                    item: { code: 'gt-launch' },
                    label: 'gt-launch',
                    changes: [{ field: 'basePrice', from: 1, to: 2 }],
                });
            },
        });
        expect(order).toEqual(['lock', 'run', 'invariant']);
        expect(tx.guards.recordRevision).toHaveBeenCalledWith(
            'trims updated gt-launch: basePrice 1 → 2',
            'admin1',
        );
        expect(result).toEqual({
            item: { code: 'gt-launch' },
            rulesVersion: 4,
            warnings: [],
        });
    });

    it('reports the current version without a revision for a non-bumping change', async () => {
        const { service, tx } = setup();
        const result = await service.write({
            resource: 'trims',
            op: 'updated',
            user: USER,
            run: () =>
                Promise.resolve({
                    item: 1,
                    label: 't',
                    changes: [{ field: 'name', from: 'a', to: 'b' }],
                }),
        });
        expect(tx.guards.recordRevision).not.toHaveBeenCalled();
        expect(result.rulesVersion).toBe(3);
    });

    it('reports version 0 before any revision exists', async () => {
        const { service, tx } = setup();
        tx.guards.currentVersion.mockResolvedValue(null);
        const result = await service.write({
            resource: 'models',
            op: 'created',
            user: USER,
            run: () => Promise.resolve({ item: 1, label: 'm' }),
        });
        expect(result.rulesVersion).toBe(0);
    });

    it('does not record a revision when INV-02 fails (the transaction rolls back)', async () => {
        const { service, tx, invariants } = setup();
        invariants.assert.mockImplementation(() => {
            throw new AppException(ErrorCode.CATALOGUE_INVARIANT, 'x');
        });
        const code = await errorCode(
            service.write({
                resource: 'rules',
                op: 'created',
                user: USER,
                run: () => Promise.resolve({ item: 1, label: 'r' }),
            }),
        );
        expect(code).toBe(ErrorCode.CATALOGUE_INVARIANT);
        expect(tx.guards.recordRevision).not.toHaveBeenCalled();
    });

    it('maps repository failures with the caller’s codes', async () => {
        const { service } = setup();
        const code = await errorCode(
            service.write({
                resource: 'models',
                op: 'created',
                user: USER,
                codes: CODE_TAKEN,
                run: () => Promise.reject(prismaError(UNIQUE_VIOLATION)),
            }),
        );
        expect(code).toBe(ErrorCode.CODE_TAKEN);
    });

    it('computes F-15 warnings after commit for the models the step names', async () => {
        const { service, warnings } = setup();
        warnings.forModels.mockResolvedValue([WARNING]);
        const result = await service.write({
            resource: 'trimOptions',
            op: 'created',
            user: USER,
            run: () =>
                Promise.resolve({
                    item: 1,
                    label: 't/o',
                    warnModelIds: ['m1'],
                }),
        });
        expect(warnings.forModels).toHaveBeenCalledWith(['m1']);
        expect(result.warnings).toEqual([WARNING]);
    });
});
