import { HttpStatus, Injectable } from '@nestjs/common';
import { Prisma } from '../../../generated/prisma/client.js';
import { RepoError } from '../errors/repo.error.js';
import { PrismaService } from '../database/prisma.service.js';

const fail = (message: string, error: unknown): never => {
    throw new RepoError(message, HttpStatus.INTERNAL_SERVER_ERROR, error);
};

/**
 * Thin AssetVersion queries over any client, so they also run inside the
 * go-live transaction. Errors keep the Prisma cause, so the service can tell
 * an INV-08 unique violation apart.
 */
export class AssetVersionQueries {
    constructor(protected readonly db: Prisma.TransactionClient) {}

    async findUnique<T extends Prisma.AssetVersionFindUniqueArgs>(
        params: Prisma.SelectSubset<T, Prisma.AssetVersionFindUniqueArgs>,
    ) {
        try {
            return await this.db.assetVersion.findUnique(params);
        } catch (error) {
            return fail('Failed to find asset version', error);
        }
    }

    async updateMany(
        params: Prisma.AssetVersionUpdateManyArgs,
    ): Promise<Prisma.BatchPayload> {
        try {
            return await this.db.assetVersion.updateMany(params);
        } catch (error) {
            return fail('Failed to update asset versions', error);
        }
    }

    async update<T extends Prisma.AssetVersionUpdateArgs>(
        params: Prisma.SelectSubset<T, Prisma.AssetVersionUpdateArgs>,
    ) {
        try {
            return await this.db.assetVersion.update(params);
        } catch (error) {
            return fail('Failed to update asset version', error);
        }
    }
}

@Injectable()
export class AssetRepo extends AssetVersionQueries {
    constructor(private readonly prisma: PrismaService) {
        super(prisma);
    }

    /** E-04: a model with its live version and files. */
    async findModel<T extends Prisma.ModelFindUniqueArgs>(
        params: Prisma.SelectSubset<T, Prisma.ModelFindUniqueArgs>,
    ) {
        try {
            return await this.prisma.model.findUnique(params);
        } catch (error) {
            return fail('Failed to find model assets', error);
        }
    }

    /** E-35: one page of a model's versions. */
    async findMany<T extends Prisma.AssetVersionFindManyArgs>(
        params: Prisma.SelectSubset<T, Prisma.AssetVersionFindManyArgs>,
    ) {
        try {
            return await this.prisma.assetVersion.findMany(params);
        } catch (error) {
            return fail('Failed to list asset versions', error);
        }
    }

    /** E-34: option codes the GLBs must carry (S-16 step 5). */
    async findOptions<T extends Prisma.OptionFindManyArgs>(
        params: Prisma.SelectSubset<T, Prisma.OptionFindManyArgs>,
    ) {
        try {
            return await this.prisma.option.findMany(params);
        } catch (error) {
            return fail('Failed to list expected options', error);
        }
    }

    /** E-34: D-11 with its D-12 files in one nested (atomic) insert. */
    async create<T extends Prisma.AssetVersionCreateArgs>(
        params: Prisma.SelectSubset<T, Prisma.AssetVersionCreateArgs>,
    ) {
        try {
            return await this.prisma.assetVersion.create(params);
        } catch (error) {
            return fail('Failed to create asset version', error);
        }
    }

    /** E-36: runs `fn` in one read-committed interactive transaction. */
    transaction<T>(fn: (repo: AssetVersionQueries) => Promise<T>): Promise<T> {
        return this.prisma.$transaction((tx) =>
            fn(new AssetVersionQueries(tx)),
        );
    }
}
