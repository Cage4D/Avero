import { HttpStatus } from '@nestjs/common';
import { Prisma } from '../../../../generated/prisma/client.js';
import { RepoError } from '../../../common/errors/repo.error.js';
import type { CatalogueAdminQueries } from '../../../common/repos/catalogue-admin.repo.js';
import type {
    CatalogueWrite,
    CatalogueWriteService,
    WriteOutcome,
} from './catalogue-write.service.js';

/** Test double for one catalogue transaction: every query is a jest mock. */
export const fakeTx = () => {
    const tx = {
        models: {
            findManyModels: jest.fn(),
            findModel: jest.fn(),
            createModel: jest.fn(),
            updateModel: jest.fn(),
            deleteModel: jest.fn(),
            findManyTrims: jest.fn(),
            findTrim: jest.fn(),
            createTrim: jest.fn(),
            updateTrim: jest.fn(),
            deleteTrim: jest.fn(),
        },
        options: {
            findManyCategories: jest.fn(),
            findCategory: jest.fn(),
            createCategory: jest.fn(),
            updateCategory: jest.fn(),
            deleteCategory: jest.fn(),
            findManyOptions: jest.fn(),
            findOption: jest.fn(),
            createOption: jest.fn(),
            updateOption: jest.fn(),
            deleteOption: jest.fn(),
        },
        rules: {
            findManyTrimOptions: jest.fn().mockResolvedValue([]),
            findTrimOption: jest.fn(),
            createTrimOption: jest.fn(),
            updateTrimOption: jest.fn(),
            deleteTrimOption: jest.fn(),
            findManyRules: jest.fn().mockResolvedValue([]),
            findRule: jest.fn(),
            createRule: jest.fn(),
            updateRule: jest.fn(),
            deleteRule: jest.fn(),
            deleteRulesOfTrim: jest.fn(),
        },
        guards: {
            lock: jest.fn().mockResolvedValue(undefined),
            currentVersion: jest.fn().mockResolvedValue(3),
            recordRevision: jest.fn().mockResolvedValue(4),
            optionCodeUse: jest
                .fn()
                .mockResolvedValue({ builds: false, assets: false }),
            trimHasBuilds: jest.fn().mockResolvedValue(false),
            readSnapshotRows: jest
                .fn()
                .mockResolvedValue({ models: [], trimOptions: [], rules: [] }),
        },
    };
    return { tx, queries: tx as unknown as CatalogueAdminQueries };
};

export type FakeTx = ReturnType<typeof fakeTx>['tx'];

/** A write pipeline that just runs the step against `tx`, so resource services can be tested alone. */
export const passThroughWrites = (queries: CatalogueAdminQueries) => {
    const write = jest.fn(async (w: CatalogueWrite<unknown>) => {
        const outcome: WriteOutcome<unknown> = await w.run(queries);
        return { ...outcome, rulesVersion: 4, warnings: [] };
    });
    return { write, service: { write } as unknown as CatalogueWriteService };
};

export const USER = { id: 'admin1', role: 'admin', sessionId: 's1' } as const;

export const prismaError = (code: string) =>
    new RepoError(
        'Failed',
        HttpStatus.INTERNAL_SERVER_ERROR,
        new Prisma.PrismaClientKnownRequestError('x', {
            code,
            clientVersion: 'test',
        }),
    );

/**
 * The `code` of the AppException a call failed with, whether it threw before
 * returning a promise (DTO-level guards) or rejected later.
 */
export const errorCode = async (
    call: Promise<unknown> | (() => Promise<unknown>),
): Promise<unknown> => {
    try {
        await (typeof call === 'function' ? call() : call);
        return 'resolved';
    } catch (error) {
        return (error as { code?: unknown }).code;
    }
};

/** The outcome the step handed the pipeline (first call). */
export const outcomeOf = async (
    write: jest.Mock,
): Promise<WriteOutcome<unknown>> =>
    (write.mock.results[0] as { value: Promise<WriteOutcome<unknown>> }).value;
