import { HttpStatus, Injectable } from '@nestjs/common';
import { Prisma } from '../../../generated/prisma/client.js';
import { RepoError } from '../errors/repo.error.js';
import { PrismaService } from '../database/prisma.service.js';

/**
 * D-07 builds are immutable (INV-06, Q-DI-03): this repo only inserts and
 * reads. There is deliberately no update, upsert or delete; build.repo.spec
 * pins the method list and eslint bans those calls on `build` everywhere.
 *
 * `countPopularOptions` is the one sanctioned typed raw query (Phase 7 §7):
 * Prisma cannot `unnest` an array column. It is fully parameterised through
 * `Prisma.sql`, and the service checks the returned rows with a schema.
 */
@Injectable()
export class BuildRepo {
    constructor(private readonly prisma: PrismaService) {}

    async create<T extends Prisma.BuildCreateArgs>(
        params: Prisma.SelectSubset<T, Prisma.BuildCreateArgs>,
    ) {
        try {
            return await this.prisma.build.create(params);
        } catch (error) {
            throw new RepoError(
                'Failed to save the build',
                HttpStatus.INTERNAL_SERVER_ERROR,
                error,
            );
        }
    }

    async findUnique<T extends Prisma.BuildFindUniqueArgs>(
        params: Prisma.SelectSubset<T, Prisma.BuildFindUniqueArgs>,
    ) {
        try {
            return await this.prisma.build.findUnique(params);
        } catch (error) {
            throw new RepoError(
                'Failed to find the build',
                HttpStatus.INTERNAL_SERVER_ERROR,
                error,
            );
        }
    }

    /** The current catalogue rules version, or null before the first revision. */
    async currentRulesVersion(): Promise<number | null> {
        try {
            const revision = await this.prisma.catalogueRevision.aggregate({
                _max: { version: true },
            });
            return revision._max.version;
        } catch (error) {
            throw new RepoError(
                'Failed to read the rules version',
                HttpStatus.INTERNAL_SERVER_ERROR,
                error,
            );
        }
    }

    /** E-19: admin list page (read only). */
    async listForAdmin<T extends Prisma.BuildFindManyArgs>(
        params: Prisma.SelectSubset<T, Prisma.BuildFindManyArgs>,
    ) {
        try {
            return await this.prisma.build.findMany(params);
        } catch (error) {
            throw new RepoError(
                'Failed to list builds',
                HttpStatus.INTERNAL_SERVER_ERROR,
                error,
            );
        }
    }

    /**
     * E-20 (S-21): how often each selected option code appears in builds
     * created in `[from, to)`, for options in `categories`, top `top` per
     * category (ties by code), plus the window's build total. One statement,
     * so the counts and the total share a snapshot; the LEFT JOIN keeps one
     * row (with null option columns) when nothing matches. Included options
     * are not counted (`selectedOptionCodes` only).
     */
    async countPopularOptions(input: {
        from: Date;
        to: Date;
        categories: readonly string[];
        top: number;
    }): Promise<unknown[]> {
        try {
            return await this.prisma.$queryRaw<unknown[]>(Prisma.sql`
                WITH window_builds AS (
                    SELECT "selectedOptionCodes" FROM "Build"
                    WHERE "createdAt" >= ${input.from} AND "createdAt" < ${input.to}
                ),
                counts AS (
                    SELECT c.code AS category, o.code, o.name, COUNT(*)::int AS count
                    FROM window_builds b
                    CROSS JOIN LATERAL unnest(b."selectedOptionCodes") AS s(code)
                    JOIN "Option" o ON o.code = s.code
                    JOIN "OptionCategory" c ON c.id = o."categoryId"
                    WHERE c.code = ANY(${[...input.categories]}::text[])
                    GROUP BY c.code, o.code, o.name
                ),
                ranked AS (
                    SELECT *, ROW_NUMBER() OVER (
                        PARTITION BY category ORDER BY count DESC, code
                    ) AS rank
                    FROM counts
                )
                SELECT t.total, r.category, r.code, r.name, r.count
                FROM (SELECT COUNT(*)::int AS total FROM window_builds) t
                LEFT JOIN ranked r ON r.rank <= ${input.top}
                ORDER BY r.category, r.rank
            `);
        } catch (error) {
            throw new RepoError(
                'Failed to count popular options',
                HttpStatus.INTERNAL_SERVER_ERROR,
                error,
            );
        }
    }
}
