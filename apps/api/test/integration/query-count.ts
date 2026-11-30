import type { PrismaService } from '../../src/common/database/prisma.service.js';

interface StatRow {
    query: string;
    calls: bigint | number;
}

/**
 * Counts the SELECT statements a call sends (Q-PF-04, Q-PF-02), from
 * pg_stat_statements; the database must be started with it preloaded
 * (`startSeededPostgres({ statStatements: true })`).
 */
export const selectCounter = async (prisma: PrismaService) => {
    await prisma.$executeRawUnsafe(
        'CREATE EXTENSION IF NOT EXISTS pg_stat_statements',
    );
    return async (run: () => Promise<unknown>): Promise<number> => {
        await prisma.$queryRawUnsafe('SELECT pg_stat_statements_reset()');
        await run();
        const rows = await prisma.$queryRawUnsafe<StatRow[]>(
            "SELECT query, calls FROM pg_stat_statements WHERE query NOT ILIKE '%pg_stat_statements%'",
        );
        return rows
            .filter((row) => /^\s*select/i.test(row.query))
            .reduce((sum, row) => sum + Number(row.calls), 0);
    };
};
