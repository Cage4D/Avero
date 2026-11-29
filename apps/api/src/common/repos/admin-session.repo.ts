import { HttpStatus, Injectable } from '@nestjs/common';
import { Prisma } from '../../../generated/prisma/client.js';
import { RepoError } from '../errors/repo.error.js';
import { PrismaService } from '../database/prisma.service.js';
import { SESSION_TX_TIMEOUT_MS } from '../enums/auth.js';

const fail = (message: string, error: unknown): never => {
    throw new RepoError(message, HttpStatus.INTERNAL_SERVER_ERROR, error);
};

/** Thin AdminSession queries over any client, so they also run inside a transaction. */
export class AdminSessionQueries {
    constructor(protected readonly db: Prisma.TransactionClient) {}

    async create<T extends Prisma.AdminSessionCreateArgs>(
        params: Prisma.SelectSubset<T, Prisma.AdminSessionCreateArgs>,
    ) {
        try {
            return await this.db.adminSession.create(params);
        } catch (error) {
            return fail('Failed to create admin session', error);
        }
    }

    async findUnique<T extends Prisma.AdminSessionFindUniqueArgs>(
        params: Prisma.SelectSubset<T, Prisma.AdminSessionFindUniqueArgs>,
    ) {
        try {
            return await this.db.adminSession.findUnique(params);
        } catch (error) {
            return fail('Failed to find admin session', error);
        }
    }

    async findFirst<T extends Prisma.AdminSessionFindFirstArgs>(
        params: Prisma.SelectSubset<T, Prisma.AdminSessionFindFirstArgs>,
    ) {
        try {
            return await this.db.adminSession.findFirst(params);
        } catch (error) {
            return fail('Failed to find admin session', error);
        }
    }

    async updateMany(
        params: Prisma.AdminSessionUpdateManyArgs,
    ): Promise<Prisma.BatchPayload> {
        try {
            return await this.db.adminSession.updateMany(params);
        } catch (error) {
            return fail('Failed to update admin sessions', error);
        }
    }
}

@Injectable()
export class AdminSessionRepo extends AdminSessionQueries {
    constructor(private readonly prisma: PrismaService) {
        super(prisma);
    }

    /** Runs `fn` in one interactive transaction (Phase 7 §7: S-18 rotation). */
    transaction<T>(fn: (repo: AdminSessionQueries) => Promise<T>): Promise<T> {
        return this.prisma.$transaction(
            (tx) => fn(new AdminSessionQueries(tx)),
            { timeout: SESSION_TX_TIMEOUT_MS },
        );
    }
}
