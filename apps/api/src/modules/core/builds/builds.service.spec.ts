import { HttpStatus } from '@nestjs/common';
import { Prisma } from '../../../../generated/prisma/client.js';
import type { BuildRepo } from '../../../common/repos/build.repo.js';
import { AppException } from '../../../common/errors/app.exception.js';
import { RepoError } from '../../../common/errors/repo.error.js';
import { ErrorCode } from '../../../common/enums/error-codes.js';
import { Currency } from '../../../common/enums/catalogue.js';
import {
    RECORD_NOT_FOUND,
    UNIQUE_VIOLATION,
} from '../../../common/enums/prisma.js';
import { AVERO_CODE_MAX_ATTEMPTS } from '../../../common/enums/builds.js';
import type { RandomSource } from '../../../lib/avero-code.js';
import type { CatalogueSnapshot } from '../../../lib/configurator-snapshot.types.js';
import type { ConfiguratorSnapshotService } from '../catalogue/configurator-snapshot.service.js';
import { BuildsService } from './builds.service.js';
import type { BuildRow } from './dto/index.js';

const TRIM = 'gt-launch';

const snapshot: CatalogueSnapshot = {
    model: 'gt',
    rulesVersion: 3,
    trims: [{ code: TRIM, name: 'Launch', basePrice: 100_000 }],
    categories: [
        {
            code: 'paint',
            name: 'Paint',
            selection: 'single',
            required: true,
            sortOrder: 0,
        },
    ],
    options: [
        {
            code: 'paint-black',
            category: 'paint',
            name: 'Black',
            description: null,
            swatchHex: null,
            thumbnailUrl: null,
            isDefault: false,
            sortOrder: 0,
            prices: { [TRIM]: 5_000 },
        },
    ],
    rules: [],
};

const row = (code: string): BuildRow => ({
    code,
    trimCode: TRIM,
    selectedOptionCodes: ['paint-black'],
    includedOptionCodes: [],
    basePrice: 100_000,
    optionsPrice: 5_000,
    totalPrice: 105_000,
    currency: Currency.EUR,
    rulesVersion: 3,
    createdAt: new Date('2026-11-29T10:00:00.000Z'),
    trim: { model: { code: 'gt' } },
});

const prismaError = (code: string) =>
    new RepoError(
        'Failed to save the build',
        HttpStatus.INTERNAL_SERVER_ERROR,
        new Prisma.PrismaClientKnownRequestError('boom', {
            code,
            clientVersion: 'test',
        }),
    );

/** Forced collision: every draw yields the same code (Q-RL-06). */
const sameBytes: RandomSource = (size) => new Uint8Array(size).fill(10);

const setup = (random: RandomSource = sameBytes) => {
    const snapshots = {
        loadByTrim: jest.fn().mockResolvedValue(snapshot),
        assertOffered: jest.fn(),
    };
    const builds = {
        create: jest.fn(),
        findUnique: jest.fn(),
        currentRulesVersion: jest.fn(),
    };
    const service = new BuildsService(
        snapshots as unknown as ConfiguratorSnapshotService,
        builds as unknown as BuildRepo,
        random,
    );
    return { service, snapshots, builds };
};

const failure = (promise: Promise<unknown>) =>
    promise.then(
        () => undefined,
        (e: unknown) => e,
    );

const body = { trim: TRIM, selected: ['paint-black'] };

describe('BuildsService.save (S-07)', () => {
    it('inserts the engine result and answers with the stored row', async () => {
        const { service, builds } = setup();
        builds.create.mockImplementation(
            ({ data }: { data: { code: string } }) =>
                Promise.resolve(row(data.code)),
        );

        const saved = await service.save(body);

        expect(builds.create).toHaveBeenCalledWith(
            expect.objectContaining({
                data: expect.objectContaining({
                    code: 'AV-CCCCCCCC',
                    trim: { connect: { code: TRIM } },
                    selectedOptionCodes: ['paint-black'],
                    basePrice: 100_000,
                    optionsPrice: 5_000,
                    totalPrice: 105_000,
                    rulesVersion: 3,
                }) as unknown,
            }),
        );
        expect(saved).toMatchObject({
            code: 'AV-CCCCCCCC',
            model: 'gt',
            outdated: false,
            price: { total: 105_000, currency: Currency.EUR },
        });
    });

    it('Q-RE-21: an invalid selection is CONFIGURATION_INVALID with the conflicts, and saves nothing', async () => {
        const { service, builds } = setup();
        const error = await failure(service.save({ trim: TRIM, selected: [] }));

        expect(error).toBeInstanceOf(AppException);
        expect(error).toMatchObject({
            code: ErrorCode.CONFIGURATION_INVALID,
            details: {
                conflicts: [
                    expect.objectContaining({
                        type: 'missing_required',
                        option: 'paint',
                    }),
                ],
            },
        });
        expect(builds.create).not.toHaveBeenCalled();
    });

    it(`Q-RL-06: always colliding stops after ${AVERO_CODE_MAX_ATTEMPTS} inserts with CODE_GENERATION_FAILED`, async () => {
        const { service, builds } = setup();
        builds.create.mockRejectedValue(prismaError(UNIQUE_VIOLATION));

        const error = await failure(service.save(body));

        expect(error).toMatchObject({
            code: ErrorCode.CODE_GENERATION_FAILED,
        });
        expect(builds.create).toHaveBeenCalledTimes(AVERO_CODE_MAX_ATTEMPTS);
    });

    it('Q-RL-06: two collisions, then the third code is stored', async () => {
        let draw = 0;
        // Draws 1 and 2 repeat a taken code; draw 3 yields a fresh one.
        const random: RandomSource = (size) =>
            new Uint8Array(size).fill(draw++ < 2 ? 10 : 11);
        const { service, builds } = setup(random);
        builds.create
            .mockRejectedValueOnce(prismaError(UNIQUE_VIOLATION))
            .mockRejectedValueOnce(prismaError(UNIQUE_VIOLATION))
            .mockImplementation(({ data }: { data: { code: string } }) =>
                Promise.resolve(row(data.code)),
            );

        const saved = await service.save(body);

        expect(builds.create).toHaveBeenCalledTimes(3);
        expect(saved.code).toBe('AV-DDDDDDDD');
    });

    it('maps a trim deleted before the insert to TRIM_NOT_FOUND, without retrying', async () => {
        const { service, builds } = setup();
        builds.create.mockRejectedValue(prismaError(RECORD_NOT_FOUND));

        await expect(failure(service.save(body))).resolves.toMatchObject({
            code: ErrorCode.TRIM_NOT_FOUND,
        });
        expect(builds.create).toHaveBeenCalledTimes(1);
    });
});

describe('BuildsService.restore (S-07)', () => {
    it.each([
        ['malformed', 'not-a-code'],
        ['a lookalike', 'AV-0000OOOO'],
    ])(
        'Q-ER-07: a %s code is BUILD_NOT_FOUND without a query',
        async (_, code) => {
            const { service, builds } = setup();
            await expect(failure(service.restore(code))).resolves.toMatchObject(
                {
                    code: ErrorCode.BUILD_NOT_FOUND,
                    message: 'Build not found',
                },
            );
            expect(builds.findUnique).not.toHaveBeenCalled();
        },
    );

    it('Q-ER-07: an unknown code is the same BUILD_NOT_FOUND', async () => {
        const { service, builds } = setup();
        builds.findUnique.mockResolvedValue(null);
        builds.currentRulesVersion.mockResolvedValue(3);

        await expect(
            failure(service.restore('AV-22222222')),
        ).resolves.toMatchObject({
            code: ErrorCode.BUILD_NOT_FOUND,
            message: 'Build not found',
        });
    });

    it.each([
        [3, false],
        [4, true],
        [null, true],
    ])(
        'normalises the code; current version %p → outdated %p',
        async (current, outdated) => {
            const { service, builds } = setup();
            builds.findUnique.mockResolvedValue(row('AV-7KQ2M9XD'));
            builds.currentRulesVersion.mockResolvedValue(current);

            const restored = await service.restore(' 7kq2m9xd ');

            expect(builds.findUnique).toHaveBeenCalledWith(
                expect.objectContaining({ where: { code: 'AV-7KQ2M9XD' } }),
            );
            expect(restored).toMatchObject({ code: 'AV-7KQ2M9XD', outdated });
        },
    );
});
